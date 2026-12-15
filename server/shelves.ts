import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, currentUser } from "./auth.js";
import { isValidIsbn13 } from "./isbn.js";

export type ShelfStatus = "want-to-read" | "reading" | "finished" | "dnf";

const SHELF_STATUSES: ShelfStatus[] = ["want-to-read", "reading", "finished", "dnf"];

/** The stored enum values behind the four shelf statuses. */
type ShelfStatusEnum = "WANT_TO_READ" | "READING" | "FINISHED" | "DNF";

const STATUS_TO_ENUM: Record<ShelfStatus, ShelfStatusEnum> = {
  "want-to-read": "WANT_TO_READ",
  reading: "READING",
  finished: "FINISHED",
  dnf: "DNF",
};

const ENUM_TO_STATUS: Record<string, ShelfStatus> = {
  WANT_TO_READ: "want-to-read",
  READING: "reading",
  FINISHED: "finished",
  DNF: "dnf",
};

export type ShelfDto = {
  isbn13: string;
  status: ShelfStatus;
  progressPages: number | null;
  progressPercent: number | null;
  notes: string | null;
  finishedAt: string | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
  // The reader's own private tags on this shelf entry (Story 06).
  tags: Array<{ id: number; label: string }>;
};

// One read of a book by the signed-in reader (Story 07). Re-reads append a
// session; finished sessions are what the annual goal counts.
export type ReadSessionDto = {
  id: number;
  status: ShelfStatus;
  finishedAt: string | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
};

type SessionRow = {
  id: number;
  status: ShelfStatusEnum;
  finishedAt: Date | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
};

function toSessionDto(row: SessionRow): ReadSessionDto {
  return {
    id: row.id,
    status: ENUM_TO_STATUS[row.status] ?? "want-to-read",
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    stoppedAt: row.stoppedAt,
    stoppedReason: row.stoppedReason,
  };
}

type ShelfRow = {
  isbn13: string;
  status: string;
  progressPages: number | null;
  progressPercent: number | null;
  notes: string | null;
  finishedAt: Date | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
};

function toDto(row: ShelfRow, tags: Array<{ id: number; label: string }> = []): ShelfDto {
  return {
    isbn13: row.isbn13,
    status: ENUM_TO_STATUS[row.status] ?? "want-to-read",
    progressPages: row.progressPages,
    progressPercent: row.progressPercent,
    notes: row.notes,
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    stoppedAt: row.stoppedAt,
    stoppedReason: row.stoppedReason,
    tags,
  };
}

/** The reader's private tags for one shelf entry, ordered by label. */
async function tagsForEntry(shelfEntryId: number): Promise<Array<{ id: number; label: string }>> {
  const tags = await prisma.shelfTag.findMany({
    where: { shelfEntryId },
    orderBy: { label: "asc" },
  });
  return tags.map((tag) => ({ id: tag.id, label: tag.label }));
}

// --- Read sessions (Story 07) ----------------------------------------------
// The shelf entry mirrors the reader's latest (current) read; each earlier read
// stays a separate session so a re-read never overwrites an earlier finish.

/** The reader's most recent read session for a book, or null when there is none. */
async function latestSession(
  userId: number,
  isbn13: string,
): Promise<SessionRow | null> {
  return prisma.readSession.findFirst({
    where: { userId, isbn13 },
    orderBy: { id: "desc" },
  });
}

/**
 * Record the outcome of the reader's current read. The main shelf form edits
 * the current read in place; want-to-read is not a read, so it leaves any
 * recorded sessions untouched. Creates the first session when none exists.
 * A did-not-finish outcome stamps the date it was recorded (Story 09) so the
 * abandonment attributes to that calendar year; moving off dnf in place clears
 * the stamp.
 */
async function syncCurrentSession(
  userId: number,
  isbn13: string,
  status: ShelfStatus,
  finishedAt: Date | null,
  stoppedAt: number | null,
  stoppedReason: string | null,
): Promise<void> {
  if (status === "want-to-read") {
    return;
  }
  const data = {
    status: STATUS_TO_ENUM[status],
    finishedAt,
    stoppedAt,
    stoppedReason,
    abandonedAt: status === "dnf" ? new Date() : null,
  };
  const latest = await latestSession(userId, isbn13);
  if (latest) {
    await prisma.readSession.update({ where: { id: latest.id }, data });
  } else {
    await prisma.readSession.create({ data: { userId, isbn13, ...data } });
  }
}

/** Express 5 params can be typed as string | string[]; ISBN path params are always single. */
function isbnParam(req: Request): string {
  const value = req.params.isbn13;
  const first = Array.isArray(value) ? value[0] : value;
  return first ?? "";
}

/** Numeric path param (session id) as an integer, or NaN when malformed. */
function intParam(req: Request, name: string): number {
  const value = req.params[name];
  const first = Array.isArray(value) ? value[0] : value;
  return first === undefined ? Number.NaN : Number(first);
}

function parseStatus(input: unknown): ShelfStatus | null {
  return typeof input === "string" && (SHELF_STATUSES as string[]).includes(input)
    ? (input as ShelfStatus)
    : null;
}

/**
 * Parse the optional completion date for a finished read. Blank (absent, null,
 * or empty) means today. The date input submits a "YYYY-MM-DD" value, stored
 * as that local calendar day so the read counts toward the goal for its own
 * year and the history shows the day the reader chose. Any other value is
 * refused with a clear error.
 */
function parseFinishedDate(raw: unknown): { date: Date } | { error: string } {
  if (raw === null || raw === undefined || raw === "") {
    return { date: new Date() };
  }
  if (typeof raw !== "string" || !/^(\d{4})-(\d{2})-(\d{2})$/.test(raw.trim())) {
    return {
      error: "That completion date is not valid — enter a date, or leave it blank for today.",
    };
  }
  const [year, month, day] = raw.trim().split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return { error: "That completion date is not a real calendar day." };
  }
  return { date };
}

/** Load the catalog book behind a shelf path; respond 404 and return null when absent. */
async function requireCatalogBook(
  req: Request,
  res: Response,
): Promise<{ isbn13: string; pageCount: number | null } | null> {
  const isbn13 = isbnParam(req);
  if (!isValidIsbn13(isbn13)) {
    res.status(404).json({ error: "Book not found." });
    return null;
  }
  const book = await prisma.book.findUnique({ where: { isbn13 } });
  if (!book) {
    res.status(404).json({ error: "Book not found." });
    return null;
  }
  return { isbn13, pageCount: book.pageCount };
}

export const shelvesRouter = Router();

// Shelf data is strictly per-user: every route requires a session and every
// query is scoped to the signed-in user's own id.
shelvesRouter.use(requireAuth);

shelvesRouter.get("/:isbn13", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const entry = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  res.json({
    shelf: entry ? toDto(entry, await tagsForEntry(entry.id)) : null,
  });
});

// Add to shelf or change status. `dnf` additionally requires where the reader
// stopped (0 is a valid stopping point) and a non-empty quick reason.
shelvesRouter.put("/:isbn13", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const status = parseStatus(body.status);
  if (!status) {
    res
      .status(400)
      .json({ error: "Choose a shelf status: want-to-read, reading, finished, or dnf." });
    return;
  }

  let stoppedAt: number | null = null;
  let stoppedReason: string | null = null;
  if (status === "dnf") {
    const rawStop = body.stoppedAt;
    const stop =
      rawStop === null || rawStop === undefined || rawStop === ""
        ? Number.NaN
        : Number(rawStop);
    if (!Number.isInteger(stop) || stop < 0) {
      res
        .status(400)
        .json({ error: "Tell us where you stopped — a page number of 0 is allowed." });
      return;
    }
    const reason = typeof body.stoppedReason === "string" ? body.stoppedReason.trim() : "";
    if (!reason) {
      res.status(400).json({ error: "A quick reason is required when giving up on a book." });
      return;
    }
    stoppedAt = stop;
    stoppedReason = reason;
  }

  let finishedAt: Date | null = null;
  if (status === "finished") {
    const parsedDate = parseFinishedDate(body.finishedAt);
    if ("error" in parsedDate) {
      res.status(400).json({ error: parsedDate.error });
      return;
    }
    finishedAt = parsedDate.date;
  }

  const existing = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  // Story 09 — resuming a did-not-finish book never erases its record: moving
  // off dnf through the main form appends a fresh read (the re-read
  // mechanism) instead of editing the recorded did-not-finish read in place.
  if (existing?.status === "DNF" && (status === "reading" || status === "finished")) {
    await prisma.readSession.create({
      data: {
        userId,
        isbn13: book.isbn13,
        status: STATUS_TO_ENUM[status],
        finishedAt,
        stoppedAt: null,
        stoppedReason: null,
      },
    });
    const resumed = await prisma.shelfEntry.update({
      where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
      data: {
        status: STATUS_TO_ENUM[status],
        finishedAt,
        stoppedAt: null,
        stoppedReason: null,
        progressPages: null,
        progressPercent: null,
      },
    });
    res.json({ shelf: toDto(resumed, await tagsForEntry(resumed.id)) });
    return;
  }
  const entry = existing
    ? await prisma.shelfEntry.update({
        where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
        data: {
          status: STATUS_TO_ENUM[status],
          stoppedAt,
          stoppedReason,
          finishedAt,
          // Progress belongs to reading; a status change away from reading
          // starts the next stint clean.
          ...(status === "reading" ? {} : { progressPages: null, progressPercent: null }),
        },
      })
    : await prisma.shelfEntry.create({
        data: {
          userId,
          isbn13: book.isbn13,
          status: STATUS_TO_ENUM[status],
          stoppedAt,
          stoppedReason,
          finishedAt,
        },
      });
  // Keep the reader's current read session in step with the shelf form.
  await syncCurrentSession(userId, book.isbn13, status, finishedAt, stoppedAt, stoppedReason);
  res.json({ shelf: toDto(entry, await tagsForEntry(entry.id)) });
});

// Log progress in pages or percent while the book is on the shelf as reading.
shelvesRouter.put("/:isbn13/progress", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const entry = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  if (!entry || entry.status !== "READING") {
    res
      .status(409)
      .json({ error: "Only books on your shelf as reading take progress logs." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawPages = body.progressPages;
  const rawPercent = body.progressPercent;
  const hasPages = rawPages !== null && rawPages !== undefined && rawPages !== "";
  const hasPercent = rawPercent !== null && rawPercent !== undefined && rawPercent !== "";
  if (hasPages === hasPercent) {
    res
      .status(400)
      .json({ error: "Log progress in pages or in percent — exactly one of them." });
    return;
  }

  let progressPages: number | null = null;
  let progressPercent: number | null = null;
  if (hasPages) {
    const pages = Number(rawPages);
    if (!Number.isInteger(pages) || pages < 0 || (book.pageCount !== null && pages > book.pageCount)) {
      res
        .status(400)
        .json({
          error:
            book.pageCount === null
              ? "Pages must be a whole number of 0 or more."
              : `Pages must be a whole number from 0 to ${book.pageCount}.`,
        });
      return;
    }
    progressPages = pages;
    if (book.pageCount !== null) {
      progressPercent = Math.round((pages / book.pageCount) * 100);
    }
  } else {
    const percent = Number(rawPercent);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
      res.status(400).json({ error: "Percent must be a whole number from 0 to 100." });
      return;
    }
    progressPercent = percent;
    if (book.pageCount !== null) {
      progressPages = Math.round((percent / 100) * book.pageCount);
    }
  }

  const updated = await prisma.shelfEntry.update({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
    data: { progressPages, progressPercent },
  });
  res.json({ shelf: toDto(updated, await tagsForEntry(updated.id)) });
});

// Keep a private note on the shelf entry.
shelvesRouter.put("/:isbn13/notes", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const entry = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  if (!entry) {
    res.status(409).json({ error: "Add the book to your shelf before keeping notes on it." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
  const updated = await prisma.shelfEntry.update({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
    data: { notes },
  });
  res.json({ shelf: toDto(updated, await tagsForEntry(updated.id)) });
});

// Remove the book from the caller's own shelf (erases its entry and its read
// history — Story 07: removing a book clears the reader's shelf entry and history).
shelvesRouter.delete("/:isbn13", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const existing = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  if (!existing) {
    res.status(404).json({ error: "That book is not on your shelf." });
    return;
  }
  await prisma.readSession.deleteMany({ where: { userId, isbn13: book.isbn13 } });
  await prisma.shelfEntry.delete({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  res.json({ ok: true });
});

// The reader's private read history for this book, newest read first (Story 07).
shelvesRouter.get("/:isbn13/sessions", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const sessions = await prisma.readSession.findMany({
    where: { userId, isbn13: book.isbn13 },
    orderBy: { id: "desc" },
  });
  res.json({ sessions: sessions.map(toSessionDto) });
});

// Start a re-read: append a new read session (in progress, finished, or did not
// finish) without overwriting earlier finishes. DNF re-reads still require where
// the reader stopped and a non-empty quick reason. The shelf entry mirrors the
// new current read; progress starts clean for the fresh read.
shelvesRouter.post("/:isbn13/re-reads", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const entry = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  if (!entry) {
    res
      .status(409)
      .json({ error: "Add the book to your shelf before starting a re-read." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const status = parseStatus(body.status);
  if (!status || status === "want-to-read") {
    res
      .status(400)
      .json({ error: "A re-read is reading, finished, or did not finish." });
    return;
  }

  let stoppedAt: number | null = null;
  let stoppedReason: string | null = null;
  if (status === "dnf") {
    const rawStop = body.stoppedAt;
    const stop =
      rawStop === null || rawStop === undefined || rawStop === ""
        ? Number.NaN
        : Number(rawStop);
    if (!Number.isInteger(stop) || stop < 0) {
      res
        .status(400)
        .json({ error: "Tell us where you stopped — a page number of 0 is allowed." });
      return;
    }
    const reason = typeof body.stoppedReason === "string" ? body.stoppedReason.trim() : "";
    if (!reason) {
      res.status(400).json({ error: "A quick reason is required when giving up on a book." });
      return;
    }
    stoppedAt = stop;
    stoppedReason = reason;
  }

  let finishedAt: Date | null = null;
  if (status === "finished") {
    const parsedDate = parseFinishedDate(body.finishedAt);
    if ("error" in parsedDate) {
      res.status(400).json({ error: parsedDate.error });
      return;
    }
    finishedAt = parsedDate.date;
  }
  // Append the new read; earlier sessions are history and stay untouched. A
  // did-not-finish outcome stamps the date it was recorded (Story 09).
  await prisma.readSession.create({
    data: {
      userId,
      isbn13: book.isbn13,
      status: STATUS_TO_ENUM[status],
      finishedAt,
      stoppedAt,
      stoppedReason,
      abandonedAt: status === "dnf" ? new Date() : null,
    },
  });
  const updated = await prisma.shelfEntry.update({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
    data: {
      status: STATUS_TO_ENUM[status],
      finishedAt,
      stoppedAt,
      stoppedReason,
      progressPages: null,
      progressPercent: null,
    },
  });
  res.status(201).json({ shelf: toDto(updated, await tagsForEntry(updated.id)) });
});

// Remove one read session from the caller's history (e.g. logged by mistake).
// When the removed read was the current one, the shelf entry mirrors the newest
// remaining read; other sessions are untouched and the year's goal recount
// follows from the remaining sessions.
shelvesRouter.delete("/:isbn13/sessions/:sessionId", async (req: Request, res: Response) => {
  const book = await requireCatalogBook(req, res);
  if (!book) {
    return;
  }
  const userId = currentUser(req)!.id;
  const sessionId = intParam(req, "sessionId");
  const session =
    Number.isInteger(sessionId) && sessionId >= 1
      ? await prisma.readSession.findFirst({
          where: { id: sessionId, userId, isbn13: book.isbn13 },
        })
      : null;
  if (!session) {
    res.status(404).json({ error: "That read is not in your history." });
    return;
  }
  // Was this the current (newest) read before removal?
  const wasCurrent =
    !(await prisma.readSession.findFirst({
      where: { userId, isbn13: book.isbn13, id: { gt: session.id } },
    }));
  await prisma.readSession.delete({ where: { id: session.id } });

  let shelfDto: ShelfDto | null = null;
  const entry = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  if (entry) {
    if (wasCurrent) {
      const newest = await latestSession(userId, book.isbn13);
      if (newest) {
        // Mirror the newest remaining read onto the shelf entry.
        const mirrored = await prisma.shelfEntry.update({
          where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
          data: {
            status: newest.status,
            finishedAt: newest.finishedAt,
            stoppedAt: newest.stoppedAt,
            stoppedReason: newest.stoppedReason,
            progressPages: null,
            progressPercent: null,
          },
        });
        shelfDto = toDto(mirrored, await tagsForEntry(mirrored.id));
      } else {
        shelfDto = toDto(entry, await tagsForEntry(entry.id));
      }
    } else {
      shelfDto = toDto(entry, await tagsForEntry(entry.id));
    }
  }
  res.json({ shelf: shelfDto });
});
