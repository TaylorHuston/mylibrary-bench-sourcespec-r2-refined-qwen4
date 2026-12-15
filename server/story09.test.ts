// Story 09 — yearly reading stats & revisiting DNF books. Covers the private
// /api/stats endpoint (finished figures, separate DNF summary, year
// attribution, hidden-rating inclusion) and the resume path that keeps a
// did-not-finish record when a reader starts reading again.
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
const dbFile = path.join(rootDir, ".data", "story09-test.sqlite");
const dbUrl = "file:../.data/story09-test.sqlite";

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

async function createBook(isbn13: string, title: string, pageCount: number | null = 300): Promise<void> {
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

let scratchSeq = 0;
function isbnCheckDigit(digits12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(digits12[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (sum % 10)) % 10;
}
/** Fresh catalog book per test so session state never leaks between cases. */
async function freshBook(pageCount: number | null = 300): Promise<string> {
  scratchSeq += 1;
  const digits12 = `9780000006${String(scratchSeq).padStart(2, "0")}`;
  const isbn13 = `${digits12}${isbnCheckDigit(digits12)}`;
  await createBook(isbn13, `Stats Scratch ${scratchSeq}`, pageCount);
  return isbn13;
}

let freshReaderSeq = 0;
/** A brand-new reader so yearly figures start from zero and never leak. */
async function freshReader(): Promise<{ email: string; userId: number; cookie: string }> {
  freshReaderSeq += 1;
  const email = `statsreader${freshReaderSeq}@mylibrary.local`;
  const user = await dbModule.prisma.user.create({
    data: {
      email,
      name: `Stats Reader ${freshReaderSeq}`,
      role: "reader",
      passwordHash: passwordsModule.hashPassword("password123"),
    },
  });
  return { email, userId: user.id, cookie: await cookieFor(email) };
}

type SessionsBody = {
  sessions?: Array<{
    id: number;
    status: string;
    finishedAt: string | null;
    stoppedAt: number | null;
    stoppedReason: string | null;
  }>;
};

async function sessionsOf(cookie: string, isbn13: string): Promise<SessionsBody["sessions"]> {
  const res = await request(appModule.createApp())
    .get(`/api/shelves/${isbn13}/sessions`)
    .set("Cookie", cookie);
  expect(res.status).toBe(200);
  return (res.body as SessionsBody).sessions;
}

async function shelfPut(
  cookie: string,
  isbn13: string,
  body: Record<string, unknown>,
): Promise<number> {
  const res = await request(appModule.createApp())
    .put(`/api/shelves/${isbn13}`)
    .set("Cookie", cookie)
    .send(body);
  return res.status;
}

async function statsOf(
  cookie: string,
  year?: number,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const query = year === undefined ? "" : `?year=${year}`;
  const res = await request(appModule.createApp())
    .get(`/api/stats${query}`)
    .set("Cookie", cookie);
  return { status: res.status, body: res.body as Record<string, unknown> };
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
    ["librarian@mylibrary.local", "Casey Librarian", "librarian"],
  ] as const) {
    await prisma.user.create({
      data: { email, name, role, passwordHash: passwordsModule.hashPassword("password123") },
    });
  }
});

afterAll(async () => {
  await isbnMock.close();
  await dbModule.prisma.$disconnect();
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
});

describe("yearly stats endpoint", () => {
  it("refuses the stats request without a session", async () => {
    const res = await request(appModule.createApp()).get("/api/stats");
    expect(res.status).toBe(401);
  });

  it("refuses an unrecognized year", async () => {
    const reader = await freshReader();
    const { status } = await statsOf(reader.cookie, Number.NaN);
    expect(status).toBe(400);
  });

  it("defaults to this year and counts finished reads and pages", async () => {
    const reader = await freshReader();
    const year = new Date().getFullYear();
    const first = await freshBook(300);
    const second = await freshBook(200);
    for (const isbn of [first, second]) {
      expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);
    }

    const defaulted = await statsOf(reader.cookie);
    expect(defaulted.status).toBe(200);
    expect(defaulted.body.year).toBe(year);
    expect(defaulted.body.finishedReads).toBe(2);
    expect(defaulted.body.finishedPages).toBe(500);
    expect(defaulted.body.dnfReads).toBe(0);
    expect(defaulted.body.dnfPages).toBe(0);

    const explicit = await statsOf(reader.cookie, year);
    expect(explicit.body).toMatchObject(defaulted.body);
  });

  it("counts a re-read again and adds no pages for an unknown page count", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const known = await freshBook(300);
    const unknown = await freshBook(null);
    expect(await shelfPut(reader.cookie, known, { status: "finished" })).toBe(200);
    const reread = await request(app)
      .post(`/api/shelves/${known}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "finished" });
    expect(reread.status).toBe(201);
    expect(await shelfPut(reader.cookie, unknown, { status: "finished" })).toBe(200);

    const { status, body } = await statsOf(reader.cookie);
    expect(status).toBe(200);
    expect(body.finishedReads).toBe(3);
    expect(body.finishedPages).toBe(600);
  });

  it("averages the reader's own ratings across distinct rated books", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const ratedHigh = await freshBook(300);
    const ratedLow = await freshBook(300);
    const unrated = await freshBook(300);
    for (const isbn of [ratedHigh, ratedLow, unrated]) {
      expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);
    }
    for (const [isbn, rating] of [
      [ratedHigh, 5],
      [ratedLow, 4],
    ] as const) {
      const rated = await request(app)
        .put(`/api/reviews/${isbn}`)
        .set("Cookie", reader.cookie)
        .send({ rating });
      expect(rated.status).toBe(200);
    }

    const { body } = await statsOf(reader.cookie);
    expect(body.averageRating).toBe(4.5);

    // A reader whose finished books are all unrated sees no rated books.
    const bare = await freshReader();
    expect(await shelfPut(bare.cookie, await freshBook(300), { status: "finished" })).toBe(200);
    const bareStats = await statsOf(bare.cookie);
    expect(bareStats.body.averageRating).toBeNull();
  });

  it("counts a hidden rating in the owner's own stats", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const lib = await cookieFor("librarian@mylibrary.local");
    const isbn = await freshBook(300);
    expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);
    const rated = await request(app)
      .put(`/api/reviews/${isbn}`)
      .set("Cookie", reader.cookie)
      .send({ rating: 4, text: "Loved it." });
    expect(rated.status).toBe(200);

    const list = await request(app).get(`/api/reviews/${isbn}`).set("Cookie", reader.cookie);
    const reviewId = (list.body as { reviews: Array<{ id: number }> }).reviews[0].id;
    const hidden = await request(app)
      .post(`/api/moderation/reviews/${reviewId}/hide`)
      .set("Cookie", lib)
      .send({ reason: "Violates community guidelines" });
    expect(hidden.status).toBe(200);

    const { body } = await statsOf(reader.cookie);
    // The public summary no longer counts it, but the owner's own stats do.
    expect(body.finishedReads).toBe(1);
    expect(body.averageRating).toBe(4);
  });

  it("attributes did-not-finish reads to the year recorded and excludes undated ones", async () => {
    const reader = await freshReader();
    const prisma = dbModule.prisma;
    const today = await freshBook(250);
    const undated = await freshBook(250);
    const lastYearIsbn = await freshBook(250);
    expect(await shelfPut(reader.cookie, today, { status: "dnf", stoppedAt: 40, stoppedReason: "Never clicked." })).toBe(200);

    // Legacy rows: a did-not-finish session with no recorded date, and one
    // recorded in an earlier year.
    await prisma.readSession.create({
      data: { userId: reader.userId, isbn13: undated, status: "DNF", stoppedAt: 25, stoppedReason: "Old stop." },
    });
    await prisma.readSession.create({
      data: {
        userId: reader.userId,
        isbn13: lastYearIsbn,
        status: "DNF",
        stoppedAt: 60,
        stoppedReason: "Earlier year.",
        abandonedAt: new Date(new Date().getFullYear() - 1, 5, 15),
      },
    });

    const thisYear = new Date().getFullYear();
    const current = await statsOf(reader.cookie);
    expect(current.body.dnfReads).toBe(1);
    expect(current.body.dnfPages).toBe(40);

    const earlier = await statsOf(reader.cookie, thisYear - 1);
    expect(earlier.body.dnfReads).toBe(1);
    expect(earlier.body.dnfPages).toBe(60);

    // The undated session belongs to no year.
    expect(current.body.finishedReads).toBe(0);
    const undatedCount = await prisma.readSession.count({
      where: { userId: reader.userId, isbn13: undated, abandonedAt: null },
    });
    expect(undatedCount).toBe(1);
  });

  it("keeps a resumed read's finish in the finish year while preserving the DNF record", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const prisma = dbModule.prisma;
    const isbn = await freshBook(300);
    expect(await shelfPut(reader.cookie, isbn, { status: "want-to-read" })).toBe(200);
    // Abandoned in an earlier year, then resumed and finished this year.
    await prisma.readSession.create({
      data: {
        userId: reader.userId,
        isbn13: isbn,
        status: "DNF",
        stoppedAt: 40,
        stoppedReason: "Life happened.",
        abandonedAt: new Date(new Date().getFullYear() - 1, 5, 15),
      },
    });
    await prisma.shelfEntry.update({
      where: { userId_isbn13: { userId: reader.userId, isbn13: isbn } },
      data: { status: "DNF", stoppedAt: 40, stoppedReason: "Life happened." },
    });

    const resumed = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "reading" });
    expect(resumed.status).toBe(201);
    expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);

    const thisYear = new Date().getFullYear();
    const current = await statsOf(reader.cookie);
    expect(current.body.finishedReads).toBe(1);
    expect(current.body.finishedPages).toBe(300);
    expect(current.body.dnfReads).toBe(0);

    const earlier = await statsOf(reader.cookie, thisYear - 1);
    expect(earlier.body.dnfReads).toBe(1);
    expect(earlier.body.dnfPages).toBe(40);
    expect(earlier.body.finishedReads).toBe(0);
  });
});

describe("revisiting a did-not-finish book", () => {
  it("starting again from dnf appends a read and keeps the record", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const isbn = await freshBook(300);
    expect(
      await shelfPut(reader.cookie, isbn, { status: "dnf", stoppedAt: 40, stoppedReason: "Never clicked." }),
    ).toBe(200);

    const resumed = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "reading" });
    expect(resumed.status).toBe(201);
    expect((resumed.body as { shelf: { status: string } }).shelf.status).toBe("reading");

    const sessions = (await sessionsOf(reader.cookie, isbn))!;
    expect(sessions).toHaveLength(2);
    expect(sessions[0].status).toBe("reading");
    expect(sessions[1].status).toBe("dnf");
    expect(sessions[1].stoppedAt).toBe(40);
    expect(sessions[1].stoppedReason).toBe("Never clicked.");
  });

  it("the main form moving off dnf appends instead of erasing the record", async () => {
    const reader = await freshReader();
    const isbn = await freshBook(300);
    expect(
      await shelfPut(reader.cookie, isbn, { status: "dnf", stoppedAt: 12, stoppedReason: "Saving it for a better week." }),
    ).toBe(200);

    // Finishing straight from the did-not-finish status also appends.
    expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);
    const sessions = (await sessionsOf(reader.cookie, isbn))!;
    expect(sessions).toHaveLength(2);
    expect(sessions[0].status).toBe("finished");
    expect(sessions[0].finishedAt).not.toBeNull();
    expect(sessions[1].status).toBe("dnf");
    expect(sessions[1].stoppedAt).toBe(12);
  });

  it("leaves corrections that do not start from dnf editing in place", async () => {
    const reader = await freshReader();
    const isbn = await freshBook(300);
    expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);

    // A reading correction from a finished read is still an in-place edit.
    expect(await shelfPut(reader.cookie, isbn, { status: "reading" })).toBe(200);
    const sessions = (await sessionsOf(reader.cookie, isbn))!;
    expect(sessions).toHaveLength(1);
    expect(sessions[0].status).toBe("reading");
  });

  it("records the abandonment date when a did-not-finish outcome is saved", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const prisma = dbModule.prisma;
    const isbn = await freshBook(300);
    expect(
      await shelfPut(reader.cookie, isbn, { status: "dnf", stoppedAt: 40, stoppedReason: "Never clicked." }),
    ).toBe(200);

    const recorded = await prisma.readSession.findFirst({
      where: { userId: reader.userId, isbn13: isbn },
      orderBy: { id: "desc" },
    });
    expect(recorded?.status).toBe("DNF");
    expect(recorded?.abandonedAt).toBeInstanceOf(Date);

    // A did-not-finish re-read stamps the date too.
    const reread = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "dnf", stoppedAt: 20, stoppedReason: "Wanted to try once more" });
    expect(reread.status).toBe(201);
    const rereadRow = await prisma.readSession.findFirst({
      where: { userId: reader.userId, isbn13: isbn, stoppedAt: 20 },
    });
    expect(rereadRow?.abandonedAt).toBeInstanceOf(Date);

    // Resuming keeps the stamped record and starts a fresh unstamped read.
    const resumed = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "reading" });
    expect(resumed.status).toBe(201);
    const resumedRow = await prisma.readSession.findFirst({
      where: { userId: reader.userId, isbn13: isbn, status: "READING" },
    });
    expect(resumedRow?.abandonedAt).toBeNull();
    const keptRow = await prisma.readSession.findFirst({
      where: { userId: reader.userId, isbn13: isbn, stoppedAt: 20 },
    });
    expect(keptRow?.abandonedAt).toBeInstanceOf(Date);
  });
});

// --- UAT refinement 1: public rating eligibility for restarted attempts ----

async function ratingsOf(
  cookie: string,
  isbn13: string,
): Promise<{ average: number | null; count: number }> {
  const res = await request(appModule.createApp())
    .get(`/api/books/${isbn13}`)
    .set("Cookie", cookie);
  expect(res.status).toBe(200);
  return (res.body as { book: { ratings: { average: number | null; count: number } } }).book
    .ratings;
}

describe("public rating eligibility for restarted did-not-finish attempts", () => {
  it("keeps a restarted reader's rating excluded while the attempt is reading", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const isbn = await freshBook(300);

    // Rated before shelving: the rating counts.
    const rated = await request(app)
      .put(`/api/reviews/${isbn}`)
      .set("Cookie", reader.cookie)
      .send({ rating: 4, text: "Trying again." });
    expect(rated.status).toBe(200);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: 4, count: 1 });

    // Abandoning removes the rating from the public summary.
    expect(
      await shelfPut(reader.cookie, isbn, {
        status: "dnf",
        stoppedAt: 20,
        stoppedReason: "Saving it for a better week",
      }),
    ).toBe(200);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: null, count: 0 });

    // Starting again keeps the exclusion while the attempt is still reading.
    const resumed = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "reading" });
    expect(resumed.status).toBe(201);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: null, count: 0 });

    // Finishing the restarted attempt makes the rating eligible again.
    expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: 4, count: 1 });
  });

  it("keeps a first-time reading reader's rating counted", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const isbn = await freshBook(300);
    expect(await shelfPut(reader.cookie, isbn, { status: "reading" })).toBe(200);
    const rated = await request(app)
      .put(`/api/reviews/${isbn}`)
      .set("Cookie", reader.cookie)
      .send({ rating: 3 });
    expect(rated.status).toBe(200);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: 3, count: 1 });
  });

  it("keeps a retained finished read's rating eligible through a restarted attempt", async () => {
    const app = appModule.createApp();
    const reader = await freshReader();
    const isbn = await freshBook(300);
    expect(await shelfPut(reader.cookie, isbn, { status: "finished" })).toBe(200);
    const rated = await request(app)
      .put(`/api/reviews/${isbn}`)
      .set("Cookie", reader.cookie)
      .send({ rating: 4 });
    expect(rated.status).toBe(200);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: 4, count: 1 });

    // An abandoned re-read keeps the earlier completion eligible (Story 07)…
    const abandonedReread = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "dnf", stoppedAt: 20, stoppedReason: "Wanted to try once more" });
    expect(abandonedReread.status).toBe(201);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: 4, count: 1 });

    // …and so does restarting that abandoned re-read (Story 09).
    const restarted = await request(app)
      .post(`/api/shelves/${isbn}/re-reads`)
      .set("Cookie", reader.cookie)
      .send({ status: "reading" });
    expect(restarted.status).toBe(201);
    expect(await ratingsOf(reader.cookie, isbn)).toMatchObject({ average: 4, count: 1 });
  });
});
