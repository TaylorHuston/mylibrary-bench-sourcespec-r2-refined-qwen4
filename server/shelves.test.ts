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
const dbFile = path.join(rootDir, ".data", "shelves-test.sqlite");
const dbUrl = "file:../.data/shelves-test.sqlite";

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

async function createBook(
  isbn13: string,
  title: string,
  pageCount: number | null,
): Promise<void> {
  await dbModule.prisma.book.create({
    data: {
      isbn13,
      title,
      authors: JSON.stringify(["Test Author"]),
      pageCount,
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
  await createBook("9780441172719", "Dune", 688);
  await createBook("9780140449136", "The Odyssey", 541);
  await createBook("9780000000002", "Pageless Book", null);
});

afterAll(async () => {
  await isbnMock.close();
  await dbModule.prisma.$disconnect();
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
});

const DUNE = "9780441172719";
const PAGELESS = "9780000000002";

let scratchSeq = 0;
function isbnCheckDigit(digits12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}
/** Fresh catalog book per test so shelf state never leaks between cases. */
async function freshIsbn(pageCount: number | null = 100): Promise<string> {
  scratchSeq += 1;
  const digits12 = `9780000002${String(scratchSeq).padStart(2, "0")}`;
  const isbn13 = `${digits12}${isbnCheckDigit(digits12)}`;
  await dbModule.prisma.book.create({
    data: {
      isbn13,
      title: `Scratch ${scratchSeq}`,
      authors: JSON.stringify(["Test Author"]),
      pageCount,
      publishYear: 2001,
      description: null,
      coverUrl: null,
    },
  });
  return isbn13;
}

describe("shelf authentication and privacy", () => {
  it("refuses every shelf route without a session", async () => {
    const app = appModule.createApp();
    expect((await request(app).get(`/api/shelves/${DUNE}`)).status).toBe(401);
    expect((await request(app).put(`/api/shelves/${DUNE}`).send({ status: "reading" })).status).toBe(401);
    expect(
      (await request(app).put(`/api/shelves/${DUNE}/progress`).send({ progressPages: 1 })).status,
    ).toBe(401);
    expect(
      (await request(app).put(`/api/shelves/${DUNE}/notes`).send({ notes: "hi" })).status,
    ).toBe(401);
    expect((await request(app).delete(`/api/shelves/${DUNE}`)).status).toBe(401);
  });

  it("keeps each reader's shelf private to them", async () => {
    const app = appModule.createApp();
    const reader1 = await cookieFor("reader1@mylibrary.local");
    const reader2 = await cookieFor("reader2@mylibrary.local");

    const added = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader1)
      .send({ status: "reading" });
    expect(added.status).toBe(200);
    expect(added.body.shelf).toMatchObject({ isbn13: DUNE, status: "reading" });

    // reader2 sees no shelf entry for the same book.
    const peek = await request(app).get(`/api/shelves/${DUNE}`).set("Cookie", reader2);
    expect(peek.status).toBe(200);
    expect(peek.body.shelf).toBeNull();

    // reader2 cannot remove reader1's entry.
    const remove = await request(app).delete(`/api/shelves/${DUNE}`).set("Cookie", reader2);
    expect(remove.status).toBe(404);

    // reader1's entry survives untouched.
    const own = await request(app).get(`/api/shelves/${DUNE}`).set("Cookie", reader1);
    expect(own.body.shelf).toMatchObject({ status: "reading" });
  });

  it("404s shelf routes for unknown or malformed ISBNs", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    expect((await request(app).get("/api/shelves/9780000000099").set("Cookie", reader)).status).toBe(404);
    expect((await request(app).get("/api/shelves/12345").set("Cookie", reader)).status).toBe(404);
  });
});

describe("shelf status", () => {
  it("adds to the shelf and changes status", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const added = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "want-to-read" });
    expect(added.status).toBe(200);
    expect(added.body.shelf.status).toBe("want-to-read");

    const changed = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "reading" });
    expect(changed.status).toBe(200);
    expect(changed.body.shelf.status).toBe("reading");

    const rejected = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "somewhere-else" });
    expect(rejected.status).toBe(400);
  });

  it("records when a book is finished", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader2@mylibrary.local");
    const res = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "finished" });
    expect(res.status).toBe(200);
    expect(res.body.shelf.status).toBe("finished");
    expect(typeof res.body.shelf.finishedAt).toBe("string");
    expect(new Date(res.body.shelf.finishedAt).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("requires a stopping point and a quick reason for dnf", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");

    const noStop = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "dnf", stoppedReason: "It just wasn't working for me." });
    expect(noStop.status).toBe(400);

    const noReason = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "dnf", stoppedAt: 120, stoppedReason: "   " });
    expect(noReason.status).toBe(400);

    const zeroStop = await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "dnf", stoppedAt: 0, stoppedReason: "Never got past the first page." });
    expect(zeroStop.status).toBe(200);
    expect(zeroStop.body.shelf).toMatchObject({
      status: "dnf",
      stoppedAt: 0,
      stoppedReason: "Never got past the first page.",
    });
  });
});

describe("shelf progress", () => {
  it("logs pages and normalizes percent when the page count is known", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "reading" });
    const res = await request(app)
      .put(`/api/shelves/${DUNE}/progress`)
      .set("Cookie", reader)
      .send({ progressPages: 344 });
    expect(res.status).toBe(200);
    expect(res.body.shelf).toMatchObject({ progressPages: 344, progressPercent: 50 });
  });

  it("logs percent and normalizes pages when the page count is known", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader2@mylibrary.local");
    await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "reading" });
    const res = await request(app)
      .put(`/api/shelves/${DUNE}/progress`)
      .set("Cookie", reader)
      .send({ progressPercent: 25 });
    expect(res.status).toBe(200);
    expect(res.body.shelf).toMatchObject({ progressPercent: 25, progressPages: 172 });
  });

  it("accepts progress for books whose page count is unknown", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    await request(app)
      .put(`/api/shelves/${PAGELESS}`)
      .set("Cookie", reader)
      .send({ status: "reading" });
    const res = await request(app)
      .put(`/api/shelves/${PAGELESS}/progress`)
      .set("Cookie", reader)
      .send({ progressPages: 40 });
    expect(res.status).toBe(200);
    expect(res.body.shelf).toMatchObject({ progressPages: 40, progressPercent: null });
  });

  it("refuses progress unless the book is on the shelf as reading", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader2@mylibrary.local");
    const isbn13 = await freshIsbn();
    const notShelved = await request(app)
      .put(`/api/shelves/${isbn13}/progress`)
      .set("Cookie", reader)
      .send({ progressPages: 10 });
    expect(notShelved.status).toBe(409);

    const notReading = await request(app)
      .put(`/api/shelves/${isbn13}`)
      .set("Cookie", reader)
      .send({ status: "want-to-read" });
    expect(notReading.status).toBe(200);
    const refused = await request(app)
      .put(`/api/shelves/${isbn13}/progress`)
      .set("Cookie", reader)
      .send({ progressPages: 10 });
    expect(refused.status).toBe(409);
  });

  it("rejects invalid progress values", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();
    await request(app)
      .put(`/api/shelves/${isbn13}`)
      .set("Cookie", reader)
      .send({ status: "reading" });
    const negative = await request(app)
      .put(`/api/shelves/${isbn13}/progress`)
      .set("Cookie", reader)
      .send({ progressPages: -5 });
    expect(negative.status).toBe(400);
    const overTotal = await request(app)
      .put(`/api/shelves/${isbn13}/progress`)
      .set("Cookie", reader)
      .send({ progressPages: 700 });
    expect(overTotal.status).toBe(400);
    const outOfRange = await request(app)
      .put(`/api/shelves/${isbn13}/progress`)
      .set("Cookie", reader)
      .send({ progressPercent: 101 });
    expect(outOfRange.status).toBe(400);
    const both = await request(app)
      .put(`/api/shelves/${isbn13}/progress`)
      .set("Cookie", reader)
      .send({ progressPages: 10, progressPercent: 10 });
    expect(both.status).toBe(400);
    const neither = await request(app)
      .put(`/api/shelves/${isbn13}/progress`)
      .set("Cookie", reader)
      .send({});
    expect(neither.status).toBe(400);
  });
});

describe("shelf notes", () => {
  it("keeps private notes on a shelf entry", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const isbn13 = await freshIsbn();
    await request(app)
      .put(`/api/shelves/${isbn13}`)
      .set("Cookie", reader)
      .send({ status: "want-to-read" });
    const saved = await request(app)
      .put(`/api/shelves/${isbn13}/notes`)
      .set("Cookie", reader)
      .send({ notes: "Loved the opening chapters." });
    expect(saved.status).toBe(200);
    expect(saved.body.shelf.notes).toBe("Loved the opening chapters.");

    // Notes without a shelf entry are refused.
    const orphanIsbn = await freshIsbn();
    const noEntry = await request(app)
      .put(`/api/shelves/${orphanIsbn}/notes`)
      .set("Cookie", reader)
      .send({ notes: "orphan note" });
    expect(noEntry.status).toBe(409);
  });
});

describe("shelf removal and catalog deletion protection", () => {
  it("removes the caller's own shelf entry and erases it", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    await request(app)
      .put(`/api/shelves/${DUNE}`)
      .set("Cookie", reader)
      .send({ status: "reading" });
    const removed = await request(app).delete(`/api/shelves/${DUNE}`).set("Cookie", reader);
    expect(removed.status).toBe(200);
    const peek = await request(app).get(`/api/shelves/${DUNE}`).set("Cookie", reader);
    expect(peek.body.shelf).toBeNull();
  });

  it("refuses a librarian deleting a shelved book, then allows it once unshelved", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const librarian = await cookieFor("librarian@mylibrary.local");
    const isbn13 = await freshIsbn();

    await request(app)
      .put(`/api/shelves/${isbn13}`)
      .set("Cookie", reader)
      .send({ status: "want-to-read" });

    const refused = await request(app).delete(`/api/books/${isbn13}`).set("Cookie", librarian);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain("shelf");
    const stillThere = await dbModule.prisma.book.findUnique({ where: { isbn13 } });
    expect(stillThere).not.toBeNull();

    await request(app).delete(`/api/shelves/${isbn13}`).set("Cookie", reader);
    const allowed = await request(app).delete(`/api/books/${isbn13}`).set("Cookie", librarian);
    expect(allowed.status).toBe(200);
    const gone = await dbModule.prisma.book.findUnique({ where: { isbn13 } });
    expect(gone).toBeNull();
  });
});
