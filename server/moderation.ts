import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, requireRole } from "./auth.js";

export type ModerationFlagDto = {
  id: number;
  reason: string;
  createdAt: string;
  flaggedBy: string;
  review: {
    id: number;
    author: string;
    rating: number | null;
    text: string | null;
    isbn13: string;
    title: string;
  };
};

/**
 * Librarian moderation queue (Story 08): open flags on community reviews,
 * with either outcome available per flag — dismiss (the review stays public
 * and unchanged) or hide the review with a recorded reason. Hiding resolves
 * every open flag on that review. Reader access is refused with 403.
 */
export const moderationRouter = Router();

moderationRouter.use(requireAuth, requireRole("librarian"));

// Open flags, newest first, each carrying the flagged review and its book.
moderationRouter.get("/", async (_req: Request, res: Response) => {
  const flags = await prisma.reviewFlag.findMany({
    where: { status: "OPEN" },
    include: {
      flagger: { select: { name: true } },
      review: {
        include: {
          user: { select: { name: true } },
          book: { select: { isbn13: true, title: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json({
    flags: flags.map((flag) => ({
      id: flag.id,
      reason: flag.reason,
      createdAt: flag.createdAt.toISOString(),
      flaggedBy: flag.flagger.name,
      review: {
        id: flag.review.id,
        author: flag.review.user.name,
        rating: flag.review.rating,
        text: flag.review.text,
        isbn13: flag.review.book.isbn13,
        title: flag.review.book.title,
      },
    })) satisfies ModerationFlagDto[],
  });
});

// Dismiss the selected flag: the review is untouched and stays fully public.
moderationRouter.post("/flags/:flagId/dismiss", async (req: Request, res: Response) => {
  const flagId = Number(req.params.flagId);
  if (!Number.isInteger(flagId)) {
    res.status(404).json({ error: "Flag not found." });
    return;
  }
  const flag = await prisma.reviewFlag.findUnique({ where: { id: flagId } });
  if (!flag) {
    res.status(404).json({ error: "Flag not found." });
    return;
  }
  if (flag.status !== "OPEN") {
    res.status(409).json({ error: "This flag has already been resolved." });
    return;
  }
  await prisma.reviewFlag.update({
    where: { id: flag.id },
    data: { status: "DISMISSED", resolvedAt: new Date() },
  });
  res.json({ ok: true });
});

// Hide a review with a recorded reason. Hiding requires a non-empty reason,
// resolves all of the review's open flags, and is final for this story: the
// review's content disappears from other readers and its rating leaves the
// public summary. The author's shelf entry and reading goal are untouched.
moderationRouter.post("/reviews/:reviewId/hide", async (req: Request, res: Response) => {
  const reviewId = Number(req.params.reviewId);
  if (!Number.isInteger(reviewId)) {
    res.status(404).json({ error: "Review not found." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!reason) {
    res.status(400).json({ error: "Hiding a review needs a reason." });
    return;
  }
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review) {
    res.status(404).json({ error: "Review not found." });
    return;
  }
  if (review.hiddenAt) {
    res.status(409).json({ error: "This review is already hidden." });
    return;
  }
  const now = new Date();
  await prisma.$transaction([
    prisma.review.update({
      where: { id: review.id },
      data: { hiddenAt: now, hiddenReason: reason },
    }),
    prisma.reviewFlag.updateMany({
      where: { reviewId: review.id, status: "OPEN" },
      data: { status: "HIDDEN", resolvedAt: now },
    }),
  ]);
  res.json({ ok: true });
});
