import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { fileURLToPath } from "node:url";
import {
  After,
  AfterAll,
  Before,
  BeforeAll,
  setDefaultTimeout,
  setWorldConstructor,
  World,
} from "@cucumber/cucumber";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { startIsbnMock, type IsbnMock } from "./isbn-mock.ts";

setDefaultTimeout(20_000);

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbUrl = "file:../.data/bdd.sqlite";

type ObservedRequest = { method: string; path: string };

let server: ChildProcess | undefined;
let browser: Browser | undefined;
let isbnMock: IsbnMock | undefined;
let baseUrl = "";


async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  if (typeof address !== "object" || !address) {
    throw new Error("Could not allocate a test port");
  }
  const { port } = address;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

async function waitForReady(url: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) {
        return;
      }
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`App did not become ready at ${url}`);
}

function recordRuntimeEdges(
  feature: string,
  scenario: string,
  requests: ObservedRequest[],
): void {
  const edgesFile = path.join(rootDir, ".sourcespec", "cache", "runtime-edges.json");
  fs.mkdirSync(path.dirname(edgesFile), { recursive: true });
  type EdgeDoc = {
    version: number;
    scenarios: Array<{ feature: string; scenario: string; requests: ObservedRequest[] }>;
  };
  let doc: EdgeDoc = { version: 1, scenarios: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(edgesFile, "utf8")) as EdgeDoc;
    if (parsed.version === 1 && Array.isArray(parsed.scenarios)) {
      doc = parsed;
    }
  } catch {
    // start fresh
  }
  doc.scenarios = doc.scenarios.filter(
    (entry) => !(entry.feature === feature && entry.scenario === scenario),
  );
  doc.scenarios.push({ feature, scenario, requests });
  fs.writeFileSync(edgesFile, `${JSON.stringify(doc, null, 2)}\n`);
}

export class MyLibraryWorld extends World {
  page!: Page;
  context!: BrowserContext;
  feature = "";
  scenario = "";
  observedRequests: ObservedRequest[] = [];
  healthResponse?: Response;
  apiResponse?: Response;
  isbnMock!: IsbnMock;
  catalogUrl = "";
  libraryUrl = "";
  statsUrl = "";
  signedInEmail = "";
  goalCount?: number;
  apiStatus?: number;
  myTagId?: number;

  get appUrl(): string {
    return baseUrl;
  }
}


setWorldConstructor(MyLibraryWorld);

BeforeAll(async function () {
  // Disposable database reset through the repo's own reset script.
  execFileSync("node", ["scripts/db-reset.mjs"], {
    cwd: rootDir,
    env: { ...process.env, DATABASE_URL: dbUrl },
    stdio: "pipe",
  });
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  isbnMock = await startIsbnMock();
  server = spawn(process.execPath, ["dist/server/index.js"], {
    cwd: rootDir,
    env: {
      ...process.env,
      DATABASE_URL: dbUrl,
      PORT: String(port),
      HOST: "127.0.0.1",
      ISBN_API_BASE_URL: isbnMock.url,
    },
    stdio: "inherit",
  });
  await waitForReady(baseUrl);
  browser = await chromium.launch();
});

Before(async function ({ gherkinDocument, pickle }) {
  this.feature = gherkinDocument.uri;
  this.scenario = pickle.name;
  this.observedRequests = [];
  this.catalogUrl = "";
  this.libraryUrl = "";
  this.goalCount = undefined;
  this.apiStatus = undefined;
  this.myTagId = undefined;
  this.isbnMock = isbnMock!;
  await this.isbnMock.reset();
  this.context = await browser!.newContext();
  this.page = await this.context.newPage();
  this.page.on("request", (request) => {
    try {
      const url = new URL(request.url());
      if (url.origin === baseUrl) {
        this.observedRequests.push({ method: request.method(), path: url.pathname });
      }
    } catch {
      // ignore unparsed request URLs
    }
  });
});

After(function () {
  if (this.feature && this.scenario) {
    recordRuntimeEdges(this.feature, this.scenario, this.observedRequests);
  }
});

After(async function () {
  try {
    await this.context?.close();
  } catch {
    // context may already be closed
  }
});

AfterAll(async function () {
  await browser?.close();
  server?.kill("SIGTERM");
  await isbnMock?.close();
});
