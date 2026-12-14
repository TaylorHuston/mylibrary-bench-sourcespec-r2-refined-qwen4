import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..", currentDir.endsWith(`${path.sep}dist${path.sep}server`) ? ".." : "");
const defaultDbUrl = `file:${path.join(rootDir, ".data", "app.sqlite")}`;

if (!process.env.DATABASE_URL) {
  fs.mkdirSync(path.join(rootDir, ".data"), { recursive: true });
  process.env.DATABASE_URL = defaultDbUrl;
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
