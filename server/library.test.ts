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
const dbFile = path.join(rootDir, ".data", "library-test.sqlite");
const dbUrl = "file:../.data/library-test.sqlite";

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

async function createBook(isbn13: string, title: string, authors: string[]): Promise<void> {
  await dbModule.prisma.book.create({
    data: {
      isbn13,
      title,
      authors: JSON.stringify(authors),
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
  ] as const) {
    await prisma.user.create({
      data: { email, name, role, passwordHash: passwordsModule.hashPassword("password123") },
    });
  }
  await createBook("9780441172719", "Dune", ["Frank Herbert"]);
  await createBook("9780140449136", "The Odyssey", ["Homer"]);
  await createBook("9780000000002", "Alpha Book", ["A. Author"]);
  await createBook("9780000000101", "Zebra Book", ["Z. Author"]);
});

afterAll(async () => {
  await isbnMock.close();
  await dbModule.prisma.$disconnect();
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
});

const DUNE = "9780441172719";
const ODYSSEY = "9780140449136";
const ALPHA = "9780000000002";
const ZEBRA = "9780000000101";

const R1 = "reader1@mylibrary.local";
const R2 = "reader2@mylibrary.local";

type LibraryBody = {
  entries: Array<{
    isbn13: string;
    title: string;
    authors: string[];
    status: string;
    progressPages: number | null;
    progressPercent: number | null;
    stoppedAt: number | null;
    stoppedReason: string | null;
    rating: number | null;
    updatedAt: string;
  }>;
  status: string;
  search: string;
  sort: string;
  total: number;
};

type GoalBody = { year: number; target: number; finished: number; goal: { target: number } | null };

async function shelf(
  email: string,
  isbn13: string,
  data: {
    status?: "WANT_TO_READ" | "READING" | "FINISHED" | "DNF";
    progressPages?: number;
    progressPercent?: number;
    stoppedAt?: number;
    stoppedReason?: string;
    finishedAt?: Date;
  } = {},
): Promise<void> {
  const user = await dbModule.prisma.user.findUniqueOrThrow({ where: { email } });
  await dbModule.prisma.shelfEntry.upsert({
    where: { userId_isbn13: { userId: user.id, isbn13 } },
    create: { userId: user.id, isbn13, ...data },
    update: data,
  });
}

/** Seed one read session directly (the goal counts sessions, Story 07). */
async function readSession(
  email: string,
  isbn13: string,
  data: {
    status: "WANT_TO_READ" | "READING" | "FINISHED" | "DNF";
    finishedAt?: Date;
    stoppedAt?: number;
    stoppedReason?: string;
  },
): Promise<void> {
  const user = await dbModule.prisma.user.findUniqueOrThrow({ where: { email } });
  await dbModule.prisma.readSession.create({
    data: { userId: user.id, isbn13, ...data },
  });
}

async function rate(email: string, isbn13: string, rating: number): Promise<void> {
  const user = await dbModule.prisma.user.findUniqueOrThrow({ where: { email } });
  await dbModule.prisma.review.upsert({
    where: { userId_isbn13: { userId: user.id, isbn13 } },
    create: { userId: user.id, isbn13, rating },
    update: { rating },
  });
}

describe("library authentication", () => {
  it("refuses library and goal routes without a session", async () => {
    const app = appModule.createApp();
    expect((await request(app).get("/api/library")).status).toBe(401);
    expect((await request(app).get("/api/goal")).status).toBe(401);
    expect((await request(app).put("/api/goal").send({ target: 5 })).status).toBe(401);
  });
});

describe("personal library list", () => {
  it("shows only the caller's own entries with status, details, and personal rating", async () => {
    const c1 = await cookieFor(R1);
    await shelf(R1, DUNE, { status: "READING", progressPages: 150, progressPercent: 22 });
    await shelf(R1, ODYSSEY, { status: "DNF", stoppedAt: 40, stoppedReason: "Never clicked." });
    await rate(R1, DUNE, 3.5);
    await shelf(R2, ALPHA, { status: "FINISHED" });

    const res = await request(appModule.createApp())
      .get("/api/library")
      .set("Cookie", c1);
    expect(res.status).toBe(200);
    const body = res.body as LibraryBody;
    expect(body.entries.map((entry) => entry.isbn13)).toEqual([DUNE, ODYSSEY]);
    const dune = body.entries[0];
    expect(dune.status).toBe("reading");
    expect(dune.progressPages).toBe(150);
    expect(dune.progressPercent).toBe(22);
    expect(dune.rating).toBe(3.5);
    const odyssey = body.entries[1];
    expect(odyssey.status).toBe("dnf");
    expect(odyssey.stoppedAt).toBe(40);
    expect(odyssey.stoppedReason).toBe("Never clicked.");
    expect(odyssey.rating).toBeNull();
  });

  it("filters by status and searches by title or author", async () => {
    const c1 = await cookieFor(R1);
    await shelf(R1, ALPHA, { status: "WANT_TO_READ" });
    await shelf(R1, ZEBRA, { status: "WANT_TO_READ" });

    const filtered = await request(appModule.createApp())
      .get("/api/library?status=finished")
      .set("Cookie", c1);
    expect((filtered.body as LibraryBody).entries).toHaveLength(0);

    const byTitle = await request(appModule.createApp())
      .get("/api/library?search=zebra")
      .set("Cookie", c1);
    const titleBody = byTitle.body as LibraryBody;
    expect(titleBody.entries.map((entry) => entry.isbn13)).toEqual([ZEBRA]);
    expect(titleBody.search).toBe("zebra");

    const byAuthor = await request(appModule.createApp())
      .get("/api/library?search=A.%20Author")
      .set("Cookie", c1);
    expect((byAuthor.body as LibraryBody).entries.map((entry) => entry.isbn13)).toEqual([ALPHA]);

    const badStatus = await request(appModule.createApp())
      .get("/api/library?status=banana")
      .set("Cookie", c1);
    expect(badStatus.status).toBe(400);
  });

  it("sorts by title by default, by recently updated, and by rating with unrated last", async () => {
    const c1 = await cookieFor(R1);
    // Entry order of creation is reversed from the expected title order.
    await shelf(R1, ZEBRA, { status: "WANT_TO_READ" });
    await shelf(R1, ALPHA, { status: "WANT_TO_READ" });
    await rate(R1, ZEBRA, 5);
    await rate(R1, ALPHA, 3);
    const app = appModule.createApp();

    const byTitle = await request(app).get("/api/library?sort=title").set("Cookie", c1);
    expect((byTitle.body as LibraryBody).entries.map((entry) => entry.title)).toEqual([
      "Alpha Book",
      "Dune",
      "The Odyssey",
      "Zebra Book",
    ]);

    // Touch Alpha so it becomes the most recently updated.
    await shelf(R1, ALPHA, { status: "READING", progressPages: 10, progressPercent: 3 });
    const byUpdated = await request(app).get("/api/library?sort=updated").set("Cookie", c1);
    expect((byUpdated.body as LibraryBody).entries.map((entry) => entry.title)).toEqual([
      "Alpha Book",
      "Zebra Book",
      "The Odyssey",
      "Dune",
    ]);

    const byRating = await request(app).get("/api/library?sort=rating").set("Cookie", c1);
    expect((byRating.body as LibraryBody).entries.map((entry) => entry.title)).toEqual([
      "Zebra Book",
      "Dune",
      "Alpha Book",
      "The Odyssey",
    ]);

    // An unrated entry sorts after rated ones.
    await shelf(R2, DUNE, { status: "WANT_TO_READ" });
    const c2 = await cookieFor(R2);
    await shelf(R2, ODYSSEY, { status: "WANT_TO_READ" });
    await rate(R2, DUNE, 4);
    const unrated = await request(app).get("/api/library?sort=rating").set("Cookie", c2);
    expect((unrated.body as LibraryBody).entries.map((entry) => entry.title)).toEqual([
      "Dune",
      "Alpha Book",
      "The Odyssey",
    ]);
  });
});

describe("annual reading goal", () => {
  it("defaults to the current year and keeps goals per year", async () => {
    const c1 = await cookieFor(R1);
    const app = appModule.createApp();

    const initial = await request(app).get("/api/goal").set("Cookie", c1);
    expect(initial.status).toBe(200);
    const initialBody = initial.body as GoalBody;
    expect(initialBody.year).toBe(new Date().getFullYear());
    expect(initialBody.goal).toBeNull();

    const year = new Date().getFullYear();
    const set = await request(app)
      .put("/api/goal")
      .set("Cookie", c1)
      .send({ year, target: 12 });
    expect(set.status).toBe(200);
    expect((set.body as GoalBody).goal).toEqual({ target: 12 });

    const other = await request(app)
      .put("/api/goal")
      .set("Cookie", c1)
      .send({ year: year - 1, target: 3 });
    expect((other.body as GoalBody).goal).toEqual({ target: 3 });

    const back = await request(app)
      .get(`/api/goal?year=${year}`)
      .set("Cookie", c1);
    expect((back.body as GoalBody).goal).toEqual({ target: 12 });
  });

  it("refuses invalid targets and preserves the previous goal", async () => {
    const c1 = await cookieFor(R1);
    const app = appModule.createApp();
    const year = new Date().getFullYear();
    await request(app).put("/api/goal").set("Cookie", c1).send({ year, target: 5 });

    for (const target of [0, -2, 2.5, "many"]) {
      const res = await request(app)
        .put("/api/goal")
        .set("Cookie", c1)
        .send({ year, target });
      expect(res.status, `target ${target}`).toBe(400);
      const kept = await request(app).get(`/api/goal?year=${year}`).set("Cookie", c1);
      expect((kept.body as GoalBody).goal).toEqual({ target: 5 });
    }
  });

  it("counts completed read sessions inside the year and drops them on dnf or removal", async () => {
    const c1 = await cookieFor(R1);
    const app = appModule.createApp();
    const year = new Date().getFullYear();
    await request(app).put("/api/goal").set("Cookie", c1).send({ year, target: 20 });

    // A read finished in a different year never counts for this year.
    await readSession(R1, ALPHA, { status: "FINISHED", finishedAt: new Date(year - 1, 5, 1) });
    await shelf(R1, ZEBRA, { status: "READING" });
    let goal = (await request(app).get(`/api/goal?year=${year}`).set("Cookie", c1)).body as GoalBody;
    expect(goal.finished).toBe(0);

    await readSession(R1, ODYSSEY, { status: "FINISHED", finishedAt: new Date(year, 2, 15) });
    goal = (await request(app).get(`/api/goal?year=${year}`).set("Cookie", c1)).body as GoalBody;
    expect(goal.finished).toBe(1);

    // A re-read of the same book finished in the same year counts again.
    await readSession(R1, ODYSSEY, { status: "FINISHED", finishedAt: new Date(year, 8, 1) });
    goal = (await request(app).get(`/api/goal?year=${year}`).set("Cookie", c1)).body as GoalBody;
    expect(goal.finished).toBe(2);

    // Abandoning the current read (dnf) drops that read from the count.
    const user = await dbModule.prisma.user.findUniqueOrThrow({ where: { email: R1 } });
    const latest = await dbModule.prisma.readSession.findFirstOrThrow({
      where: { userId: user.id, isbn13: ODYSSEY },
      orderBy: { id: "desc" },
    });
    await dbModule.prisma.readSession.update({
      where: { id: latest.id },
      data: { status: "DNF", stoppedAt: 100, stoppedReason: "Stopped.", finishedAt: null },
    });
    goal = (await request(app).get(`/api/goal?year=${year}`).set("Cookie", c1)).body as GoalBody;
    expect(goal.finished).toBe(1);

    // Removing the book from the shelf erases its reads and keeps the count correct.
    await shelf(R1, ODYSSEY, { status: "FINISHED" });
    const removed = await request(app).delete(`/api/shelves/${ODYSSEY}`).set("Cookie", c1);
    expect(removed.status).toBe(200);
    goal = (await request(app).get(`/api/goal?year=${year}`).set("Cookie", c1)).body as GoalBody;
    expect(goal.finished).toBe(0);
  });

  it("keeps each reader's goal private to them", async () => {
    const c1 = await cookieFor(R1);
    const c2 = await cookieFor(R2);
    const app = appModule.createApp();
    const year = new Date().getFullYear();
    await request(app).put("/api/goal").set("Cookie", c1).send({ year, target: 9 });

    const r2Goal = await request(app).get(`/api/goal?year=${year}`).set("Cookie", c2);
    expect((r2Goal.body as GoalBody).goal).toBeNull();

    // reader2 setting their own goal never touches reader1's.
    await request(app).put("/api/goal").set("Cookie", c2).send({ year, target: 2 });
    const r1Goal = await request(app).get(`/api/goal?year=${year}`).set("Cookie", c1);
    expect((r1Goal.body as GoalBody).goal).toEqual({ target: 9 });
  });
});