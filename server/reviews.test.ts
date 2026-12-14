import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IsbnMock } from "../features/support/isbn-mock.js";
import { startIsbnMock } from "../features/support/isbn-mock.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");
const dbFile = path.join(rootDir, ".data", "reviews-test.sqlite");
const dbUrl = "file:../.data/reviews-test.sqlite";

type AppModule = typeof import("./app.js");
type DbModule = typeof import("./db.js");
type PasswordsModule = typeof import("./passwords.js");
type ReviewsModule = typeof import("./reviews.js");

let appModule: AppModule;
let dbModule: DbModule;
let passwordsModule: PasswordsModule;
let reviewsModule: ReviewsModule;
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
      pageCount: 200,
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
  reviewsModule = await import("./reviews.js");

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
  await createBook("9780140449136", "The Odyssey");
});

afterAll(async () => {
  await isbnMock.close();
  await dbModule.prisma.$disconnect();
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
});

const DUNE = "9780441172719";

let scratchSeq = 0;
function isbnCheckDigit(digits12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}
/** Fresh catalog book per test so review state never leaks between cases. */
async function freshIsbn(): Promise<string> {
  scratchSeq += 1;
  const digits12 = `9780000004${String(scratchSeq).padStart(2, "0")}`;
  const isbn13 = `${digits12}${isbnCheckDigit(digits12)}`;
  await createBook(isbn13, `Scratch ${scratchSeq}`);
  return isbn13;
}

describe("review authentication and 404s", () => {
  it("refuses every reviews route without a session", async () => {
    const app = appModule.createApp();
    expect((await request(app).get(`/api/reviews/${DUNE}`)).status).toBe(401);
    expect((await request(app).put(`/api/reviews/${DUNE}`).send({ rating: 4 })).status).toBe(401);
    expect((await request(app).delete(`/api/reviews/${DUNE}`)).status).toBe(401);
    expect((await request(app).put(`/api/reviews/${DUNE}/1`).send({ rating: 4 })).status).toBe(401);
    expect((await request(app).delete(`/api/reviews/${DUNE}/1`)).status).toBe(401);
  });

  it("404s reviews routes for unknown or malformed ISBNs", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    expect((await request(app).get("/api/reviews/9780000000099").set("Cookie", reader)).status).toBe(404);
    expect((await request(app).get("/api/reviews/12345").set("Cookie", reader)).status).toBe(404);
    expect(
      (await request(app).put("/api/reviews/9780000000099").set("Cookie", reader).send({ rating: 4 })).status,
    ).toBe(404);
    expect(
      (await request(app).delete("/api/reviews/9780000000099").set("Cookie", reader)).status,
    ).toBe(404);
  });
});

describe("rating validation (approved quarter-star bounds)", () => {
  it("accepts quarter multiples from 0.25 to 5.00 and rejects everything else", () => {
    expect(reviewsModule.isValidQuarterRating(0.25)).toBe(true);
    expect(reviewsModule.isValidQuarterRating(3.5)).toBe(true);
    expect(reviewsModule.isValidQuarterRating(5)).toBe(true);
    expect(reviewsModule.isValidQuarterRating(0)).toBe(false);
    expect(reviewsModule.isValidQuarterRating(-1)).toBe(false);
    expect(reviewsModule.isValidQuarterRating(3.3)).toBe(false);
    expect(reviewsModule.isValidQuarterRating(5.25)).toBe(false);
    expect(reviewsModule.isValidQuarterRating(5.5)).toBe(false);
    expect(reviewsModule.isValidQuarterRating("4")).toBe(false);
    expect(reviewsModule.isValidQuarterRating(null)).toBe(false);
  });

  it("refuses invalid ratings without altering saved data", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();

    const good = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader)
      .send({ rating: 4, text: "Sand worms." });
    expect(good.status).toBe(200);

    for (const bad of [0, -1, 3.3, 5.25]) {
      const refused = await request(app)
        .put(`/api/reviews/${isbn13}`)
        .set("Cookie", reader)
        .send({ rating: bad, text: "Tampered." });
      expect(refused.status).toBe(400);
    }

    const after = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", reader);
    expect(after.body.summary).toMatchObject({ average: 4, count: 1 });
    expect(after.body.reviews[0]).toMatchObject({ rating: 4, text: "Sand worms." });
  });

  it("requires a rating, a review, or both", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();
    const empty = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader)
      .send({ rating: null, text: "   " });
    expect(empty.status).toBe(400);
    const stillNothing = await dbModule.prisma.review.findUnique({
      where: { userId_isbn13: { userId: 1, isbn13 } },
    });
    expect(stillNothing).toBeNull();
  });
});

describe("one rating and review per reader per book", () => {
  it("edits in place rather than creating a second record", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();

    const first = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader)
      .send({ rating: 3.5, text: "Good start." });
    expect(first.status).toBe(200);

    const second = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader)
      .send({ rating: 4.25, text: "Grew on me." });
    expect(second.status).toBe(200);
    expect(second.body.review.id).toBe(first.body.review.id);
    expect(second.body.summary).toMatchObject({ average: 4.25, count: 1 });

    const listed = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", reader);
    expect(listed.body.reviews).toHaveLength(1);
    expect(listed.body.reviews[0]).toMatchObject({ rating: 4.25, text: "Grew on me.", isMine: true });
  });

  it("supports a standalone text review that does not move the rating picture", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();

    const reviewOnly = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader)
      .send({ rating: null, text: "No stars, just thoughts." });
    expect(reviewOnly.status).toBe(200);
    expect(reviewOnly.body.review.rating).toBeNull();
    expect(reviewOnly.body.summary).toMatchObject({ average: null, count: 0 });

    const listed = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", reader);
    expect(listed.body.reviews).toHaveLength(1);
    expect(listed.body.reviews[0].text).toBe("No stars, just thoughts.");
  });

  it("deletes the rating and review as one unit", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();

    await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader)
      .send({ rating: 4, text: "Loved it." });
    const removed = await request(app).delete(`/api/reviews/${isbn13}`).set("Cookie", reader);
    expect(removed.status).toBe(200);
    expect(removed.body.summary).toMatchObject({ average: null, count: 0 });

    const listed = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", reader);
    expect(listed.body.reviews).toHaveLength(0);

    const again = await request(app).delete(`/api/reviews/${isbn13}`).set("Cookie", reader);
    expect(again.status).toBe(404);
  });
});

describe("cross-reader ownership", () => {
  it("refuses to edit or delete another reader's review with 403", async () => {
    const app = appModule.createApp();
    const reader1 = await cookieFor("reader1@mylibrary.local");
    const reader2 = await cookieFor("reader2@mylibrary.local");
    const isbn13 = await freshIsbn();

    const own = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader1)
      .send({ rating: 4.5, text: "Mine alone." });
    expect(own.status).toBe(200);
    const reviewId = own.body.review.id as number;

    const edit = await request(app)
      .put(`/api/reviews/${isbn13}/${reviewId}`)
      .set("Cookie", reader2)
      .send({ rating: 1, text: "Tampered." });
    expect(edit.status).toBe(403);

    const remove = await request(app)
      .delete(`/api/reviews/${isbn13}/${reviewId}`)
      .set("Cookie", reader2);
    expect(remove.status).toBe(403);

    const after = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", reader1);
    expect(after.body.reviews[0]).toMatchObject({ rating: 4.5, text: "Mine alone." });
    expect(after.body.summary).toMatchObject({ average: 4.5, count: 1 });

    // reader2 can still keep their own separate record for the same book.
    const ownSecond = await request(app)
      .put(`/api/reviews/${isbn13}`)
      .set("Cookie", reader2)
      .send({ rating: 3, text: "My own take." });
    expect(ownSecond.status).toBe(200);
  });

  it("404s ownership routes for review ids that do not belong to the book", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();
    const missing = await request(app)
      .put(`/api/reviews/${isbn13}/9999`)
      .set("Cookie", reader)
      .send({ rating: 4 });
    expect(missing.status).toBe(404);
  });
});

describe("public rating summary and dynamic DNF exclusion", () => {
  it("averages qualifying ratings and appears on the book list and detail", async () => {
    const app = appModule.createApp();
    const reader1 = await cookieFor("reader1@mylibrary.local");
    const reader2 = await cookieFor("reader2@mylibrary.local");
    const isbn13 = await freshIsbn();

    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", reader1).send({ rating: 4, text: "A" });
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", reader2).send({ rating: 3, text: "B" });

    const detail = await request(app).get(`/api/books/${isbn13}`).set("Cookie", reader1);
    expect(detail.body.book.ratings).toMatchObject({ average: 3.5, count: 2 });

    const list = await request(app).get(`/api/books?search=Scratch`).set("Cookie", reader1);
    const found = list.body.books.find((book: { isbn13: string }) => book.isbn13 === isbn13);
    expect(found.ratings).toMatchObject({ average: 3.5, count: 2 });
  });

  it("excludes a did-not-finish reader's rating immediately and restores it on return", async () => {
    const app = appModule.createApp();
    const reader1 = await cookieFor("reader1@mylibrary.local");
    const reader2 = await cookieFor("reader2@mylibrary.local");
    const isbn13 = await freshIsbn();

    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", reader1).send({ rating: 5, text: "Gave it a shot." });
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", reader2).send({ rating: 3, text: "Solid." });

    // reader1 abandons the book: their 5-star rating leaves the summary.
    await request(app)
      .put(`/api/shelves/${isbn13}`)
      .set("Cookie", reader1)
      .send({ status: "dnf", stoppedAt: 40, stoppedReason: "Never found its footing." });

    const excluded = await request(app).get(`/api/books/${isbn13}`).set("Cookie", reader2);
    expect(excluded.body.book.ratings).toMatchObject({ average: 3, count: 1 });

    // reader1 returns to finished: the same rating counts again.
    await request(app)
      .put(`/api/shelves/${isbn13}`)
      .set("Cookie", reader1)
      .send({ status: "finished" });

    const restored = await request(app).get(`/api/books/${isbn13}`).set("Cookie", reader2);
    expect(restored.body.book.ratings).toMatchObject({ average: 4, count: 2 });

    // The reader's own record is untouched throughout.
    const own = await request(app).get(`/api/reviews/${isbn13}`).set("Cookie", reader1);
    expect(
      own.body.reviews.find((r: { isMine: boolean }) => r.isMine),
    ).toMatchObject({ rating: 5, isMine: true });
  });

  it("counts ratings by readers with no shelf entry", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();
    await request(app).put(`/api/reviews/${isbn13}`).set("Cookie", reader).send({ rating: 3.75 });
    const detail = await request(app).get(`/api/books/${isbn13}`).set("Cookie", reader);
    expect(detail.body.book.ratings).toMatchObject({ average: 3.75, count: 1 });
  });
});
