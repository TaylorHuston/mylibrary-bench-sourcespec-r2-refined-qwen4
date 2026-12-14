import { Router, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { requireAuth, currentUser } from "./auth.js";
import { isValidIsbn13 } from "./isbn.js";

export const MAX_TAG_LENGTH = 50;

export type TagDto = { id: number; label: string };

/** Express 5 params can be typed as string | string[]; path params are always single. */
function param(value: string | string[] | undefined): string {
  const first = Array.isArray(value) ? value[0] : value;
  return first ?? "";
}

/** Trim and lowercase for case-insensitive dedupe; blank when unusable. */
export function normalizeLabel(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

/**
 * Validate a free-form label: non-blank after trimming and at most
 * MAX_TAG_LENGTH characters. Returns the trimmed label or null when invalid.
 */
export function validLabel(raw: unknown): string | null {
  const label = normalizeLabel(raw);
  if (!label || label.length > MAX_TAG_LENGTH) {
    return null;
  }
  return label;
}

export function tagsOf(tags: Array<{ id: number; label: string }>): TagDto[] {
  return tags.map((tag) => ({ id: tag.id, label: tag.label }));
}

/**
 * The reader's private tags on their own shelf entry. Mounted under
 * /api/shelves so every route inherits the shelf ISBN path param; tags are
 * erased with the shelf entry (schema cascade) and never shared between
 * readers.
 */
export const tagsRouter = Router();

tagsRouter.use(requireAuth);

// Add a tag to the caller's own shelf entry for this book. Adding the same
// label again (any casing) keeps the single stored label — no duplicate.
tagsRouter.post("/:isbn13/tags", async (req: Request, res: Response) => {
  const isbn13 = param(req.params.isbn13);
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
      .json({ error: `A tag must be text of 1 to ${MAX_TAG_LENGTH} characters.` });
    return;
  }
  const userId = currentUser(req)!.id;
  const entry = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13 } },
  });
  if (!entry) {
    res
      .status(409)
      .json({ error: "Add the book to your shelf before tagging it." });
    return;
  }
  const labelKey = label.toLowerCase();
  const existing = await prisma.shelfTag.findUnique({
    where: { shelfEntryId_labelKey: { shelfEntryId: entry.id, labelKey } },
  });
  if (!existing) {
    await prisma.shelfTag.create({
      data: { shelfEntryId: entry.id, label, labelKey },
    });
  }
  const tags = await prisma.shelfTag.findMany({
    where: { shelfEntryId: entry.id },
    orderBy: { label: "asc" },
  });
  res.status(existing ? 200 : 201).json({ tags: tagsOf(tags) });
});

// Remove one of the caller's own tags. A tag that does not exist — or that
// belongs to another reader's shelf entry — is reported as not found, so
// tag existence never leaks across readers.
tagsRouter.delete("/:isbn13/tags/:tagId", async (req: Request, res: Response) => {
  const isbn13 = param(req.params.isbn13);
  const tagId = Number(param(req.params.tagId));
  if (!isValidIsbn13(isbn13) || !Number.isInteger(tagId) || tagId < 1) {
    res.status(404).json({ error: "Tag not found." });
    return;
  }
  const userId = currentUser(req)!.id;
  const entry = await prisma.shelfEntry.findUnique({
    where: { userId_isbn13: { userId, isbn13 } },
  });
  const tag = entry
    ? await prisma.shelfTag.findFirst({
        where: { id: tagId, shelfEntryId: entry.id },
      })
    : null;
  if (!tag) {
    res.status(404).json({ error: "Tag not found." });
    return;
  }
  await prisma.shelfTag.delete({ where: { id: tag.id } });
  res.json({ ok: true });
});
