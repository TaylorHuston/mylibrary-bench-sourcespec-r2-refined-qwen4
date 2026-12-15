import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Express } from "express";
import { authRouter, currentUser, requireAuth } from "./auth.js";
import { booksRouter } from "./books.js";
import { shelvesRouter } from "./shelves.js";
import { tagsRouter } from "./tags.js";
import { reviewsRouter } from "./reviews.js";
import { moderationRouter } from "./moderation.js";
import { goalRouter, libraryRouter } from "./library.js";
import { statsRouter } from "./stats.js";
import { prisma } from "./db.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(currentDir, "..", "client");

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.status(200).json({ status: "ok", db: "ok" });
    } catch {
      res.status(503).json({ status: "error", db: "unavailable" });
    }
  });

  app.use("/api/auth", authRouter);
  app.use("/api/books", booksRouter);
  app.use("/api/shelves", shelvesRouter);
  app.use("/api/shelves", tagsRouter);
  app.use("/api/reviews", reviewsRouter);
  app.use("/api/moderation", moderationRouter);
  app.use("/api/library", libraryRouter);
  app.use("/api/goal", goalRouter);
  app.use("/api/stats", statsRouter);

  app.get("/api/me", requireAuth, (req, res) => {
    res.json({ user: currentUser(req) });
  });

  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(clientDistDir, "index.html"));
    });
  }

  return app;
}
