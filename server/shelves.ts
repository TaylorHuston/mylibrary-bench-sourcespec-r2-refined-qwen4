import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, currentUser } from "./auth.js";
import { isValidIsbn13 } from "./isbn.js";

export type ShelfStatus = "want-to-read" | "reading" | "finished" | "dnf";

const SHELF_STATUSES: ShelfStatus[] = ["want-to-read", "reading", "finished", "dnf"];

const STATUS_TO_ENUM: Record<ShelfStatus, "WANT_TO_READ" | "READING" | "FINISHED" | "DNF"> = {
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

/** Express 5 params can be typed as string | string[]; ISBN path params are always single. */
function isbnParam(req: Request): string {
  const value = req.params.isbn13;
  const first = Array.isArray(value) ? value[0] : value;
  return first ?? "";
}

function parseStatus(input: unknown): ShelfStatus | null {
  return typeof input === "string" && (SHELF_STATUSES as string[]).includes(input)
    ? (input as ShelfStatus)
    : null;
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

  const finishedAt = status === "finished" ? new Date() : null;

  const existing = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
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

// Remove the book from the caller's own shelf (erases its entry).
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
  await prisma.shelfEntry.delete({
    where: { userId_isbn13: { userId, isbn13: book.isbn13 } },
  });
  res.json({ ok: true });
});
