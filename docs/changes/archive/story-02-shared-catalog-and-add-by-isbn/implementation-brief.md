# Implementation Brief: Story 02 — Shared Book Catalog & Adding Books by ISBN

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-02-shared-catalog-and-add-by-isbn/change.md` — **approved** (status: approved, decisions 1–3 recorded at approval).
- App(s) / repositories: MyLibrary standalone repo `/Users/taylor/mylibrary-bench-qwen4/c/mylibrary` (main, clean at brief time).
- Goal and preserved guarantees: shared catalog browsing (pagination, search by title/author/ISBN, sort incl. title & publication year, bookmarkable URLs); book detail at `/books/:isbn13`; add-by-ISBN (10/13 digits, hyphens/spaces tolerated) with local-catalog-first lookup, external `ISBN_API_BASE_URL` service, and smooth manual-entry fallback; librarian-only edit/delete with deletion confirmation. Preserve all Story 01 guarantees (sign-in, session, shell, route guarding, 401/403/404) and the pinned `PRD.md` §2 contract (seeded accounts, ≥12-book baseline incl. Odyssey & Dune, ISBN lookup shape, accessibility semantics).
- Assessment baseline: commit `14910c0` (Story 01), working tree clean before this Change; reviewed 2026-12-14.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` — add a `Book` model (unique ISBN-13, title, authors, page count, publish year, description, cover URL) | No book entity exists; catalog and duplicate-rejection guarantees depend on the unique ISBN-13 constraint | source-confirmed (`static`): current schema has only `User`/`Session` |
| `prisma/seed.ts` | PRD §2 pins a seeded baseline of ≥12 books incl. `9780140449136` and `9780441172719`; pagination must be exercisable | source-confirmed: seed currently creates accounts only |
| New ISBN utilities (e.g. `server/isbn.ts`): strip spaces/hyphens, validate ISBN-10/13 checksums, canonicalize ISBN-10 (incl. trailing `X`) → ISBN-13 | Approved decisions: checksums validated on the server before any external call; ISBN-10 normalized to canonical ISBN-13 | static; pure logic, unit-testable |
| New books router (e.g. `server/books.ts`) mounted in `server/app.ts` under `/api/books` | List (search/sort/page), detail, add (external lookup + manual create), librarian-only edit/delete | source-confirmed mount point: `createApp()` already mounts `/api/auth`, `/api/me` and guards with `requireAuth` |
| `server/auth.ts` — `requireAuth` / `requireRole("librarian")` | Reuse for 401 unauthenticated and 403 reader-curation refusal (decision 1) | source-confirmed: middleware exists and is exercised by `server/auth.test.ts` and `features/route-protection.feature` |
| `src/pages.tsx` / new `src/CatalogPage.tsx`, `src/BookDetailPage.tsx` | Replace the catalog placeholder; add the detail page | source-confirmed: `CatalogPage` is placeholder text |
| `src/App.tsx` — `Routes` | Route `/books/:isbn13` (protected; signed-out → `/login`); add to protected set | source-confirmed: `PROTECTED_PATHS` + path dispatch |
| `src/router.ts` — `usePath`/`navigate` | Bookmarkable URLs need query-string state; current router tracks pathname only | source-confirmed gap |
| `features/support/world.ts` + new mock ISBN service | BDD must exercise external-lookup success/not-found/down/slow without the real service; harness already spawns the server with env and resets a disposable DB | source-confirmed: world spawns `dist/server/index.js` with env; `ISBN_API_BASE_URL` is the pinned seam |
| `features/step_definitions/steps.ts` + new `.feature` files | New accepted behavior must be executable | source-confirmed baseline files listed under baseline below |
| `server/auth.test.ts` pattern (supertest + disposable DB) for new API unit tests | Existing tests must keep passing; catalog API guarantees deserve unit coverage | source-confirmed pattern |

## Potential blast radius

- `src/pages.tsx` `CatalogPage` is referenced by `src/App.tsx` only; the h1 "Catalog" is asserted by `features/step_definitions/steps.ts` ("I am on the catalog page") — the real catalog page must keep that heading and `/catalog` URL so sign-in/route-protection scenarios stay green.
- `prisma/seed.ts` is invoked by `scripts/db-reset.mjs`, which the BDD harness runs per suite; seed changes affect every BDD run (additive only — accounts unchanged).
- New API endpoints extend the same-origin JSON surface; existing `GET /health`, `/api/auth/*`, `/api/me` behavior is untouched.
- `features/support/world.ts` spawns the server once for the whole suite against one disposable DB — scenarios share state, so curation scenarios must avoid permanently mutating seeded books (e.g. revert edits or use scratch books created within the scenario).
- External boundary: the mock ISBN service is a test-only fake of the pinned `PRD.md` §2 contract; no real external service is contacted.

## Technical constraints and decisions

- Constraints: SQLite via Prisma; Express 5; React 19 client with History-API routing; no new runtime dependencies needed for ISBN logic (pure functions). ISBN-13 uniqueness enforces duplicate rejection at the data layer. External lookup bounded by a timeout; any non-happy outcome falls back to manual entry (approved decision 3: invalid checksums rejected server-side before any external call).
- Accepted ADRs: none recorded (Story 01 ADR candidates were not formalized). ADR candidate from this story: test-controlled mock ISBN service keyed by `ISBN_API_BASE_URL` with a mode-control endpoint — implementation detail, not forced.
- Unresolved decisions: none material; authors storage format and page size are implementation details.

## Verification and reconciliation outcomes

- Behavior: new Pillar 1 files for catalog browsing, book detail, add-by-ISBN (incl. local-first, external success, not-found fallback, down/slow fallback, checksum/length rejection, ISBN-10 normalization), and librarian curation (reader blind + 403 refusal, librarian edit, delete confirm/cancel); all existing scenarios in `features/sign-in.feature`, `features/app-shell.feature`, `features/route-protection.feature`, `features/health.feature` must pass untouched.
- Supporting verification: `npm run typecheck`, `npm run lint`, `npm test` (existing 10 unit tests + new ISBN/API unit tests), `npm run build`, `npm run bdd` full suite against a disposable database via a real browser.
- Pillar 1: candidate `.feature` records must agree with the approved Change deltas; scenario-diff audit at closeout must show no weakened pre-existing scenarios.
- Pillar 2: `sourcespec` runtime-edge bridge in `world.ts` will capture new scenario → endpoint edges automatically; `sourcespec inspect` can refresh the graph cache.
- Evidence actually checked: source inspection of all listed files this session; no test runs yet at brief time.

## Unknowns and handoff

- SQLite title ordering is byte-wise; capitalization edge cases in "A→Z" ordering are acceptable at this scale but worth noting if a scenario becomes ambiguous.
- The external-service timeout value and manual-form field set are free implementation choices within the approved behavior.
- Material behavioral surprises return to the Change for human agreement; no Git operations, deployment, or service activation are authorized.