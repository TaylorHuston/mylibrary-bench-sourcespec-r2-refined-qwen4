import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, currentUser } from "./auth.js";
import { isValidIsbn13 } from "./isbn.js";

export type RatingSummary = { average: number | null; count: number };

export type ReviewDto = {
  id: number;
  author: string;
  rating: number | null;
  text: string | null;
  isMine: boolean;
  // True when a librarian hid this review (Story 08); only the author ever
  // receives a hidden review, together with the moderation reason.
  hidden: boolean;
  hiddenReason: string | null;
  createdAt: string;
};

const RATING_MIN = 0.25;
const RATING_MAX = 5;
const RATING_STEP = 0.25;

/** A valid rating is a multiple of 0.25 from 0.25 up to 5.00 inclusive. */
export function isValidQuarterRating(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= RATING_MIN &&
    value <= RATING_MAX &&
    Math.abs(value / RATING_STEP - Math.round(value / RATING_STEP)) < 1e-9
  );
}

/**
 * Public rating summaries for the given ISBNs: average and count over ratings
 * whose author has not abandoned the book (approved Story 04 decision),
 * refined by Story 07, and excluding ratings on reviews hidden by moderation
 * (approved Story 08 decision). The exclusion keys off the reader's
 * unfinished attempts: a reader is excluded when they have no retained
 * finished read AND either their current shelf status is did-not-finish, or
 * they are reading the book again after having abandoned it before (a
 * restarted attempt stays excluded while it is unfinished, Story 09). So a
 * reader who finished the book and later abandoned a re-read keeps that
 * earlier completion eligible, a reader with only did-not-finish reads stays
 * excluded, and a reader first reading the book keeps their rating counted.
 * Ratings by readers with no shelf entry still count.
 */
export async function ratingSummariesFor(
  isbn13s: string[],
): Promise<Map<string, RatingSummary>> {
  const summaries = new Map<string, RatingSummary>();
  for (const isbn13 of isbn13s) {
    summaries.set(isbn13, { average: null, count: 0 });
  }
  if (isbn13s.length === 0) {
    return summaries;
  }
  const [rated, abandoned, reading, abandonedSessions] = await Promise.all([
    prisma.review.findMany({
      where: { isbn13: { in: isbn13s }, rating: { not: null }, hiddenAt: null },
      select: { isbn13: true, userId: true, rating: true },
    }),
    prisma.shelfEntry.findMany({
      where: { isbn13: { in: isbn13s }, status: "DNF" },
      select: { isbn13: true, userId: true },
    }),
    prisma.shelfEntry.findMany({
      where: { isbn13: { in: isbn13s }, status: "READING" },
      select: { isbn13: true, userId: true },
    }),
    prisma.readSession.findMany({
      where: { isbn13: { in: isbn13s }, status: "DNF" },
      select: { isbn13: true, userId: true },
    }),
  ]);
  const dnfByBook = new Map<string, Set<number>>();
  for (const entry of abandoned) {
    const users = dnfByBook.get(entry.isbn13) ?? new Set<number>();
    users.add(entry.userId);
    dnfByBook.set(entry.isbn13, users);
  }
  const readingByBook = new Map<string, Set<number>>();
  for (const entry of reading) {
    const users = readingByBook.get(entry.isbn13) ?? new Set<number>();
    users.add(entry.userId);
    readingByBook.set(entry.isbn13, users);
  }
  // Story 09 — a reader who abandoned the book before keeps an abandoned
  // read in their history; that history is what keeps a restarted attempt
  // excluded while it is still being read.
  const abandonedBefore = new Map<string, Set<number>>();
  for (const session of abandonedSessions) {
    const users = abandonedBefore.get(session.isbn13) ?? new Set<number>();
    users.add(session.userId);
    abandonedBefore.set(session.isbn13, users);
  }
  // Story 07 refinement: a did-not-finish reader keeps their rating eligible
  // when they have a retained finished read for the book — abandoning a re-read
  // of a book they previously finished must not erase the earlier completion.
  // The same retention covers restarted attempts (Story 09).
  const retainedFinished = new Set<string>();
  const candidateUsers = new Set<number>([
    ...abandoned.map((entry) => entry.userId),
    ...abandonedSessions.map((session) => session.userId),
  ]);
  if (candidateUsers.size > 0) {
    const finished = await prisma.readSession.findMany({
      where: {
        isbn13: { in: isbn13s },
        userId: { in: [...candidateUsers] },
        status: "FINISHED",
      },
      select: { isbn13: true, userId: true },
    });
    for (const row of finished) {
      retainedFinished.add(`${row.isbn13}:${row.userId}`);
    }
  }
  const sums = new Map<string, { sum: number; count: number }>();
  for (const review of rated) {
    const currentAbandoned = dnfByBook.get(review.isbn13)?.has(review.userId) ?? false;
    const restartedWhileReading =
      (abandonedBefore.get(review.isbn13)?.has(review.userId) ?? false) &&
      (readingByBook.get(review.isbn13)?.has(review.userId) ?? false);
    const unfinishedAttempt = currentAbandoned || restartedWhileReading;
    const excluded =
      unfinishedAttempt && !retainedFinished.has(`${review.isbn13}:${review.userId}`);
    if (excluded) {
      continue;
    }
    const tally = sums.get(review.isbn13) ?? { sum: 0, count: 0 };
    tally.sum += review.rating as number;
    tally.count += 1;
    sums.set(review.isbn13, tally);
  }
  for (const [isbn13, tally] of sums) {
    summaries.set(isbn13, {
      average: Math.round((tally.sum / tally.count) * 100) / 100,
      count: tally.count,
    });
  }
  return summaries;
}

type ReviewRow = {
  id: number;
  userId: number;
  rating: number | null;
  text: string | null;
  hiddenAt: Date | null;
  hiddenReason: string | null;
  createdAt: Date;
  user: { name: string };
};

function toDto(row: ReviewRow, currentUserId: number): ReviewDto {
  return {
    id: row.id,
    author: row.user.name,
    rating: row.rating,
    text: row.text,
    isMine: row.userId === currentUserId,
    hidden: row.hiddenAt !== null,
    hiddenReason: row.hiddenReason,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Express 5 params can be typed as string | string[]; ISBN path params are always single. */
function isbnParam(req: Request): string {
  const value = req.params.isbn13;
  const first = Array.isArray(value) ? value[0] : value;
  return first ?? "";
}

/** Load the catalog book behind a reviews path; respond 404 and return null when absent. */
async function requireCatalogIsbn(req: Request, res: Response): Promise<string | null> {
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
  return isbn13;
}

/** Story 08 guard message for author edits/deletes of a hidden review. */
const HIDDEN_REVIEW_ERROR =
  "This review is hidden by moderation and cannot be edited or deleted.";

type ParsedSubmission =
  | { ok: true; rating: number | null; text: string | null }
  | { ok: false; error: string };

/**
 * Validate a rating/review submission. `rating` null or "" means no numeric
 * rating (a standalone review); when present it must be a quarter multiple
 * from 0.25 to 5.00. At least one of rating or text must remain.
 */
function parseSubmission(body: Record<string, unknown>): ParsedSubmission {
  const rawRating = body.rating;
  let rating: number | null = null;
  if (rawRating !== null && rawRating !== undefined && rawRating !== "") {
    const value = Number(rawRating);
    if (!isValidQuarterRating(value)) {
      return {
        ok: false,
        error:
          "A rating must be a multiple of 0.25 stars from 0.25 up to 5 stars, or left out.",
      };
    }
    rating = value;
  }
  const text = typeof body.text === "string" && body.text.trim() ? body.text.trim() : null;
  if (rating === null && text === null) {
    return { ok: false, error: "Add a rating, a review, or both." };
  }
  return { ok: true, rating, text };
}

export const reviewsRouter = Router();

// Rating/review data is per-user: every route requires a session, and write
// routes only ever touch the caller's own record.
reviewsRouter.use(requireAuth);

// Community reviews plus the public rating summary for one book.
reviewsRouter.get("/:isbn13", async (req: Request, res: Response) => {
  const isbn13 = await requireCatalogIsbn(req, res);
  if (!isbn13) {
    return;
  }
  const userId = currentUser(req)!.id;
  const [rows, summaries] = await Promise.all([
    prisma.review.findMany({
      where: { isbn13 },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    ratingSummariesFor([isbn13]),
  ]);
  // A hidden review is invisible to everyone except its author (Story 08).
  const visible = rows.filter((row) => row.hiddenAt === null || row.userId === userId);
  res.json({
    reviews: visible.map((row) => toDto(row, userId)),
    summary: summaries.get(isbn13) ?? { average: null, count: 0 },
  });
});

// Rate and/or review a book: one record per user per book, edited in place.
reviewsRouter.put("/:isbn13", async (req: Request, res: Response) => {
  const isbn13 = await requireCatalogIsbn(req, res);
  if (!isbn13) {
    return;
  }
  const userId = currentUser(req)!.id;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const parsed = parseSubmission(body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const existing = await prisma.review.findUnique({
    where: { userId_isbn13: { userId, isbn13 } },
  });
  if (existing?.hiddenAt) {
    // Story 08: a hidden review cannot be edited or deleted by its author —
    // no bypassing moderation by reposting.
    res.status(409).json({ error: HIDDEN_REVIEW_ERROR });
    return;
  }
  // An absent field keeps what was already saved; a present field replaces it.
  const data = {
    rating: "rating" in body ? parsed.rating : (existing?.rating ?? null),
    text: "text" in body ? parsed.text : (existing?.text ?? null),
  };
  const row = existing
    ? await prisma.review.update({
        where: { userId_isbn13: { userId, isbn13 } },
        data,
        include: { user: { select: { name: true } } },
      })
    : await prisma.review.create({
        data: { userId, isbn13, ...data },
        include: { user: { select: { name: true } } },
      });
  const summaries = await ratingSummariesFor([isbn13]);
  res.json({
    review: toDto(row, userId),
    summary: summaries.get(isbn13) ?? { average: null, count: 0 },
  });
});

// Delete the caller's own rating/review (the whole record, as one unit).
reviewsRouter.delete("/:isbn13", async (req: Request, res: Response) => {
  const isbn13 = await requireCatalogIsbn(req, res);
  if (!isbn13) {
    return;
  }
  const userId = currentUser(req)!.id;
  const existing = await prisma.review.findUnique({
    where: { userId_isbn13: { userId, isbn13 } },
  });
  if (!existing) {
    res.status(404).json({ error: "You haven't rated or reviewed this book." });
    return;
  }
  if (existing.hiddenAt) {
    res.status(409).json({ error: HIDDEN_REVIEW_ERROR });
    return;
  }
  await prisma.review.delete({
    where: { userId_isbn13: { userId, isbn13 } },
  });
  const summaries = await ratingSummariesFor([isbn13]);
  res.json({ ok: true, summary: summaries.get(isbn13) ?? { average: null, count: 0 } });
});

// Ownership-checked edits of a specific review: another reader's record is
// refused with 403 and left untouched (approved Story 04 decision).
async function resolveOwnedReview(
  req: Request,
  res: Response,
): Promise<
  | { isbn13: string; userId: number; review: { id: number; userId: number } }
  | null
> {
  const isbn13 = await requireCatalogIsbn(req, res);
  if (!isbn13) {
    return null;
  }
  const userId = currentUser(req)!.id;
  const reviewId = Number(req.params.reviewId);
  if (!Number.isInteger(reviewId)) {
    res.status(404).json({ error: "Review not found." });
    return null;
  }
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review || review.isbn13 !== isbn13) {
    res.status(404).json({ error: "Review not found." });
    return null;
  }
  if (review.userId !== userId) {
    res.status(403).json({ error: "You can't change another reader's rating or review." });
    return null;
  }
  if (review.hiddenAt) {
    // Story 08: ownership does not restore a hidden review's editability.
    res.status(409).json({ error: HIDDEN_REVIEW_ERROR });
    return null;
  }
  return { isbn13, userId, review };
}

reviewsRouter.put("/:isbn13/:reviewId", async (req: Request, res: Response) => {
  const owned = await resolveOwnedReview(req, res);
  if (!owned) {
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const parsed = parseSubmission(body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const row = await prisma.review.update({
    where: { id: owned.review.id },
    data: {
      rating: "rating" in body ? parsed.rating : undefined,
      text: "text" in body ? parsed.text : undefined,
    },
    include: { user: { select: { name: true } } },
  });
  const summaries = await ratingSummariesFor([owned.isbn13]);
  res.json({
    review: toDto(row, owned.userId),
    summary: summaries.get(owned.isbn13) ?? { average: null, count: 0 },
  });
});

reviewsRouter.delete("/:isbn13/:reviewId", async (req: Request, res: Response) => {
  const owned = await resolveOwnedReview(req, res);
  if (!owned) {
    return;
  }
  await prisma.review.delete({ where: { id: owned.review.id } });
  const summaries = await ratingSummariesFor([owned.isbn13]);
  res.json({ ok: true, summary: summaries.get(owned.isbn13) ?? { average: null, count: 0 } });
});

// Flag another reader's review for librarian moderation (Story 08). The flag
// never alters or hides the review; it stays fully public until a librarian
// acts. Self-flagging is refused (403), a duplicate open flag is refused
// (409), and a blank reason is refused (400).
reviewsRouter.post("/:isbn13/:reviewId/flag", async (req: Request, res: Response) => {
  const isbn13 = await requireCatalogIsbn(req, res);
  if (!isbn13) {
    return;
  }
  const userId = currentUser(req)!.id;
  const reviewId = Number(req.params.reviewId);
  if (!Number.isInteger(reviewId)) {
    res.status(404).json({ error: "Review not found." });
    return;
  }
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review || review.isbn13 !== isbn13) {
    res.status(404).json({ error: "Review not found." });
    return;
  }
  if (review.userId === userId) {
    res.status(403).json({ error: "You can't flag your own review." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!reason) {
    res.status(400).json({ error: "A flag needs a reason." });
    return;
  }
  const duplicate = await prisma.reviewFlag.findFirst({
    where: { reviewId: review.id, flaggerId: userId, status: "OPEN" },
  });
  if (duplicate) {
    res.status(409).json({ error: "You've already flagged this review." });
    return;
  }
  const flag = await prisma.reviewFlag.create({
    data: { reviewId: review.id, flaggerId: userId, reason },
  });
  res.status(201).json({ ok: true, flag: { id: flag.id, reason: flag.reason } });
});
