import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, currentUser } from "./auth.js";

export type LibraryStatus = "want-to-read" | "reading" | "finished" | "dnf";

const LIBRARY_STATUSES: LibraryStatus[] = ["want-to-read", "reading", "finished", "dnf"];

const ENUM_TO_STATUS: Record<string, LibraryStatus> = {
  WANT_TO_READ: "want-to-read",
  READING: "reading",
  FINISHED: "finished",
  DNF: "dnf",
};

export type LibrarySort = "title" | "updated" | "rating";

export type LibraryEntryDto = {
  isbn13: string;
  title: string;
  authors: string[];
  status: LibraryStatus;
  pageCount: number | null;
  progressPages: number | null;
  progressPercent: number | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
  finishedAt: string | null;
  // The reader's own quarter-star rating for the book, shown as recorded
  // (including on dnf entries — DNF exclusion only applies to public averages).
  rating: number | null;
  // The reader's own private tags on this shelf entry (Story 06).
  tags: string[];
  updatedAt: string;
};

export type LibraryResponse = {
  entries: LibraryEntryDto[];
  status: LibraryStatus | "all";
  search: string;
  sort: LibrarySort;
  // The reader's selected tag filters (any-of), as submitted.
  tags: string[];
  // Every distinct tag across the reader's entries, for the filter controls.
  availableTags: string[];
  total: number;
};

export type GoalDto = {
  year: number;
  target: number;
  // Count of the reader's completed read sessions finished inside the year —
  // every completed read counts toward the year it was finished, including a
  // re-read of the same book (Story 07).
  finished: number;
};

function parseAuthors(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((name): name is string => typeof name === "string");
    }
  } catch {
    // fall through with an empty list
  }
  return [];
}

function parseStatus(input: unknown): LibraryStatus | "all" | null {
  if (input === undefined || input === "" || input === "all") {
    return "all";
  }
  return typeof input === "string" && (LIBRARY_STATUSES as string[]).includes(input)
    ? (input as LibraryStatus)
    : null;
}

function parseSort(input: unknown): LibrarySort {
  return input === "updated" || input === "rating" ? input : "title";
}

/**
 * Collect the reader's tag filter selections. Both repeated (`tag=a&tag=b`)
 * and comma-separated (`tag=a,b`) forms are accepted; labels are trimmed and
 * blanks dropped. Selections are any-of and compared case-insensitively.
 */
function parseTags(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : input === undefined ? [] : [input];
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      continue;
    }
    for (const part of item.split(",")) {
      const label = part.trim();
      if (label) {
        tags.push(label);
      }
    }
  }
  return tags;
}

function parseYear(input: unknown): number | null {
  const year = Number(input);
  return Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : null;
}

/** Year boundaries [start, end) as a UTC-agnostic local range for the calendar year. */
function yearRange(year: number): { start: Date; end: Date } {
  return { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) };
}

/** Count the caller's completed read sessions finished inside the calendar year. */
async function finishedCountInYear(userId: number, year: number): Promise<number> {
  const { start, end } = yearRange(year);
  return prisma.readSession.count({
    where: {
      userId,
      status: "FINISHED",
      finishedAt: { gte: start, lt: end },
    },
  });
}

export const libraryRouter = Router();
export const goalRouter = Router();

// Both routers are strictly per-user: every route requires a session and every
// query is scoped to the signed-in user's own id (Story 03 privacy pattern).
libraryRouter.use(requireAuth);
goalRouter.use(requireAuth);

// The reader's own shelf entries with catalog metadata and their personal
// rating, filterable by status, searchable by title/author, and sortable by
// title (default), recently updated, or rating.
libraryRouter.get("/", async (req: Request, res: Response) => {
  const userId = currentUser(req)!.id;
  const status = parseStatus(req.query.status);
  if (!status) {
    res.status(400).json({
      error: "Filter by one shelf status: want-to-read, reading, finished, dnf, or all.",
    });
    return;
  }
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  const sort = parseSort(req.query.sort);
  const tags = parseTags(req.query.tag);

  const entries = await prisma.shelfEntry.findMany({
    where: { userId },
    include: { book: true, tags: true },
  });

  // The reader's own ratings for the same books (personal rating display).
  const isbn13s = entries.map((entry) => entry.isbn13);
  const reviews =
    isbn13s.length > 0
      ? await prisma.review.findMany({
          where: { userId, isbn13: { in: isbn13s } },
        })
      : [];
  const ratingByIsbn = new Map(reviews.map((review) => [review.isbn13, review.rating]));

  let rows: LibraryEntryDto[] = entries.map((entry) => ({
    isbn13: entry.isbn13,
    title: entry.book.title,
    authors: parseAuthors(entry.book.authors),
    status: ENUM_TO_STATUS[entry.status] ?? "want-to-read",
    pageCount: entry.book.pageCount,
    progressPages: entry.progressPages,
    progressPercent: entry.progressPercent,
    stoppedAt: entry.stoppedAt,
    stoppedReason: entry.stoppedReason,
    finishedAt: entry.finishedAt ? entry.finishedAt.toISOString() : null,
    rating: ratingByIsbn.get(entry.isbn13) ?? null,
    tags: entry.tags.map((tag) => tag.label),
    updatedAt: entry.updatedAt.toISOString(),
  }));

  // Every distinct tag across the reader's own entries, for the filter UI —
  // computed before tag narrowing so deselecting a filter stays possible.
  const availableTags = [...new Set(rows.flatMap((row) => row.tags))].sort((a, b) =>
    a.localeCompare(b),
  );

  if (status !== "all") {
    rows = rows.filter((row) => row.status === status);
  }
  if (search) {
    const term = search.toLowerCase();
    rows = rows.filter(
      (row) =>
        row.title.toLowerCase().includes(term) ||
        row.authors.some((author) => author.toLowerCase().includes(term)),
    );
  }
  if (tags.length > 0) {
    // Any-of over the reader's selected tags, case-insensitively.
    const keys = new Set(tags.map((tag) => tag.toLowerCase()));
    rows = rows.filter((row) => row.tags.some((tag) => keys.has(tag.toLowerCase())));
  }

  if (sort === "updated") {
    rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.title.localeCompare(b.title));
  } else if (sort === "rating") {
    // Rated books first by rating (highest first); unrated books after.
    rows.sort((a, b) => {
      if (a.rating === null && b.rating === null) {
        return a.title.localeCompare(b.title);
      }
      if (a.rating === null) {
        return 1;
      }
      if (b.rating === null) {
        return -1;
      }
      return b.rating - a.rating || a.title.localeCompare(b.title);
    });
  } else {
    rows.sort((a, b) => a.title.localeCompare(b.title));
  }

  const body: LibraryResponse = {
    entries: rows,
    status,
    search,
    sort,
    tags,
    availableTags,
    total: rows.length,
  };
  res.json(body);
});

// The reader's goal for a calendar year (defaulting to the current year) plus
// the completed-read count inside that year.
goalRouter.get("/", async (req: Request, res: Response) => {
  const userId = currentUser(req)!.id;
  const year = req.query.year === undefined || req.query.year === ""
    ? new Date().getFullYear()
    : parseYear(req.query.year);
  if (year === null) {
    res.status(400).json({ error: "Choose a calendar year for the reading goal." });
    return;
  }
  const goal = await prisma.readingGoal.findUnique({
    where: { userId_year: { userId, year } },
  });
  const body: GoalDto & { goal: { target: number } | null } = {
    year,
    target: goal?.target ?? 0,
    finished: await finishedCountInYear(userId, year),
    goal: goal ? { target: goal.target } : null,
  };
  res.json(body);
});

// Set the reader's target for a calendar year. The target must be a whole
// number of books of at least 1; anything else is refused (400) with the
// previous goal for that year left untouched.
goalRouter.put("/", async (req: Request, res: Response) => {
  const userId = currentUser(req)!.id;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const year = parseYear(body.year ?? new Date().getFullYear());
  if (year === null) {
    res.status(400).json({ error: "Choose a calendar year for the reading goal." });
    return;
  }
  const rawTarget = Number(body.target);
  if (!Number.isInteger(rawTarget) || rawTarget < 1) {
    res
      .status(400)
      .json({ error: "The goal must be a whole number of books, at least 1." });
    return;
  }
  const goal = await prisma.readingGoal.upsert({
    where: { userId_year: { userId, year } },
    create: { userId, year, target: rawTarget },
    update: { target: rawTarget },
  });
  res.json({
    year: goal.year,
    target: goal.target,
    finished: await finishedCountInYear(userId, year),
    goal: { target: goal.target },
  } satisfies GoalDto & { goal: { target: number } });
});