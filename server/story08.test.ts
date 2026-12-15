import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { IsbnMock } from "../features/support/isbn-mock.js";
import { startIsbnMock } from "../features/support/isbn-mock.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");
const dbFile = path.join(rootDir, ".data", "story08-test.sqlite");
const dbUrl = "file:../.data/story08-test.sqlite";

type AppModule = typeof import("./app.js");
type DbModule = typeof import("./db.js");
type PasswordsModule = typeof import("./passwords.js");

let appModule: AppModule;
let dbModule: DbModule;
let passwordsModule: PasswordsModule;
let isbnMock: IsbnMock;

function extractSessionCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const session = cookies.find((cookie) => cookie.startsWith("mylibrary_session="));
  expect(session, "expected a session cookie").toBeDefined();
  return session!.split(";")[0];
}

async function cookieFor(email: string): Promise<string> {
  const res = await request(appModule.createApp())
    .post("/api/auth/login")
    .send({ email, password: "password123" });
  expect(res.status).toBe(200);
  return extractSessionCookie(res);
}

async function createBook(isbn13: string, title: string): Promise<void> {
  await dbModule.prisma.book.create({
    data: {
      isbn13,
      title,
      authors: JSON.stringify(["Test Author"]),
      pageCount: 300,
      publishYear: 2000,
      description: null,
      coverUrl: null,
    },
  });
}

beforeAll(async () => {
  fs.mkdirSync(path.join(rootDir, ".data"), { recursive: true });
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
  process.env.DATABASE_URL = dbUrl;
  isbnMock = await startIsbnMock();
  process.env.ISBN_API_BASE_URL = isbnMock.url;
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  execFileSync(npx, ["prisma", "db", "push", "--skip-generate"], {
    cwd: rootDir,
    env: { ...process.env },
    stdio: "pipe",
  });
  appModule = await import("./app.js");
  dbModule = await import("./db.js");
  passwordsModule = await import("./passwords.js");

  const prisma = dbModule.prisma;
  for (const [email, name, role] of [
    ["reader1@mylibrary.local", "Robin Reader", "reader"],
    ["reader2@mylibrary.local", "Sam Reader", "reader"],
    ["librarian@mylibrary.local", "Casey Librarian", "librarian"],
  ] as const) {
    await prisma.user.create({
      data: { email, name, role, passwordHash: passwordsModule.hashPassword("password123") },
    });
  }
  await createBook("9780441172719", "Dune");
});

afterAll(async () => {
  await isbnMock.close();
  await dbModule.prisma.$disconnect();
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
});

const R1 = "reader1@mylibrary.local";
const R2 = "reader2@mylibrary.local";
const LIB = "librarian@mylibrary.local";

// Each test asserts on the whole open-flag queue, so start every case with an
// empty flag table (books and reviews are per-test scratch anyway).
beforeEach(async () => {
  await dbModule.prisma.reviewFlag.deleteMany();
});

let scratchSeq = 0;
function isbnCheckDigit(digits12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}
/** Fresh catalog book per test so flag/review state never leaks between cases. */
async function freshBook(title = "Scratch Book"): Promise<string> {
  scratchSeq += 1;
  const digits12 = `9780000008${String(scratchSeq).padStart(2, "0")}`;
  const isbn13 = `${digits12}${isbnCheckDigit(digits12)}`;
  await createBook(isbn13, `${title} ${scratchSeq}`);
  return isbn13;
}

async function reviewIdOf(cookie: string, isbn13: string): Promise<number> {
  const res = await request(appModule.createApp())
    .get(`/api/reviews/${isbn13}`)
    .set("Cookie", cookie);
  expect(res.status).toBe(200);
  const reviews = (res.body as { reviews: Array<{ id: number }> }).reviews;
  expect(reviews.length).toBeGreaterThan(0);
  return reviews[0].id;
}

type ModerationFlagsBody = {
  flags: Array<{
    id: number;
    reason: string;
    flaggedBy: string;
    review: { id: number; author: string; isbn13: string; title: string; text: string | null };
  }>;
};

async function openFlags(libCookie: string): Promise<ModerationFlagsBody["flags"]> {
  const res = await request(appModule.createApp())
    .get("/api/moderation")
    .set("Cookie", libCookie);
  expect(res.status).toBe(200);
  return (res.body as ModerationFlagsBody).flags;
}

describe("flagging another reader's review", () => {
  it("creates an open flag without altering the review or its rating", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Flag Target");
    const r1 = await cookieFor(R1);
    const rated = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", r1)
      .send({ rating: 4, text: "Contested review." });
    expect(rated.status).toBe(200);

    const r2 = await cookieFor(R2);
    const reviewId = await reviewIdOf(r1, isbn13);
    const flagged = await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "Spam violates community guidelines" });
    expect(flagged.status).toBe(201);

    const flag = await dbModule.prisma.reviewFlag.findUnique({ where: { id: (flagged.body as { flag: { id: number } }).flag.id } });
    expect(flag?.status).toBe("OPEN");
    expect(flag?.reason).toBe("Spam violates community guidelines");

    // The review stays fully public with its rating still counting.
    const list = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", r2);
    expect((list.body as { reviews: unknown[] }).reviews).toHaveLength(1);
    expect((list.body as { summary: { average: number; count: number } }).summary).toEqual({
      average: 4,
      count: 1,
    });
  });

  it("refuses a reader flagging their own review with 403", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Self Flag");
    const r1 = await cookieFor(R1);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 3, text: "Mine." });
    const reviewId = await reviewIdOf(r1, isbn13);
    const res = await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r1)
      .send({ reason: "Testing self-flag." });
    expect(res.status).toBe(403);
    expect(await dbModule.prisma.reviewFlag.count()).toBe(0);
  });

  it("refuses a duplicate open flag on the same review with 409", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Duplicate Flag");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 3, text: "Reported." });
    const reviewId = await reviewIdOf(r1, isbn13);
    const first = await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "First reason." });
    expect(first.status).toBe(201);
    const second = await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "Second reason." });
    expect(second.status).toBe(409);
    expect(await dbModule.prisma.reviewFlag.count()).toBe(1);
  });

  it("refuses a blank flag reason with 400", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Blank Flag");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 2, text: "Needs reason." });
    const reviewId = await reviewIdOf(r1, isbn13);
    for (const reason of ["", "   "]) {
      const res = await request(app)
        .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
        .set("Cookie", r2)
        .send({ reason });
      expect(res.status).toBe(400);
    }
    expect(await dbModule.prisma.reviewFlag.count()).toBe(0);
  });

  it("refuses flagging an unknown review with 404", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Unknown Flag Target");
    const r2 = await cookieFor(R2);
    const res = await request(app)
      .post(`/api/reviews/${isbn13}/999999/flag`)
      .set("Cookie", r2)
      .send({ reason: "Nobody there." });
    expect(res.status).toBe(404);
  });
});

describe("the moderation queue is librarian-only", () => {
  it("refuses a reader with 403 and a signed-out caller with 401", async () => {
    const app = appModule.createApp();
    const r1 = await cookieFor(R1);
    const reader = await request(app).get("/api/moderation").set("Cookie", r1);
    expect(reader.status).toBe(403);
    const anon = await request(app).get("/api/moderation");
    expect(anon.status).toBe(401);
  });

  it("lists open flags with their review, book, and flagger for a librarian", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Queue Target");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    const lib = await cookieFor(LIB);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 5, text: "Queued review." });
    const reviewId = await reviewIdOf(r1, isbn13);
    await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "Queue reason." });
    const flags = await openFlags(lib);
    expect(flags).toHaveLength(1);
    expect(flags[0].reason).toBe("Queue reason.");
    expect(flags[0].flaggedBy).toBe("Sam Reader");
    expect(flags[0].review.text).toBe("Queued review.");
    expect(flags[0].review.isbn13).toBe(isbn13);
  });
});

describe("dismissing a flag", () => {
  it("resolves the selected flag and leaves the review public and unchanged", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Dismiss Target");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    const lib = await cookieFor(LIB);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 4, text: "False alarm." });
    const reviewId = await reviewIdOf(r1, isbn13);
    await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "Looks suspicious." });
    const [flag] = await openFlags(lib);

    const dismissed = await request(app)
      .post(`/api/moderation/flags/${flag.id}/dismiss`)
      .set("Cookie", lib);
    expect(dismissed.status).toBe(200);
    const stored = await dbModule.prisma.reviewFlag.findUnique({ where: { id: flag.id } });
    expect(stored?.status).toBe("DISMISSED");
    expect(stored?.resolvedAt).not.toBeNull();
    expect(await openFlags(lib)).toHaveLength(0);

    // The review is untouched and still counts.
    const list = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", r2);
    expect((list.body as { reviews: unknown[] }).reviews).toHaveLength(1);
    expect((list.body as { summary: { average: number; count: number } }).summary).toEqual({
      average: 4,
      count: 1,
    });

    // Resolving twice is refused; an unknown flag is 404.
    const again = await request(app)
      .post(`/api/moderation/flags/${flag.id}/dismiss`)
      .set("Cookie", lib);
    expect(again.status).toBe(409);
    const missing = await request(app)
      .post("/api/moderation/flags/999999/dismiss")
      .set("Cookie", lib);
    expect(missing.status).toBe(404);
  });
});

describe("hiding a review", () => {
  it("hides the review with its reason, resolves all open flags, and drops the rating from public summaries", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Hide Target");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    const lib = await cookieFor(LIB);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 5, text: "Offensive things here." });
    const reviewId = await reviewIdOf(r1, isbn13);
    // Two readers flag the same review (a reader and the librarian can both flag).
    await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "First flag." });
    await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", lib)
      .send({ reason: "Second flag." });

    const hidden = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "Violates community guidelines" });
    expect(hidden.status).toBe(200);

    const review = await dbModule.prisma.review.findUnique({ where: { id: reviewId } });
    expect(review?.hiddenAt).not.toBeNull();
    expect(review?.hiddenReason).toBe("Violates community guidelines");
    const flags = await dbModule.prisma.reviewFlag.findMany({ where: { reviewId } });
    expect(flags).toHaveLength(2);
    for (const flag of flags) {
      expect(flag.status).toBe("HIDDEN");
      expect(flag.resolvedAt).not.toBeNull();
    }
    expect(await openFlags(lib)).toHaveLength(0);

    // The rating leaves the public summary on the book page and catalog cards.
    const detail = await request(app).get(`/api/books/${isbn13}`).set("Cookie", r2);
    expect((detail.body as { book: { ratings: { average: number | null; count: number } } }).book.ratings).toEqual({
      average: null,
      count: 0,
    });
    const catalog = await request(app).get(`/api/books?search=Hide%20Target`).set("Cookie", r2);
    const card = (catalog.body as { books: Array<{ isbn13: string; ratings: { average: number | null; count: number } }> }).books.find(
      (book) => book.isbn13 === isbn13,
    );
    expect(card?.ratings).toEqual({ average: null, count: 0 });

    // Other readers do not see the content; the author does, with the reason.
    const otherView = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", r2);
    expect((otherView.body as { reviews: unknown[] }).reviews).toHaveLength(0);
    const authorView = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", r1);
    const authorReviews = (authorView.body as { reviews: Array<{ hidden: boolean; hiddenReason: string | null }> }).reviews;
    expect(authorReviews).toHaveLength(1);
    expect(authorReviews[0].hidden).toBe(true);
    expect(authorReviews[0].hiddenReason).toBe("Violates community guidelines");
  });

  it("refuses a blank reason with 400, an unknown review with 404, and re-hiding with 409", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Hide Validation");
    const r1 = await cookieFor(R1);
    const lib = await cookieFor(LIB);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 3, text: "Soon hidden." });
    const reviewId = await reviewIdOf(r1, isbn13);

    const blank = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "   " });
    expect(blank.status).toBe(400);
    const missing = await request(app)
      .post("/api/moderation/reviews/999999/hide")
      .set("Cookie", lib)
      .send({ reason: "Nobody there." });
    expect(missing.status).toBe(404);
    const hidden = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "First hiding." });
    expect(hidden.status).toBe(200);
    const again = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "Second hiding." });
    expect(again.status).toBe(409);
  });

  it("refuses a reader hiding a review with 403", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Reader Hide");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 2, text: "Protected." });
    const reviewId = await reviewIdOf(r1, isbn13);
    const res = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", r2)
      .send({ reason: "Reader trying to moderate." });
    expect(res.status).toBe(403);
  });
});

describe("the author cannot bypass moderation while hidden", () => {
  it("refuses editing, deleting, or reposting a hidden review with 409", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Locked Review");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    const lib = await cookieFor(LIB);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 5, text: "Hidden forever." });
    const reviewId = await reviewIdOf(r1, isbn13);
    await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "Guideline violation." });
    const hidden = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "Violates community guidelines" });
    expect(hidden.status).toBe(200);

    const edited = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", r1)
      .send({ rating: 1, text: "Reposted to bypass moderation." });
    expect(edited.status).toBe(409);
    const editedById = await request(app)
      .put(`/api/reviews/${isbn13}/${reviewId}`)
      .set("Cookie", r1)
      .send({ rating: 1, text: "Edited by id." });
    expect(editedById.status).toBe(409);
    const deleted = await request(app).delete(`/api/reviews/${isbn13}`).set("Cookie", r1);
    expect(deleted.status).toBe(409);
    const deletedById = await request(app)
      .delete(`/api/reviews/${isbn13}/${reviewId}`)
      .set("Cookie", r1);
    expect(deletedById.status).toBe(409);

    // The record is untouched: still hidden, still owned, still absent from others.
    const review = await dbModule.prisma.review.findUnique({ where: { id: reviewId } });
    expect(review?.hiddenAt).not.toBeNull();
    expect(review?.text).toBe("Hidden forever.");
    const otherView = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", r2);
    expect((otherView.body as { reviews: unknown[] }).reviews).toHaveLength(0);
  });

  it("leaves the author's shelf entry and reading goal untouched", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Guarded Goal");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    const lib = await cookieFor(LIB);
    const shelved = await request(app)
      .put(`/api/shelves/${isbn13}`)
      .set("Cookie", r1)
      .send({ status: "finished" });
    expect(shelved.status).toBe(200);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 4, text: "Loved it." });
    const reviewId = await reviewIdOf(r1, isbn13);
    await request(app)
      .post(`/api/reviews/${isbn13}/${reviewId}/flag`)
      .set("Cookie", r2)
      .send({ reason: "Off topic." });
    const hidden = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "Off topic and abusive" });
    expect(hidden.status).toBe(200);

    const shelf = await request(app).get(`/api/shelves/${isbn13}`).set("Cookie", r1);
    expect(shelf.status).toBe(200);
    expect((shelf.body as { shelf: { status: string } }).shelf.status).toBe("finished");
    const year = new Date().getFullYear();
    const goal = await request(app).get(`/api/goal?year=${year}`).set("Cookie", r1);
    expect(goal.status).toBe(200);
    expect((goal.body as { finished: number }).finished).toBe(1);
  });
});

describe("preserved rating behavior around hidden reviews", () => {
  it("still excludes a did-not-finish reader's rating from the public summary", async () => {
    const app = appModule.createApp();
    const isbn13 = await freshBook("Dnf Still Excluded");
    const r1 = await cookieFor(R1);
    const r2 = await cookieFor(R2);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 5, text: "Abandoned." });
    await request(app).put(`/api/shelves/${isbn13}`).set("Cookie", r1).send({ status: "dnf", stoppedAt: 40, stoppedReason: "Never found its footing." });
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r2).send({ rating: 3, text: "Still here." });
    const summary = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", r2);
    expect((summary.body as { summary: { average: number; count: number } }).summary).toEqual({
      average: 3,
      count: 1,
    });
  });

  it("counts a hidden review's rating again never happens: hiding is final for this story", async () => {
    // No un-hide action exists (approved Story 08 decision): a hidden review
    // stays out of the summary with no librarian route back in.
    const app = appModule.createApp();
    const isbn13 = await freshBook("Final Hide");
    const r1 = await cookieFor(R1);
    const lib = await cookieFor(LIB);
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", r1).send({ rating: 4, text: "Gone from public view." });
    const reviewId = await reviewIdOf(r1, isbn13);
    await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "Violates community guidelines" });
    const detail = await request(app).get(`/api/books/${isbn13}`).set("Cookie", lib);
    expect((detail.body as { book: { ratings: { count: number } } }).book.ratings.count).toBe(0);
  });
});
