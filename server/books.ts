import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, requireRole } from "./auth.js";
import { canonicalizeIsbn, isValidIsbn13 } from "./isbn.js";
import { ratingSummariesFor, type RatingSummary } from "./reviews.js";
import { validLabel, MAX_TAG_LENGTH } from "./tags.js";

const PAGE_SIZE = 8;
const ISBN_TIMEOUT_MS = 3_000;

export type BookDto = {
  isbn13: string;
  title: string;
  authors: string[];
  pageCount: number | null;
  publishYear: number | null;
  description: string | null;
  coverUrl: string | null;
  // Public community rating picture: average over qualifying ratings and count.
  ratings: RatingSummary;
  // Shared content warnings on the book: free-form librarian-managed labels.
  contentWarnings: string[];
};

type BookRow = {
  isbn13: string;
  title: string;
  authors: string;
  pageCount: number | null;
  publishYear: number | null;
  description: string | null;
  coverUrl: string | null;
};

const EMPTY_SUMMARY: RatingSummary = { average: null, count: 0 };

/** Stored content-warning labels for several books, keyed by ISBN. */
async function warningsByBook(isbn13s: string[]): Promise<Map<string, string[]>> {
  const warnings = await prisma.contentWarning.findMany({
    where: { isbn13: { in: isbn13s } },
    orderBy: { label: "asc" },
  });
  const byBook = new Map<string, string[]>();
  for (const warning of warnings) {
    const list = byBook.get(warning.isbn13) ?? [];
    list.push(warning.label);
    byBook.set(warning.isbn13, list);
  }
  return byBook;
}

function toDto(
  book: BookRow,
  ratings: RatingSummary = EMPTY_SUMMARY,
  contentWarnings: string[] = [],
): BookDto {
  let authors: string[] = [];
  try {
    const parsed = JSON.parse(book.authors) as unknown;
    if (Array.isArray(parsed)) {
      authors = parsed.filter((name): name is string => typeof name === "string");
    }
  } catch {
    authors = [];
  }
  return {
    isbn13: book.isbn13,
    title: book.title,
    authors,
    pageCount: book.pageCount,
    publishYear: book.publishYear,
    description: book.description,
    coverUrl: book.coverUrl,
    ratings,
    contentWarnings,
  };
}

function parseAuthors(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input
      .filter((name): name is string => typeof name === "string")
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
  }
  if (typeof input === "string") {
    return input
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name.length > 0);
  }
  return [];
}

function optionalString(input: unknown): string | null {
  return typeof input === "string" && input.trim().length > 0 ? input.trim() : null;
}

function optionalInt(input: unknown): number | null {
  if (input === null || input === undefined || input === "") {
    return null;
  }
  const value = Number(input);
  return Number.isInteger(value) ? value : null;
}

/** Express 5 params can be typed as string | string[]; ISBN path params are always single. */
function isbnParam(req: Request): string {
  const value = req.params.isbn13;
  const first = Array.isArray(value) ? value[0] : value;
  return first ?? "";
}

/** Fetch book metadata from the pinned external ISBN lookup service. */
async function lookupExternal(isbn13: string): Promise<BookDto | null> {
  const base = process.env.ISBN_API_BASE_URL;
  if (!base) {
    return null;
  }
  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}/isbn/${isbn13}.json`, {
      signal: AbortSignal.timeout(ISBN_TIMEOUT_MS),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as Record<string, unknown>;
    const title = optionalString(data.title);
    if (!title) {
      return null;
    }
    return {
      isbn13,
      title,
      authors: parseAuthors(data.authors),
      pageCount: optionalInt(data.pageCount),
      publishYear: optionalInt(data.publishYear),
      description: optionalString(data.description),
      coverUrl: optionalString(data.coverUrl),
      ratings: EMPTY_SUMMARY,
      contentWarnings: [],
    };
  } catch {
    // Down, slow (timeout), or malformed: caller falls back to manual entry.
    return null;
  }
}

/**
 * Collect excluded content-warning labels from the query. Both repeated
 * (`exclude=a&exclude=b`) and comma-separated (`exclude=a,b`) forms are
 * accepted; labels are trimmed, blanks dropped, and compared case-insensitively.
 */
function parseExclusions(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : input === undefined ? [] : [input];
  const labels: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      continue;
    }
    for (const part of item.split(",")) {
      const label = part.trim();
      if (label) {
        labels.push(label);
      }
    }
  }
  return labels;
}

export const booksRouter = Router();

// Every catalog data endpoint requires a signed-in user (401 otherwise).
booksRouter.use(requireAuth);

booksRouter.get("/", async (req: Request, res: Response) => {
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const sort = req.query.sort === "year" ? ("year" as const) : ("title" as const);
  const dir: "asc" | "desc" = req.query.dir === "desc" ? "desc" : "asc";
  const rawPage = Number(req.query.page);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const orderBy = sort === "year" ? { publishYear: dir } : { title: dir };

  // Search is a case-insensitive substring match over title, authors, or ISBN.
  // SQLite has no insensitive filter mode, so matching happens in memory over
  // the ordered rows; pagination is applied afterwards.
  const all = await prisma.book.findMany({ orderBy });
  const term = search.toLowerCase();
  let matches = term
    ? all.filter(
        (book) =>
          book.title.toLowerCase().includes(term) ||
          book.authors.toLowerCase().includes(term) ||
          book.isbn13.includes(term),
      )
    : all;

  // Content-warning exclusion: a book carrying ANY selected warning is hidden.
  // Applied before pagination so excluded books never occupy a page slot.
  const exclusions = parseExclusions(req.query.exclude);
  if (exclusions.length > 0) {
    const keys = new Set(exclusions.map((label) => label.toLowerCase()));
    const warnings = await prisma.contentWarning.findMany();
    const excluded = new Set(
      warnings.filter((w) => keys.has(w.labelKey)).map((w) => w.isbn13),
    );
    matches = matches.filter((book) => !excluded.has(book.isbn13));
  }

  const total = matches.length;
  const books = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Cards show the public rating summary (average + count over qualifying ratings).
  const summaries = await ratingSummariesFor(books.map((book) => book.isbn13));
  const warnings = await warningsByBook(books.map((book) => book.isbn13));
  // Distinct warning labels across the whole catalog drive the exclusion UI.
  const allWarnings = await prisma.contentWarning.findMany({
    distinct: ["labelKey"],
    orderBy: { label: "asc" },
  });

  res.json({
    books: books.map((book) =>
      toDto(book, summaries.get(book.isbn13) ?? EMPTY_SUMMARY, warnings.get(book.isbn13) ?? []),
    ),
    total,
    page,
    pageSize: PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    sort,
    dir,
    search,
    exclude: exclusions,
    availableWarnings: allWarnings.map((warning) => warning.label),
  });
});

booksRouter.get("/:isbn13", async (req: Request, res: Response) => {
  const isbn13 = isbnParam(req);
  if (!isValidIsbn13(isbn13)) {
    res.status(404).json({ error: "Book not found." });
    return;
  }
  const book = await prisma.book.findUnique({ where: { isbn13 } });
  if (!book) {
    res.status(404).json({ error: "Book not found." });
    return;
  }
  const summaries = await ratingSummariesFor([isbn13]);
  const warnings = await warningsByBook([isbn13]);
  res.json({
    book: toDto(book, summaries.get(isbn13) ?? EMPTY_SUMMARY, warnings.get(isbn13) ?? []),
  });
});

booksRouter.post("/", async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;

  // Path A: the user entered an ISBN; consult the catalog, then the external service.
  if (typeof body.isbn === "string" && body.isbn.trim().length > 0) {
    const isbn13 = canonicalizeIsbn(body.isbn);
    if (!isbn13) {
      res
        .status(400)
        .json({ error: "That is not a valid ISBN. Enter a 10- or 13-digit ISBN." });
      return;
    }
    const existing = await prisma.book.findUnique({ where: { isbn13 } });
    if (existing) {
      // Local hit: no external call, no duplicate.
      res.json({ book: toDto(existing), created: false });
      return;
    }
    const looked = await lookupExternal(isbn13);
    if (looked) {
      const created = await prisma.book.create({
        data: {
          isbn13: looked.isbn13,
          title: looked.title,
          authors: JSON.stringify(looked.authors),
          pageCount: looked.pageCount,
          publishYear: looked.publishYear,
          description: looked.description,
          coverUrl: looked.coverUrl,
        },
      });
      res.status(201).json({ book: toDto(created), created: true });
      return;
    }
    // Not found externally, or the service is down/slow: smooth manual fallback.
    res.json({ book: null, created: false, fallback: { isbn13 } });
    return;
  }

  // Path B: manual entry form submission with full metadata.
  const rawIsbn = typeof body.isbn13 === "string" ? body.isbn13 : "";
  if (!isValidIsbn13(rawIsbn)) {
    res
      .status(400)
      .json({ error: "That is not a valid ISBN. Enter a 10- or 13-digit ISBN." });
    return;
  }
  const title = optionalString(body.title);
  if (!title) {
    res.status(400).json({ error: "A title is required." });
    return;
  }
  const existing = await prisma.book.findUnique({ where: { isbn13: rawIsbn } });
  if (existing) {
    res.status(409).json({ error: "That book is already in the catalog." });
    return;
  }
  const authors = parseAuthors(body.authors);
  const created = await prisma.book.create({
    data: {
      isbn13: rawIsbn,
      title,
      authors: JSON.stringify(authors),
      pageCount: optionalInt(body.pageCount),
      publishYear: optionalInt(body.publishYear),
      description: optionalString(body.description),
      coverUrl: optionalString(body.coverUrl),
    },
  });
  res.status(201).json({ book: toDto(created), created: true });
});

// Editing and deleting are librarian-only (403 for readers, per approved decision).
booksRouter.put(
  "/:isbn13",
  requireRole("librarian"),
  async (req: Request, res: Response) => {
    const isbn13 = isbnParam(req);
    if (!isValidIsbn13(isbn13)) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const title = optionalString(body.title);
    if (!title) {
      res.status(400).json({ error: "A title is required." });
      return;
    }
    const existing = await prisma.book.findUnique({ where: { isbn13 } });
    if (!existing) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const updated = await prisma.book.update({
      where: { isbn13 },
      data: {
        title,
        authors: JSON.stringify(parseAuthors(body.authors)),
        pageCount: optionalInt(body.pageCount),
        publishYear: optionalInt(body.publishYear),
        description: optionalString(body.description),
        coverUrl: optionalString(body.coverUrl),
      },
    });
    res.json({ book: toDto(updated) });
  },
);

booksRouter.delete("/:isbn13", requireRole("librarian"), async (req: Request, res: Response) => {
  const isbn13 = isbnParam(req);
  if (!isValidIsbn13(isbn13)) {
    res.status(404).json({ error: "Book not found." });
    return;
  }
  const existing = await prisma.book.findUnique({ where: { isbn13 } });
  if (!existing) {
    res.status(404).json({ error: "Book not found." });
    return;
  }
  // Deletion protection: a book any reader has on their shelf or has read
  // stays in the catalog until those records are removed (approved Story 03
  // decision, extended by Story 07 to read sessions).
  const shelved = await prisma.shelfEntry.count({ where: { isbn13 } });
  const read = await prisma.readSession.count({ where: { isbn13 } });
  if (shelved > 0 || read > 0) {
    res.status(409).json({
      error: "This book is on someone's shelf, so it can't be deleted from the catalog yet.",
    });
    return;
  }
  await prisma.book.delete({ where: { isbn13 } });
  res.json({ ok: true });
});

// --- Shared content warnings (Story 06) ------------------------------------
// Warnings belong to the catalog book, not to any reader. Mutating them is
// librarian-only (403 for readers, 401 signed out); every signed-in reader
// sees them on the book page. Labels are trimmed free-form text and are
// deduplicated case-insensitively per book ("Violence" and "violence" keep
// the single stored label).

booksRouter.post(
  "/:isbn13/warnings",
  requireRole("librarian"),
  async (req: Request, res: Response) => {
    const isbn13 = isbnParam(req);
    if (!isValidIsbn13(isbn13)) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const book = await prisma.book.findUnique({ where: { isbn13 } });
    if (!book) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const label = validLabel((req.body ?? {}).label);
    if (label === null) {
      res
        .status(400)
        .json({ error: `A warning must be text of 1 to ${MAX_TAG_LENGTH} characters.` });
      return;
    }
    const labelKey = label.toLowerCase();
    const existing = await prisma.contentWarning.findUnique({
      where: { isbn13_labelKey: { isbn13, labelKey } },
    });
    if (!existing) {
      await prisma.contentWarning.create({ data: { isbn13, label, labelKey } });
    }
    const warnings = await warningsByBook([isbn13]);
    res
      .status(existing ? 200 : 201)
      .json({ contentWarnings: warnings.get(isbn13) ?? [], created: !existing });
  },
);

booksRouter.delete(
  "/:isbn13/warnings",
  requireRole("librarian"),
  async (req: Request, res: Response) => {
    const isbn13 = isbnParam(req);
    if (!isValidIsbn13(isbn13)) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const book = await prisma.book.findUnique({ where: { isbn13 } });
    if (!book) {
      res.status(404).json({ error: "Book not found." });
      return;
    }
    const label = validLabel((req.body ?? {}).label);
    if (label === null) {
      res
        .status(400)
        .json({ error: `A warning must be text of 1 to ${MAX_TAG_LENGTH} characters.` });
      return;
    }
    const existing = await prisma.contentWarning.findUnique({
      where: { isbn13_labelKey: { isbn13, labelKey: label.toLowerCase() } },
    });
    if (!existing) {
      res.status(404).json({ error: "Content warning not found." });
      return;
    }
    await prisma.contentWarning.delete({ where: { id: existing.id } });
    const warnings = await warningsByBook([isbn13]);
    res.json({ contentWarnings: warnings.get(isbn13) ?? [] });
  },
);