import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startIsbnMock, type IsbnMock } from "../features/support/isbn-mock.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");
const dbFile = path.join(rootDir, ".data", "books-test.sqlite");
const dbUrl = "file:../.data/books-test.sqlite";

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
  await prisma.user.create({
    data: {
      email: "reader1@mylibrary.local",
      name: "Robin Reader",
      role: "reader",
      passwordHash: passwordsModule.hashPassword("password123"),
    },
  });
  await prisma.user.create({
    data: {
      email: "librarian@mylibrary.local",
      name: "Casey Librarian",
      role: "librarian",
      passwordHash: passwordsModule.hashPassword("password123"),
    },
  });
  await prisma.book.create({
    data: {
      isbn13: "9780140449136",
      title: "The Odyssey",
      authors: JSON.stringify(["Homer"]),
      pageCount: 541,
      publishYear: 1996,
      description: "Homer's epic.",
      coverUrl: null,
    },
  });
  await prisma.book.create({
    data: {
      isbn13: "9780441172719",
      title: "Dune",
      authors: JSON.stringify(["Frank Herbert"]),
      pageCount: 688,
      publishYear: 1965,
      description: null,
      coverUrl: null,
    },
  });
  await prisma.book.create({
    data: {
      isbn13: "9780061120084",
      title: "To Kill a Mockingbird",
      authors: JSON.stringify(["Harper Lee"]),
      pageCount: 336,
      publishYear: 1960,
      description: null,
      coverUrl: null,
    },
  });
});

afterAll(async () => {
  await isbnMock.close();
  await dbModule.prisma.$disconnect();
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
});

describe("GET /api/books", () => {
  it("is refused without a session", async () => {
    const res = await request(appModule.createApp()).get("/api/books");
    expect(res.status).toBe(401);
  });

  it("lists books paginated and sorted by title by default", async () => {
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(appModule.createApp())
      .get("/api/books")
      .set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.pageSize).toBe(8);
    expect(res.body.page).toBe(1);
    expect(res.body.totalPages).toBe(1);
    expect(res.body.books.map((book: { title: string }) => book.title)).toEqual([
      "Dune",
      "The Odyssey",
      "To Kill a Mockingbird",
    ]);
  });

  it("searches by title, author, and ISBN case-insensitively", async () => {
    const app = appModule.createApp();
    const cookie = await cookieFor("reader1@mylibrary.local");
    const byTitle = await request(app).get("/api/books?search=dune").set("Cookie", cookie);
    expect(byTitle.body.total).toBe(1);
    expect(byTitle.body.books[0].isbn13).toBe("9780441172719");
    const byAuthor = await request(app).get("/api/books?search=HERBERT").set("Cookie", cookie);
    expect(byAuthor.body.total).toBe(1);
    const byIsbn = await request(app).get("/api/books?search=9780140449136").set("Cookie", cookie);
    expect(byIsbn.body.total).toBe(1);
    expect(byIsbn.body.books[0].title).toBe("The Odyssey");
    const none = await request(app)
      .get("/api/books?search=zzz-no-such-book")
      .set("Cookie", cookie);
    expect(none.body.total).toBe(0);
    expect(none.body.books).toEqual([]);
  });

  it("sorts by publication year when asked", async () => {
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(appModule.createApp())
      .get("/api/books?sort=year&dir=asc")
      .set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.books.map((book: { publishYear: number }) => book.publishYear)).toEqual([
      1960, 1965, 1996,
    ]);
  });

  it("paginates with page and pageSize metadata", async () => {
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(appModule.createApp())
      .get("/api/books?page=2")
      .set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.page).toBe(2);
    expect(res.body.books).toEqual([]);
  });
});

describe("GET /api/books/:isbn13", () => {
  it("returns the book and 404s for unknown or malformed ISBNs", async () => {
    const app = appModule.createApp();
    const cookie = await cookieFor("reader1@mylibrary.local");
    const found = await request(app).get("/api/books/9780441172719").set("Cookie", cookie);
    expect(found.status).toBe(200);
    expect(found.body.book).toMatchObject({ isbn13: "9780441172719", title: "Dune" });
    expect(found.body.book.authors).toEqual(["Frank Herbert"]);

    const missing = await request(app).get("/api/books/9780000000002").set("Cookie", cookie);
    expect(missing.status).toBe(404);

    const malformed = await request(app).get("/api/books/12345").set("Cookie", cookie);
    expect(malformed.status).toBe(404);

    const anonymous = await request(app).get("/api/books/9780441172719");
    expect(anonymous.status).toBe(401);
  });
});

describe("POST /api/books", () => {
  it("rejects invalid ISBN checksums before any external lookup", async () => {
    const app = appModule.createApp();
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(app)
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn: "9780140449137" });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("not a valid ISBN");
    expect(await isbnMock.queryCount()).toBe(0);
  });

  it("answers local hits without querying the external service", async () => {
    await isbnMock.setMode("down");
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(appModule.createApp())
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn: "978-0-441-17271-9" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ created: false });
    expect(res.body.book.isbn13).toBe("9780441172719");
    expect(await isbnMock.queryCount()).toBe(0);
    await isbnMock.reset();
  });

  it("creates a new book from the external lookup service", async () => {
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(appModule.createApp())
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn: "9780306406157" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ created: true });
    expect(res.body.book).toMatchObject({
      isbn13: "9780306406157",
      title: "The Manual Book",
      authors: ["Alex Author"],
    });

    // Adding the same ISBN again is a local hit, not a duplicate.
    const again = await request(appModule.createApp())
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn: "978-0-306-40615-7" });
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ created: false });
    const stored = await dbModule.prisma.book.count({ where: { isbn13: "9780306406157" } });
    expect(stored).toBe(1);
  });

  it("falls back to manual entry when the service cannot find the book", async () => {
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(appModule.createApp())
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn: "9780590353403" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ book: null, created: false });
    expect(res.body.fallback.isbn13).toBe("9780590353403");
  });

  it("falls back to manual entry when the service is down", async () => {
    await isbnMock.setMode("down");
    const cookie = await cookieFor("reader1@mylibrary.local");
    const res = await request(appModule.createApp())
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn: "9780590353403" });
    expect(res.status).toBe(200);
    expect(res.body.fallback.isbn13).toBe("9780590353403");
    await isbnMock.reset();
  });

  it("creates a manually entered book and rejects duplicates", async () => {
    const app = appModule.createApp();
    const cookie = await cookieFor("reader1@mylibrary.local");
    const created = await request(app)
      .post("/api/books")
      .set("Cookie", cookie)
      .send({
        isbn13: "9780441569564",
        title: "The Unlisted Book",
        authors: "Robin Reader",
        publishYear: 2011,
      });
    expect(created.status).toBe(201);
    expect(created.body.book).toMatchObject({
      isbn13: "9780441569564",
      title: "The Unlisted Book",
      authors: ["Robin Reader"],
      publishYear: 2011,
    });

    const duplicate = await request(app)
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn13: "9780441569564", title: "Another Title" });
    expect(duplicate.status).toBe(409);

    const noTitle = await request(app)
      .post("/api/books")
      .set("Cookie", cookie)
      .send({ isbn13: "9780441478125", title: "" });
    expect(noTitle.status).toBe(400);
  });
});

describe("librarian curation", () => {
  it("refuses reader edit and delete attempts with 403", async () => {
    const app = appModule.createApp();
    const reader = await cookieFor("reader1@mylibrary.local");
    const edit = await request(app)
      .put("/api/books/9780441172719")
      .set("Cookie", reader)
      .send({ title: "Tampered" });
    expect(edit.status).toBe(403);
    const del = await request(app).delete("/api/books/9780441172719").set("Cookie", reader);
    expect(del.status).toBe(403);
    const stillThere = await dbModule.prisma.book.findUnique({
      where: { isbn13: "9780441172719" },
    });
    expect(stillThere?.title).toBe("Dune");
  });

  it("lets a librarian edit metadata and delete a book", async () => {
    const app = appModule.createApp();
    const librarian = await cookieFor("librarian@mylibrary.local");

    const edited = await request(app)
      .put("/api/books/9780441172719")
      .set("Cookie", librarian)
      .send({ title: "Dune (Revised)", authors: "Frank Herbert", publishYear: 1965 });
    expect(edited.status).toBe(200);
    expect(edited.body.book.title).toBe("Dune (Revised)");

    // Restore, then exercise deletion on the scratch book.
    const restored = await request(app)
      .put("/api/books/9780441172719")
      .set("Cookie", librarian)
      .send({ title: "Dune", authors: "Frank Herbert", publishYear: 1965 });
    expect(restored.status).toBe(200);

    const deleted = await request(app)
      .delete("/api/books/9780061120084")
      .set("Cookie", librarian);
    expect(deleted.status).toBe(200);
    const gone = await request(app)
      .get("/api/books/9780061120084")
      .set("Cookie", librarian);
    expect(gone.status).toBe(404);
  });

  it("refuses unauthenticated curation with 401", async () => {
    const app = appModule.createApp();
    const edit = await request(app)
      .put("/api/books/9780441172719")
      .send({ title: "Tampered" });
    expect(edit.status).toBe(401);
    const del = await request(app).delete("/api/books/9780441172719");
    expect(del.status).toBe(401);
  });
});