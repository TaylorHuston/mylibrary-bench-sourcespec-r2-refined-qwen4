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
const dbFile = path.join(rootDir, ".data", "story07-test.sqlite");
const dbUrl = "file:../.data/story07-test.sqlite";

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
/** Fresh catalog book per test so shelf/session state never leaks between cases. */
async function freshBook(title = "Scratch Book"): Promise<string> {
  scratchSeq += 1;
  const digits12 = `9780000007${String(scratchSeq).padStart(2, "0")}`;
  const isbn13 = `${digits12}${isbnCheckDigit(digits12)}`;
  await createBook(isbn13, `${title} ${scratchSeq}`);
  return isbn13;
}
/** A checksum-valid ISBN that is deliberately absent from the catalog. */
function unknownIsbn(): string {
  const digits12 = "978000000900";
  return `${digits12}${isbnCheckDigit(digits12)}`;
}

type ShelfBody = { shelf?: ShelfSnapshot | null };
type ShelfSnapshot = {
  isbn13: string;
  status: string;
  progressPages: number | null;
  progressPercent: number | null;
  finishedAt: string | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
};
type SessionsBody = {
  sessions?: Array<{
    id: number;
    status: string;
    finishedAt: string | null;
    stoppedAt: number | null;
    stoppedReason: string | null;
  }>;
};
type GoalBody = { year: number; target: number; finished: number };

/** Shelf the book as reading through the API and return the session cookie. */
async function shelf(email: string, isbn13: string, status = "reading"): Promise<string> {
  const cookie = await cookieFor(email);
  const res = await request(appModule.createApp())
    .put(`/api/shelves/${isbn13}`)
    .set("Cookie", cookie)
    .send(status === "dnf" ? { status, stoppedAt: 10, stoppedReason: "Stopped." } : { status });
  expect(res.status).toBe(200);
  return cookie;
}

async function sessionsOf(cookie: string, isbn13: string): Promise<SessionsBody["sessions"]> {
  const res = await request(appModule.createApp())
    .get(`/api/shelves/${isbn13}/sessions`)
    .set("Cookie", cookie);
  expect(res.status).toBe(200);
  return (res.body as SessionsBody).sessions;
}

async function sessionCount(isbn13: string): Promise<number> {
  return dbModule.prisma.readSession.count({ where: { isbn13 } });
}

async function goalOf(cookie: string, year: number): Promise<GoalBody> {
  const res = await request(appModule.createApp())
    .get(`/api/goal?year=${year}`)
    .set("Cookie", cookie);
  expect(res.status).toBe(200);
  return res.body as GoalBody;
}

let freshReaderSeq = 0;
/** A brand-new reader so annual-goal counts start from zero and never leak. */
async function freshReader(): Promise<{ email: string; cookie: string }> {
  freshReaderSeq += 1;
  const email = `goalreader${freshReaderSeq}@mylibrary.local`;
  await dbModule.prisma.user.create({
    data: {
      email,
      name: `Goal Reader ${freshReaderSeq}`,
      role: "reader",
      passwordHash: passwordsModule.hashPassword("password123"),
    },
  });
  return { email, cookie: await cookieFor(email) };
}

describe("read sessions on the main shelf form", () => {
  it("records the first read session and leaves want-to-read without one", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await cookieFor(R1);

    // Want-to-read is not a read: no session is recorded.
    const wanted = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "want-to-read" });
    expect(wanted.status).toBe(200);
    expect(await sessionCount(isbn)).toBe(0);

    const finished = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    expect(finished.status).toBe(200);
    expect(await sessionCount(isbn)).toBe(1);

    // Moving back to want-to-read leaves the recorded read untouched.
    const back = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "want-to-read" });
    expect(back.status).toBe(200);
    const sessions = await sessionsOf(cookie, isbn);
    expect(sessions).toHaveLength(1);
    expect(sessions![0].status).toBe("finished");
    expect(sessions![0].finishedAt).not.toBeNull();
  });

  it("edits the current read in place for corrections, and appends when starting again from did-not-finish", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn, "finished");

    // Correcting the finished read to dnf edits the current read.
    const dnf = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "dnf", stoppedAt: 42, stoppedReason: "It never clicked." });
    expect(dnf.status).toBe(200);
    expect(await sessionCount(isbn)).toBe(1);

    // Story 09 — starting again from did-not-finish no longer erases the
    // recorded stop: it appends a fresh read and keeps the did-not-finish
    // record in the history.
    const reading = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "reading" });
    expect(reading.status).toBe(200);
    const sessions = await sessionsOf(cookie, isbn);
    expect(sessions).toHaveLength(2);
    expect(sessions![0].status).toBe("reading");
    expect(sessions![0].finishedAt).toBeNull();
    expect(sessions![0].stoppedAt).toBeNull();
    expect(sessions![1].status).toBe("dnf");
    expect(sessions![1].stoppedAt).toBe(42);
  });
});

describe("re-reads", () => {
  it("refuses re-read and history routes without a session", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    expect((await request(app).get(`/api/shelves/${isbn}/sessions`)).status).toBe(401);
    expect((await request(app).post(`/api/shelves/${isbn}/re-reads`).send({ status: "reading" })).status).toBe(401);
    expect((await request(app).delete(`/api/shelves/${isbn}/sessions/1`)).status).toBe(401);
  });

  it("refuses a re-read of a book that is not on the shelf", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await cookieFor(R1);
    const res = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "reading" });
    expect(res.status).toBe(409);
  });

  it("refuses want-to-read as a re-read outcome", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn, "finished");
    const res = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "want-to-read" });
    expect(res.status).toBe(400);
  });

  it("refuses a dnf re-read without a stopping point or a reason", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn, "finished");
    const noStop = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "dnf", stoppedReason: "Life happened." });
    expect(noStop.status).toBe(400);
    const noReason = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "dnf", stoppedAt: 12 });
    expect(noReason.status).toBe(400);
    expect(await sessionCount(isbn)).toBe(1);
  });

  it("appends re-read sessions without touching earlier reads", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn, "finished");
    const first = (await sessionsOf(cookie, isbn))![0];

    // Start the re-read as reading: a fresh session, clean progress.
    const started = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "reading" });
    expect(started.status).toBe(201);
    expect((started.body as ShelfBody).shelf?.status).toBe("reading");
    let sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions).toHaveLength(2);
    expect(sessions[0].status).toBe("reading");
    expect(sessions[1]).toEqual(first);

    // Log progress on the fresh read, then finish the re-read.
    const logged = await request(app)
      .put(`/api/shelves/${isbn}/progress`)
      .set("Cookie", cookie)
      .send({ progressPages: 100 });
    expect(logged.status).toBe(200);
    const refinished = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    expect(refinished.status).toBe(201);
    const shelfAfter = (refinished.body as ShelfBody).shelf;
    expect(shelfAfter?.status).toBe("finished");
    expect(shelfAfter?.finishedAt).not.toBeNull();
    // Progress starts clean for the fresh read.
    expect(shelfAfter?.progressPages).toBeNull();
    sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions).toHaveLength(3);
    expect(sessions[0].status).toBe("finished");
    expect(sessions[1].status).toBe("reading");
    // The earliest finish survives untouched.
    expect(sessions[2]).toEqual(first);
  });
});

describe("read history privacy", () => {
  it("lists the reader's own history newest first and keeps it private", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const r1 = await shelf(R1, isbn, "finished");
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", r1)
      .send({ status: "reading" });

    // Newest first: the in-progress re-read leads, the finish follows.
    const r1Sessions = (await sessionsOf(r1, isbn))!;
    expect(r1Sessions.map((session) => session.status)).toEqual(["reading", "finished"]);

    // reader2 has never shelved the book: no history at all.
    const r2 = await cookieFor(R2);
    expect(await sessionsOf(r2, isbn)).toEqual([]);

    // reader2 shelves and finishes their own read: still only their own history.
    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", r2)
      .send({ status: "finished" });
    const r2Sessions = (await sessionsOf(r2, isbn))!;
    expect(r2Sessions).toHaveLength(1);
    expect(r2Sessions[0].status).toBe("finished");
    // reader1's history is untouched.
    expect((await sessionsOf(r1, isbn))!).toHaveLength(2);

    // Unknown books are not found.
    const missing = await request(app)
      .get(`/api/shelves/${unknownIsbn()}/sessions`)
      .set("Cookie", r1);
    expect(missing.status).toBe(404);
  });
});

describe("removing a read session", () => {
  it("refuses removal without a session, for another reader's read, or when malformed", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const r1 = await shelf(R1, isbn, "finished");
    const sessionId = (await sessionsOf(r1, isbn))![0].id;

    expect((await request(app).delete(`/api/shelves/${isbn}/sessions/${sessionId}`)).status).toBe(401);

    const r2 = await cookieFor(R2);
    const foreign = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/${sessionId}`)
      .set("Cookie", r2);
    expect(foreign.status).toBe(404);

    const r1Cookie = await cookieFor(R1);
    const malformed = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/not-a-number`)
      .set("Cookie", r1Cookie);
    expect(malformed.status).toBe(404);
    const zero = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/0`)
      .set("Cookie", r1Cookie);
    expect(zero.status).toBe(404);
    expect(await sessionCount(isbn)).toBe(1);
  });

  it("removing a non-current read leaves the shelf and other reads untouched", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn, "finished");
    const first = (await sessionsOf(cookie, isbn))![0];
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "finished" });

    // Remove the earlier (non-current) read.
    const removed = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/${first.id}`)
      .set("Cookie", cookie);
    expect(removed.status).toBe(200);
    expect((removed.body as ShelfBody).shelf?.status).toBe("finished");
    const sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions).toHaveLength(1);
    expect(sessions[0].status).toBe("finished");
  });

  it("removing the current read mirrors the newest remaining read", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn, "finished");
    const first = (await sessionsOf(cookie, isbn))![0];
    const started = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "reading" });
    expect(started.status).toBe(201);
    const currentId = ((await sessionsOf(cookie, isbn))!)[0].id;

    // Remove the current (re-read) session: the shelf mirrors the earlier finish.
    const removed = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/${currentId}`)
      .set("Cookie", cookie);
    expect(removed.status).toBe(200);
    const shelfAfter = (removed.body as ShelfBody).shelf;
    expect(shelfAfter?.status).toBe("finished");
    expect(shelfAfter?.finishedAt).toBe(first.finishedAt);
    const sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toEqual(first);
  });

  it("erases the whole history when the book is removed from the shelf", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const cookie = await shelf(R1, isbn, "finished");
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "reading" });
    expect(await sessionCount(isbn)).toBe(2);

    const removed = await request(app).delete(`/api/shelves/${isbn}`).set("Cookie", cookie);
    expect(removed.status).toBe(200);
    expect(await sessionCount(isbn)).toBe(0);

    // Re-shelving starts with no read history.
    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "want-to-read" });
    expect(await sessionsOf(cookie, isbn)).toEqual([]);
  });
});

describe("the annual goal counts completed reads", () => {
  it("counts a re-read finished in the same year again and each year separately", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const { email, cookie } = await freshReader();
    const year = new Date().getFullYear();
    await request(app).put("/api/goal").set("Cookie", cookie).send({ year, target: 10 });

    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    expect((await goalOf(cookie, year)).finished).toBe(1);

    // Finishing the re-read in the same year counts the book again.
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    expect((await goalOf(cookie, year)).finished).toBe(2);

    // A read finished in a different year counts toward that year only.
    const user = await dbModule.prisma.user.findUniqueOrThrow({ where: { email } });
    await dbModule.prisma.readSession.create({
      data: {
        userId: user.id,
        isbn13: isbn,
        status: "FINISHED",
        finishedAt: new Date(year - 1, 5, 15),
      },
    });
    expect((await goalOf(cookie, year - 1)).finished).toBe(1);
    expect((await goalOf(cookie, year)).finished).toBe(2);
  });

  it("recalculates the year immediately when a finished read is removed", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const { cookie } = await freshReader();
    const year = new Date().getFullYear();
    await request(app).put("/api/goal").set("Cookie", cookie).send({ year, target: 10 });

    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    const earlierId = (await sessionsOf(cookie, isbn))![0].id;
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    expect((await goalOf(cookie, year)).finished).toBe(2);

    // Removing the re-read session drops the count right away.
    const currentId = (await sessionsOf(cookie, isbn))![0].id;
    const removed = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/${currentId}`)
      .set("Cookie", cookie);
    expect(removed.status).toBe(200);
    expect((await goalOf(cookie, year)).finished).toBe(1);

    // Removing the earlier finish drops the count again.
    const removedEarlier = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/${earlierId}`)
      .set("Cookie", cookie);
    expect(removedEarlier.status).toBe(200);
    expect((await goalOf(cookie, year)).finished).toBe(0);
  });

  it("keeps earlier completions counted when a re-read is abandoned", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    const { cookie } = await freshReader();
    const year = new Date().getFullYear();
    await request(app).put("/api/goal").set("Cookie", cookie).send({ year, target: 10 });

    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "reading" });
    expect((await goalOf(cookie, year)).finished).toBe(1);

    // Abandoning the re-read through the main form edits the current read.
    const dnf = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "dnf", stoppedAt: 12, stoppedReason: "Saving it for a better week." });
    expect(dnf.status).toBe(200);

    // The earlier completion stays counted; the abandoned re-read does not.
    expect((await goalOf(cookie, year)).finished).toBe(1);
    const sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions.map((session) => session.status)).toEqual(["dnf", "finished"]);
  });
});

describe("librarian deletion guard with read sessions", () => {
  it("stays blocked while a read session references the book", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook();
    await shelf(R1, isbn, "finished");
    const lib = await cookieFor(LIB);

    // Shelved: blocked (existing Story 03 guard).
    expect((await request(app).delete(`/api/books/${isbn}`).set("Cookie", lib)).status).toBe(409);

    // Fixture: drop the shelf entry but keep the read session.
    const user = await dbModule.prisma.user.findUniqueOrThrow({ where: { email: R1 } });
    await dbModule.prisma.shelfEntry.delete({
      where: { userId_isbn13: { userId: user.id, isbn13: isbn } },
    });
    expect(await sessionCount(isbn)).toBe(1);
    // Read session alone still blocks deletion (Story 07 guard).
    expect((await request(app).delete(`/api/books/${isbn}`).set("Cookie", lib)).status).toBe(409);

    // Once the history is gone too, deletion succeeds.
    await dbModule.prisma.readSession.deleteMany({ where: { isbn13: isbn } });
    expect((await request(app).delete(`/api/books/${isbn}`).set("Cookie", lib)).status).toBe(200);
  });
});

describe("completion dates on finished reads", () => {
  it("records the chosen completion date on the shelf and the session", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Chosen Date");
    const { cookie } = await freshReader();
    const res = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished", finishedAt: "2023-11-10" });
    expect(res.status).toBe(200);
    const expected = new Date(2023, 10, 10).toISOString();
    expect((res.body as ShelfBody).shelf?.finishedAt).toBe(expected);
    const sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions).toHaveLength(1);
    expect(sessions[0].status).toBe("finished");
    expect(sessions[0].finishedAt).toBe(expected);
  });

  it("records today when the completion date is left blank", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Blank Date");
    const { cookie } = await freshReader();
    const res = await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    expect(res.status).toBe(200);
    const finishedAt = new Date((res.body as ShelfBody).shelf!.finishedAt!);
    expect(Math.abs(finishedAt.getTime() - Date.now())).toBeLessThan(60_000);
    const sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions[0].status).toBe("finished");
  });

  it("refuses a completion date that is not a real calendar day", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Invalid Date");
    const { cookie } = await freshReader();
    for (const bad of ["2023-02-30", "not-a-date", "2023-13-01"]) {
      const res = await request(app)
        .put(`/api/shelves/${isbn}`)
        .set("Cookie", cookie)
        .send({ status: "finished", finishedAt: bad });
      expect(res.status).toBe(400);
    }
    expect(await sessionCount(isbn)).toBe(0);
  });

  it("records the chosen completion date on a finished re-read", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Reread Date");
    const { cookie } = await freshReader();
    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished", finishedAt: "2021-05-01" });
    const res = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "finished", finishedAt: "2022-05-01" });
    expect(res.status).toBe(201);
    expect((res.body as ShelfBody).shelf?.finishedAt).toBe(new Date(2022, 4, 1).toISOString());
    const sessions = (await sessionsOf(cookie, isbn))!;
    expect(sessions).toHaveLength(2);
    expect(sessions[0].finishedAt).toBe(new Date(2022, 4, 1).toISOString());
    expect(sessions[1].finishedAt).toBe(new Date(2021, 4, 1).toISOString());
  });

  it("refuses an invalid completion date on a finished re-read", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Reread Invalid Date");
    const { cookie } = await freshReader();
    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    const res = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "finished", finishedAt: "2022-02-30" });
    expect(res.status).toBe(400);
    expect(await sessionCount(isbn)).toBe(1);
  });

  it("counts each completed read toward its completion date's year", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Goal By Date");
    const { cookie } = await freshReader();
    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished", finishedAt: "2022-05-01" });
    expect((await goalOf(cookie, 2022)).finished).toBe(1);
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "finished", finishedAt: "2023-11-10" });
    expect((await goalOf(cookie, 2023)).finished).toBe(1);
    expect((await goalOf(cookie, 2022)).finished).toBe(1);
  });
});

describe("DNF rating eligibility with a retained finished read", () => {
  it("keeps the rating eligible when a finished read is followed by a DNF re-read", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Eligible Dnf Reread");
    const { cookie } = await freshReader();
    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    await request(app)
      .put(`/api/reviews/${isbn}`)
      .set("Cookie", cookie)
      .send({ rating: 4 });
    const reread = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "dnf", stoppedAt: 20, stoppedReason: "Wanted to try once more" });
    expect(reread.status).toBe(201);
    // The retained finished read keeps the rating in the public summary.
    const detail = await request(app).get(`/api/books/${isbn}`).set("Cookie", cookie);
    expect(detail.body.book.ratings).toMatchObject({ average: 4, count: 1 });
  });

  it("excludes the rating once the finished read is removed", async () => {
    const app = appModule.createApp();
    const isbn = await freshBook("Excluded After Removal");
    const { cookie } = await freshReader();
    await request(app)
      .put(`/api/shelves/${isbn}`)
      .set("Cookie", cookie)
      .send({ status: "finished" });
    await request(app)
      .put(`/api/reviews/${isbn}`)
      .set("Cookie", cookie)
      .send({ rating: 4 });
    await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", cookie)
      .send({ status: "dnf", stoppedAt: 20, stoppedReason: "Wanted to try once more" });
    // Remove the earlier finished read: no retained finished read remains.
    const sessions = (await sessionsOf(cookie, isbn))!;
    const finished = sessions.find((s) => s.status === "finished")!;
    const removed = await request(app)
      .delete(`/api/shelves/${isbn}/sessions/${finished.id}`)
      .set("Cookie", cookie);
    expect(removed.status).toBe(200);
    const detail = await request(app).get(`/api/books/${isbn}`).set("Cookie", cookie);
    expect(detail.body.book.ratings).toMatchObject({ average: null, count: 0 });
  });
});
