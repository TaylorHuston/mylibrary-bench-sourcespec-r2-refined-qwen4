# Implementation Brief: Story 05 — Personal Library & Annual Reading Goal

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-05-personal-library-and-annual-goal/change.md` — **approved** (reviewer decisions recorded: per-year goals defaulting to the current year with target a whole number ≥ 1 rejected server-side otherwise; default sort title A-to-Z; personal rating shown on `dnf` entries in the private view).
- App(s) / repositories: MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), standalone per its `AGENTS.md`.
- Goal and preserved guarantees: dedicated `/my-library` view of the reader's own shelf entries (status, progress or DNF details, personal rating) with bookmarkable status filtering, title/author search, and sorting (title default, recently updated, rating); plus a per-calendar-year reading goal (year + target, progress counting only currently-`finished` books with `finishedAt` inside the year, decremented immediately on `finished → dnf` or removal). Preserve Story 03 shelf privacy/capture semantics, route-protection redirect, Story 04 rating semantics, and catalog guarantees. Authoritative deltas: the Change.
- Assessment baseline: working tree at `6ed3b52` (Story 04 closeout), clean except this Change's additions; reviewed 2026 session.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `src/pages.tsx` → `MyLibraryPage` | Current static placeholder; becomes the real page (or delegates to a new component). | source-confirmed (`src/App.tsx` renders it for `/my-library`) |
| `src/MyLibraryPage.tsx` *(proposed)* | New page component: URL-state filter/search/sort (mirrors `CatalogPage.tsx` `URLSearchParams` + `navigate` pattern), entry rows, goal panel. | proposed; pattern source-confirmed in `src/CatalogPage.tsx` |
| `server/library.ts` *(proposed)* + mount in `server/app.ts` | `GET /api/library` (own entries, filter/search/sort) and goal routes `GET/PUT /api/goal` behind `requireAuth`. | proposed; auth/route-mount pattern source-confirmed in `server/app.ts`, `server/shelves.ts` |
| `prisma/schema.prisma` — new `ReadingGoal` model (`@@unique([userId, year])`, `target Int`) | Per-year goal storage; additive, no existing data touched. | proposed; `ShelfEntry`/`Review` per-user-unique pattern already source-confirmed |
| `prisma/schema.prisma` `ShelfEntry.finishedAt/stoppedAt/stoppedReason`, `Review.rating` | Data the view displays; goal count derived from `status=FINISHED AND finishedAt` in year — no new capture fields needed. | source-confirmed (`prisma/schema.prisma`, `server/shelves.ts` sets `finishedAt = new Date()` on `finished`) |
| `features/my-library.feature` *(proposed)* + appended steps in `features/step_definitions/steps.ts` | New Pillar 1 records; steps.ts is append-only by convention (Story 03/04 closeouts). | source-confirmed convention |
| `server/library.test.ts` *(proposed)* | Unit/integration coverage of list + goal endpoints, incl. historical `finishedAt` years and invalid-target refusal. | proposed; mirrors `server/shelves.test.ts` supertest setup |
| `src/book-types.ts` | Extend shared types for library entry / goal DTOs. | source-confirmed |

## Potential blast radius

- **New surface only:** `/my-library` content, `/api/library`, `/api/goal`, `ReadingGoal` table. No existing endpoint or table semantics change.
- **Shared readers/writers:** goal counting reads `ShelfEntry` (written by `server/shelves.ts`); `finished → dnf` already nulls nothing about `finishedAt`… note: `PUT /api/shelves/:isbn13` sets `finishedAt = new Date()` only for `finished` and `null` otherwise, so moving to `dnf` already clears `finishedAt` — the count stays correct without touching `server/shelves.ts`. Removing an entry deletes the row (count drops). Both are source-confirmed.
- **Privacy boundary:** every route must sit behind `requireAuth` and scope queries to `currentUser().id`, matching the Story 03/04 pattern; goals of other readers must be unreachable (per-user unique key + scoped queries).
- **Client routing:** `src/App.tsx` `PROTECTED_PATHS` already includes `/my-library`; no route-table change expected.
- Observation stops at the browser/HTTP boundary; BDD harness records runtime edges into `.sourcespec/cache/runtime-edges.json` automatically (`features/support/world.ts`).

## Technical constraints and decisions

- Constraints: SQLite via Prisma (in-memory search/sort acceptable at this scale, matching `GET /api/books` precedent); target validation server-side (400, previous goal preserved); year defaults to current calendar year; bookmarkable state in the query string; accessible semantics per PRD §2.6 (labeled controls, landmarks).
- Accepted ADRs: none recorded; the per-user-scoped-queries and per-user-unique-key patterns are de-facto structural conventions from Stories 03/04.
- Unresolved decisions: none material. ADR candidate if the goal model grows beyond per-year targets (e.g., counting rules change).

## Verification and reconciliation outcomes

- Behavior: new `features/my-library.feature` scenarios (view content, filter, search, sorts, bookmarkable state + fallback, privacy, goal set/progress/finished-only counting, dnf/removal decrement, invalid-target refusal, cross-user goal isolation, per-year switching); preserved scenarios in `route-protection.feature`, `personal-shelves.feature`, `reading-progress.feature`, `catalog-browsing.feature`, Story 04 feature content must pass untouched.
- Supporting verification: `server/library.test.ts` (or equivalent) covering endpoint semantics incl. year-scoped counting with historical `finishedAt` (not reachable via UI); full suite: typecheck, lint, unit tests, build, BDD.
- Pillar 1: `my-library.feature` must agree with the approved Change deltas; existing `.feature` files unchanged except appended steps.
- Pillar 2: `sourcespec inspect` graph auto-refreshes; runtime edges captured by the harness — no manual catalog edits needed.
- Evidence actually checked: source inspection of `server/{app,shelves,books,reviews}.ts`, `prisma/schema.prisma`, `src/{App,pages,CatalogPage,ReviewPanel,ShelfPanel}.tsx`, `features/**`; no test runs yet at brief time.

## Unknowns and handoff

- Exact UI affordances (row vs. card layout, progress rendering details) are unpinned by the Change; acceptance wording in the new feature file decides.
- "Recently updated" sort needs a stable tie-breaker; `ShelfEntry.updatedAt` is the natural source.
- Material behavioral surprises (e.g., a preserved scenario failing) return to the Change for human agreement per the anti-test-weakening guardrail.