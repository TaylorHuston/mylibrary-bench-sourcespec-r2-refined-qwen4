import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, currentUser } from "./auth.js";

// Yearly reading stats (Story 09). The figures are derived from the reader's
// read sessions — the same source the annual reading goal counts — so re-reads
// and removed reads keep the stats and the goal consistent.

export type StatsResponse = {
  year: number;
  // Completed reads finished inside the year (a re-read finished in the year
  // counts again, matching the Annual Reading Goal rule).
  finishedReads: number;
  // Canonical page counts summed across those finished reads; a book with an
  // unknown page count contributes 0 (never NaN).
  finishedPages: number;
  // Average of the reader's own ratings across the distinct rated books
  // finished in the year. The owner's rating counts even when a librarian has
  // hidden it from public view. null when no rated finished books exist.
  averageRating: number | null;
  // Did-not-finish outcomes recorded in the year, kept strictly separate from
  // the finished figures: abandoned reads and the pages read before stopping.
  // An abandonment is attributed to the year its outcome was recorded; an
  // undated did-not-finish session (legacy data) is attributed to no year.
  dnfReads: number;
  dnfPages: number;
};

function parseYear(input: unknown): number | null {
  const year = Number(input);
  return Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : null;
}

/** Year boundaries as a local range for the calendar year (goal pattern). */
function yearRange(year: number): { start: Date; end: Date } {
  return { start: new Date(year, 0, 1), end: new Date(year + 1, 0, 1) };
}

export const statsRouter = Router();

// Stats are private to their reader: the route requires a session and every
// query is scoped to the signed-in user's own id.
statsRouter.use(requireAuth);

statsRouter.get("/", async (req: Request, res: Response) => {
  const userId = currentUser(req)!.id;
  const year =
    req.query.year === undefined || req.query.year === ""
      ? new Date().getFullYear()
      : parseYear(req.query.year);
  if (year === null) {
    res.status(400).json({ error: "Choose a calendar year for the reading stats." });
    return;
  }
  const { start, end } = yearRange(year);

  const finished = await prisma.readSession.findMany({
    where: { userId, status: "FINISHED", finishedAt: { gte: start, lt: end } },
    include: { book: true },
  });
  const finishedPages = finished.reduce((sum, session) => sum + (session.book.pageCount ?? 0), 0);

  // The reader's own ratings for the year's distinct finished books. Hidden
  // reviews still carry the owner's rating, so it counts here (Story 09).
  const finishedIsbn13s = [...new Set(finished.map((session) => session.isbn13))];
  const ratedReviews =
    finishedIsbn13s.length > 0
      ? await prisma.review.findMany({
          where: { userId, isbn13: { in: finishedIsbn13s }, rating: { not: null } },
        })
      : [];
  const ratings = [...new Map(ratedReviews.map((review) => [review.isbn13, review.rating!])).values()];
  const averageRating =
    ratings.length > 0
      ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 100) / 100
      : null;

  // Abandonments recorded in the year. Undated sessions are excluded: they
  // belong to no year unless dated.
  const abandoned = await prisma.readSession.findMany({
    where: { userId, status: "DNF", abandonedAt: { gte: start, lt: end } },
  });
  // Stopping points are page numbers in the baseline; an absent stop adds 0
  // and a percent-recorded stop would convert with the canonical page count
  // (0 when the page count is unknown) — kept as a single whole-page sum.
  const dnfPages = abandoned.reduce((sum, session) => sum + (session.stoppedAt ?? 0), 0);

  const body: StatsResponse = {
    year,
    finishedReads: finished.length,
    finishedPages,
    averageRating,
    dnfReads: abandoned.length,
    dnfPages,
  };
  res.json(body);
});
