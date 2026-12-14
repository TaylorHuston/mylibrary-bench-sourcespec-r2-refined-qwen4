import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(rootDir, ".data");
const defaultDbUrl = "file:../.data/app.sqlite";

const env = {
  ...process.env,
  DATABASE_URL: process.env.DATABASE_URL ?? defaultDbUrl,
};

fs.mkdirSync(dataDir, { recursive: true });

if (env.DATABASE_URL.startsWith("file:")) {
  const relativeTarget = env.DATABASE_URL.slice("file:".length);
  const dbPath = path.resolve(path.join(rootDir, "prisma"), relativeTarget);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    fs.rmSync(`${dbPath}${suffix}`, { force: true });
  }
}

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
execFileSync(npx, ["prisma", "db", "push", "--skip-generate"], {
  cwd: rootDir,
  env,
  stdio: "inherit",
});
execFileSync(npx, ["tsx", "prisma/seed.ts"], {
  cwd: rootDir,
  env,
  stdio: "inherit",
});
