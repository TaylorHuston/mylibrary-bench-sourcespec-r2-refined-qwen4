import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");
const dbFile = path.join(rootDir, ".data", "auth-test.sqlite");
const dbUrl = "file:../.data/auth-test.sqlite";

type AppModule = typeof import("./app.js");
type DbModule = typeof import("./db.js");
type PasswordsModule = typeof import("./passwords.js");
type AuthModule = typeof import("./auth.js");

let appModule: AppModule;
let dbModule: DbModule;
let passwordsModule: PasswordsModule;
let authModule: AuthModule;

function extractSessionCookie(res: request.Response): string {
  const raw = res.headers["set-cookie"];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const session = cookies.find((cookie) => cookie.startsWith("mylibrary_session="));
  expect(session, "expected a session cookie").toBeDefined();
  return session!.split(";")[0];
}

beforeAll(async () => {
  fs.mkdirSync(path.join(rootDir, ".data"), { recursive: true });
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
  process.env.DATABASE_URL = dbUrl;
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  execFileSync(npx, ["prisma", "db", "push", "--skip-generate"], {
    cwd: rootDir,
    env: { ...process.env },
    stdio: "pipe",
  });
  appModule = await import("./app.js");
  dbModule = await import("./db.js");
  passwordsModule = await import("./passwords.js");
  authModule = await import("./auth.js");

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
});

afterAll(async () => {
  await dbModule.prisma.$disconnect();
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
});

describe("POST /api/auth/login", () => {
  it("signs in a seeded reader and issues a session cookie", async () => {
    const res = await request(appModule.createApp())
      .post("/api/auth/login")
      .send({ email: "reader1@mylibrary.local", password: "password123" });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      email: "reader1@mylibrary.local",
      name: "Robin Reader",
      role: "reader",
    });
    expect(extractSessionCookie(res)).toMatch(/^mylibrary_session=[0-9a-f]+$/);
  });

  it("rejects a wrong password with a non-revealing 401", async () => {
    const res = await request(appModule.createApp())
      .post("/api/auth/login")
      .send({ email: "reader1@mylibrary.local", password: "wrong-password" });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid email or password." });
    const raw = res.headers["set-cookie"];
    expect(raw ?? []).not.toContainEqual(expect.stringContaining("mylibrary_session="));
  });

  it("rejects an unknown account with the same 401 message", async () => {
    const res = await request(appModule.createApp())
      .post("/api/auth/login")
      .send({ email: "ghost@mylibrary.local", password: "password123" });
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: "Invalid email or password." });
  });

  it("rejects blank email or password with 400", async () => {
    const app = appModule.createApp();
    const missingEmail = await request(app)
      .post("/api/auth/login")
      .send({ email: "", password: "password123" });
    const missingPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: "reader1@mylibrary.local", password: "  " });
    expect(missingEmail.status).toBe(400);
    expect(missingPassword.status).toBe(400);
    expect(missingEmail.body).toEqual({ error: "Email and password are required." });
  });
});

describe("session lifecycle", () => {
  it("authenticates /api/me with the session cookie and refuses without it", async () => {
    const app = appModule.createApp();
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "reader1@mylibrary.local", password: "password123" });
    const cookie = extractSessionCookie(login);

    const me = await request(app).get("/api/me").set("Cookie", cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("reader1@mylibrary.local");

    const anonymous = await request(app).get("/api/me");
    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toEqual({ error: "Sign-in required." });
  });

  it("logout ends the session", async () => {
    const app = appModule.createApp();
    const before = await dbModule.prisma.session.count();
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "librarian@mylibrary.local", password: "password123" });
    const cookie = extractSessionCookie(login);

    const logout = await request(app).post("/api/auth/logout").set("Cookie", cookie);
    expect(logout.status).toBe(200);

    const me = await request(app).get("/api/me").set("Cookie", cookie);
    expect(me.status).toBe(401);
    const sessions = await dbModule.prisma.session.count();
    expect(sessions).toBe(before);
  });
});

describe("role guard", () => {
  function roleGuardApp(): express.Express {
    const app = express();
    app.get(
      "/api/librarian-only",
      authModule.requireAuth,
      authModule.requireRole("librarian"),
      (_req, res) => {
        res.json({ ok: true });
      },
    );
    return app;
  }

  it("lets a librarian through", async () => {
    const app = appModule.createApp();
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "librarian@mylibrary.local", password: "password123" });
    const cookie = extractSessionCookie(login);
    const res = await request(roleGuardApp()).get("/api/librarian-only").set("Cookie", cookie);
    expect(res.status).toBe(200);
  });

  it("refuses a reader with 403", async () => {
    const app = appModule.createApp();
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "reader1@mylibrary.local", password: "password123" });
    const cookie = extractSessionCookie(login);
    const res = await request(roleGuardApp()).get("/api/librarian-only").set("Cookie", cookie);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "You are not authorized to view this." });
  });

  it("refuses an anonymous caller with 401", async () => {
    const res = await request(roleGuardApp()).get("/api/librarian-only");
    expect(res.status).toBe(401);
  });
});
