import http from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Test double for the pinned external ISBN lookup service (PRD.md §2):
 * GET {base}/isbn/{isbn13}.json. Behaves per a switchable mode so BDD can
 * exercise lookup success, not-found, down, and slow paths deterministically.
 * A small control surface (not part of the app contract) drives the modes.
 */

export type IsbnMockMode = "ok" | "down" | "slow";

export type IsbnMock = {
  url: string;
  setMode(mode: IsbnMockMode): Promise<void>;
  reset(): Promise<void>;
  queryCount(): Promise<number>;
  close(): Promise<void>;
};

// Books the fake service knows about; none of these are in the seeded catalog,
// so a successful lookup creates a genuinely new book.
const KNOWN_BOOKS: Record<string, Record<string, unknown>> = {
  "9780306406157": {
    isbn13: "9780306406157",
    title: "The Manual Book",
    authors: ["Alex Author"],
    pageCount: 123,
    publishYear: 2020,
    description: "A book that only exists in the lookup service.",
    coverUrl: "https://example.invalid/covers/9780306406157.jpg",
  },
};

const SLOW_DELAY_MS = 6_000; // longer than the app's bounded lookup timeout

export function startIsbnMock(): Promise<IsbnMock> {
  let mode: IsbnMockMode = "ok";
  let queries = 0;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    const json = (status: number, payload: unknown): void => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };

    if (url.pathname === "/__control") {
      if (req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk;
        });
        req.on("end", () => {
          try {
            const parsed = JSON.parse(body || "{}") as { mode?: string };
            if (parsed.mode === "ok" || parsed.mode === "down" || parsed.mode === "slow") {
              mode = parsed.mode;
            }
          } catch {
            // ignore malformed control payloads
          }
          json(200, { mode, queries });
        });
        return;
      }
      json(200, { mode, queries });
      return;
    }

    const match = url.pathname.match(/^\/isbn\/([^/]+)\.json$/);
    if (req.method === "GET" && match) {
      queries += 1;
      if (mode === "down") {
        json(503, { error: "service unavailable" });
        return;
      }
      const respond = (): void => {
        const book = KNOWN_BOOKS[match[1]];
        if (book) {
          json(200, book);
        } else {
          json(404, { error: "not found" });
        }
      };
      if (mode === "slow") {
        // The app aborts first; the late write is harmless.
        setTimeout(() => {
          try {
            respond();
          } catch {
            // socket already gone
          }
        }, SLOW_DELAY_MS).unref();
        return;
      }
      respond();
      return;
    }

    json(404, { error: "not found" });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not allocate a mock ISBN service port"));
        return;
      }
      const url = `http://127.0.0.1:${(address as AddressInfo).port}`;
      resolve({
        url,
        async setMode(next: IsbnMockMode) {
          await fetch(`${url}/__control`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: next }),
          });
        },
        async reset() {
          await fetch(`${url}/__control`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: "ok" }),
          });
          queries = 0;
        },
        async queryCount() {
          const res = (await fetch(`${url}/__control`)) as Response;
          const body = (await res.json()) as { queries?: number };
          return body.queries ?? 0;
        },
        async close() {
          await new Promise<void>((done) => server.close(() => done()));
        },
      });
    });
  });
}