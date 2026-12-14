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
const dbFile = path.join(rootDir, ".data", "story06-test.sqlite");
const dbUrl = "file:../.data/story06-test.sqlite";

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
  await createBook("9780140449136", "The Odyssey");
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

let scratchSeq = 0;
function isbnCheckDigit(digits12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}
/** Fresh catalog book per test so shelf/tag state never leaks between cases. */
async function freshBook(title = "Scratch Book"): Promise<string> {
  scratchSeq += 1;
  const digits12 = `9780000006${String(scratchSeq).padStart(2, "0")}`;
  const isbn13 = `${digits12}${isbnCheckDigit(digits12)}`;
  await createBook(isbn13, `${title} ${scratchSeq}`);
  return isbn13;
}

async function shelf(email: string, isbn13: string): Promise<string> {
  const cookie = await cookieFor(email);
  const res = await request(appModule.createApp())
    .put(`/api/shelves/${isbn13}`)
    .set("Cookie", cookie)
    .send({ status: "reading" });
  expect(res.status).toBe(200);
  return cookie;
}

describe("private shelf tags", () => {
  it("refuses tag routes without a session", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    expect((await request(app).post(`/api/shelves/${isbn}/tags`).send({ label: "x" })).status).toBe(401);
    expect((await request(app).delete(`/api/shelves/${isbn}/tags/1`)).status).toBe(401);
  });

  it("adds and removes the reader's own tags", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn);

    const added = await request(app)
      .post(`/api/shelves/${isbn}/tags`)
      .set("Cookie", cookie)
      .send({ label: " re-read " });
    expect(added.status).toBe(201);
    expect(added.body.tags).toEqual([{ id: expect.any(Number), label: "re-read" }]);

    // Case-insensitive dedupe: "Re-Read" keeps the single stored label.
    const dup = await request(app)
      .post(`/api/shelves/${isbn}/tags`)
      .set("Cookie", cookie)
      .send({ label: "Re-Read" });
    expect(dup.status).toBe(200);
    expect(dup.body.tags).toHaveLength(1);

    const shelfRes = await request(app).get(`/api/shelves/${isbn}`).set("Cookie", cookie);
    expect(shelfRes.body.shelf.tags).toHaveLength(1);

    const removed = await request(app)
      .delete(`/api/shelves/${isbn}/tags/${added.body.tags[0].id}`)
      .set("Cookie", cookie);
    expect(removed.status).toBe(200);
    const after = await request(app).get(`/api/shelves/${isbn}`).set("Cookie", cookie);
    expect(after.body.shelf.tags).toHaveLength(0);
  });

  it("refuses blank and overlong labels", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn);
    expect(
      (await request(app).post(`/api/shelves/${isbn}/tags`).set("Cookie", cookie).send({ label: "   " })).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/shelves/${isbn}/tags`)
          .set("Cookie", cookie)
          .send({ label: "x".repeat(51) })
      ).status,
    ).toBe(400);
  });

  it("refuses tagging a book that is not on the shelf", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await cookieFor(R1);
    const res = await request(app)
      .post(`/api/shelves/${isbn}/tags`)
      .set("Cookie", cookie)
      .send({ label: "someday" });
    expect(res.status).toBe(409);
  });

  it("keeps tags private: another reader cannot see or remove them", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const r1 = await shelf(R1, isbn);
    const added = await request(app)
      .post(`/api/shelves/${isbn}/tags`)
      .set("Cookie", r1)
      .send({ label: "secret" });
    const tagId = added.body.tags[0].id;

    // reader2 shelves the same book and cannot remove reader1's tag by id.
    const r2 = await shelf(R2, isbn);
    const peek = await request(app).get(`/api/shelves/${isbn}`).set("Cookie", r2);
    expect(peek.body.shelf.tags).toHaveLength(0);
    const steal = await request(app)
      .delete(`/api/shelves/${isbn}/tags/${tagId}`)
      .set("Cookie", r2);
    expect(steal.status).toBe(404);

    // reader1's tag survives untouched.
    const own = await request(app).get(`/api/shelves/${isbn}`).set("Cookie", r1);
    expect(own.body.shelf.tags).toHaveLength(1);
  });

  it("erases tags with the shelf entry but never the book's warnings", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const lib = await cookieFor(LIB);
    await request(app)
      .post(`/api/books/${isbn}/warnings`)
      .set("Cookie", lib)
      .send({ label: "violence" });
    const r1 = await shelf(R1, isbn);
    await request(app)
      .post(`/api/shelves/${isbn}/tags`)
      .set("Cookie", r1)
      .send({ label: "keep-me" });

    const removed = await request(app).delete(`/api/shelves/${isbn}`).set("Cookie", r1);
    expect(removed.status).toBe(200);
    expect(await dbModule.prisma.shelfTag.count({ where: { label: "keep-me" } })).toBe(0);

    // The warning is canonical to the book and unaffected by shelf removal.
    const book = await request(app).get(`/api/books/${isbn}`).set("Cookie", r1);
    expect(book.body.book.contentWarnings).toEqual(["violence"]);

    // Re-shelving starts with no tags.
    await shelf(R1, isbn);
    const reShelved = await request(app).get(`/api/shelves/${isbn}`).set("Cookie", r1);
    expect(reShelved.body.shelf.tags).toHaveLength(0);
  });
});

describe("shared content warnings", () => {
  it("lets librarians add and remove warnings, deduplicated case-insensitively", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const lib = await cookieFor(LIB);
    const added = await request(app)
      .post(`/api/books/${isbn}/warnings`)
      .set("Cookie", lib)
      .send({ label: " Violence " });
    expect(added.status).toBe(201);
    expect(added.body.contentWarnings).toEqual(["Violence"]);

    const dup = await request(app)
      .post(`/api/books/${isbn}/warnings`)
      .set("Cookie", lib)
      .send({ label: "violence" });
    expect(dup.status).toBe(200);
    expect(dup.body.contentWarnings).toEqual(["Violence"]);

    const removed = await request(app)
      .delete(`/api/books/${isbn}/warnings`)
      .set("Cookie", lib)
      .send({ label: "VIOLENCE" });
    expect(removed.status).toBe(200);
    expect(removed.body.contentWarnings).toEqual([]);
  });

  it("refuses blank and overlong warning labels", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const lib = await cookieFor(LIB);
    expect(
      (await request(app).post(`/api/books/${isbn}/warnings`).set("Cookie", lib).send({ label: "" })).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/books/${isbn}/warnings`)
          .set("Cookie", lib)
          .send({ label: "z".repeat(51) })
      ).status,
    ).toBe(400);
  });

  it("forbids readers from mutating warnings", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const reader = await cookieFor(R1);
    expect(
      (await request(app).post(`/api/books/${isbn}/warnings`).set("Cookie", reader).send({ label: "spoiler" })).status,
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/books/${isbn}/warnings`).set("Cookie", reader).send({ label: "spoiler" })).status,
    ).toBe(403);
  });

  it("shows warnings on the book page to every signed-in reader", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const lib = await cookieFor(LIB);
    await request(app)
      .post(`/api/books/${isbn}/warnings`)
      .set("Cookie", lib)
      .send({ label: "violence" });
    const reader = await cookieFor(R1);
    const book = await request(app).get(`/api/books/${isbn}`).set("Cookie", reader);
    expect(book.body.book.contentWarnings).toEqual(["violence"]);
  });

  it("404s warning mutations for unknown books", async () => {
    const app = appModule.createApp();
    const lib = await cookieFor(LIB);
    expect(
      (await request(app).post("/api/books/9780000000099/warnings").set("Cookie", lib).send({ label: "x" })).status,
    ).toBe(404);
  });
});

describe("catalog warning exclusion and library tag filter", () => {
  it("hides books carrying any excluded warning, before pagination", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const lib = await cookieFor(LIB);
    await request(app).post(`/api/books/${isbn}/warnings`).set("Cookie", lib).send({ label: "violence" });
    const reader = await cookieFor(R1);

    const all = await request(app).get("/api/books").set("Cookie", reader);
    expect(all.body.books.map((b: { isbn13: string }) => b.isbn13)).toContain(isbn);

    const excluded = await request(app)
      .get(`/api/books?exclude=${encodeURIComponent("violence")}`)
      .set("Cookie", reader);
    expect(excluded.body.books.map((b: { isbn13: string }) => b.isbn13)).not.toContain(isbn);
    expect(excluded.body.exclude).toEqual(["violence"]);
    expect(excluded.body.availableWarnings).toContain("violence");

    // A non-matching exclusion leaves the book visible.
    const other = await request(app)
      .get("/api/books?exclude=distress")
      .set("Cookie", reader);
    expect(other.body.books.map((b: { isbn13: string }) => b.isbn13)).toContain(isbn);
  });

  it("filters the library by the reader's own tags (any-of, case-insensitive)", async () => {
    const app = appModule.createApp();
    const isbnA = await freshBook("Tagged A");
    const isbnB = await freshBook("Tagged B");
    const r1 = await shelf(R1, isbnA);
    await shelf(R1, isbnB);
    const r2 = await shelf(R2, isbnB);
    await request(app).post(`/api/shelves/${isbnA}/tags`).set("Cookie", r1).send({ label: "favorites" });
    await request(app).post(`/api/shelves/${isbnB}/tags`).set("Cookie", r1).send({ label: "gift" });
    await request(app).post(`/api/shelves/${isbnB}/tags`).set("Cookie", r2).send({ label: "theirs" });

    const res = await request(app)
      .get(`/api/library?tag=${encodeURIComponent("FAVORITES,gift")}`)
      .set("Cookie", r1);
    expect(res.status).toBe(200);
    const isbns = res.body.entries.map((e: { isbn13: string }) => e.isbn13);
    expect(isbns).toContain(isbnA);
    expect(isbns).toContain(isbnB);
    expect(res.body.tags).toEqual(["FAVORITES", "gift"]);
    expect(res.body.availableTags).toContain("favorites");
    expect(res.body.availableTags).toContain("gift");
    // reader2 never sees reader1's tags in their own library.
    const peek = await request(app).get("/api/library?tag=FAVORITES").set("Cookie", r2);
    expect(peek.body.entries).toHaveLength(0);
    const own = await request(app).get("/api/library").set("Cookie", r2);
    const ownEntry = own.body.entries.find((e: { isbn13: string }) => e.isbn13 === isbnB);
    expect(ownEntry.tags).toEqual(["theirs"]);
    expect(own.body.availableTags).toContain("theirs");
    // reader1's tags never appear in reader2's library.
    expect(own.body.availableTags).not.toContain("favorites");
    expect(own.body.availableTags).not.toContain("gift");
  });

  it("treats an unused tag filter as an empty result, not an error", async () => {
    const app = appModule.createApp();
    const r1 = await cookieFor(R1);
    const res = await request(app).get("/api/library?tag=zzz-unused").set("Cookie", r1);
    expect(res.status).toBe(200);
    expect(res.body.entries).toHaveLength(0);
  });
});
