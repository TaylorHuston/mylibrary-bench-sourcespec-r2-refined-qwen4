import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { prisma } from "./db.js";

describe("GET /health", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("returns 200 when app and SQLite database are ready", async () => {
    const app = createApp();
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", db: "ok" });
  });
});
