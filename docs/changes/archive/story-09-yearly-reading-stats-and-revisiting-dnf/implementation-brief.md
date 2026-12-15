---
workflow: sspc-change
status: approved
---
# Implementation Brief: Story 09 — Yearly Reading Stats & Revisiting DNF Books

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-09-yearly-reading-stats-and-revisiting-dnf/change.md` — **approved** (human review, this conversation; all five resolutions recorded in its Review / approval section).
- App(s) / repositories: MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), standalone run per its `AGENTS.md`; `main` at `79c3fdc`, working tree held only this Change's planning folder.
- Goal and preserved guarantees: a private, year-selectable `/my-library/stats` page (linked from `/my-library`, bookmarkable `?year=YYYY`, invalid year falls back to this year) showing the year's finished reads, finished pages (canonical page counts, unknown = 0), and the average of the reader's own ratings across distinct rated finished books (hidden ratings count for the owner; "No rated books" when none) — plus a separate DNF summary (abandoned reads + pages read before stopping) attributed to the year the DNF outcome was recorded (undated legacy DNFs excluded). A reader with a `dnf` book gets a "Start Reading Again" control that begins a fresh read through the read-history mechanism without erasing the earlier DNF record; finishing the resumed read counts toward the goal of its completion year. Preserved: goal counting by finish-year, re-read history immutability/privacy, DNF capture rules, route protection, one-row/one-rating library guarantees.
- Assessment baseline: `main` at `79c3fdc` (Story 08 closeout state), working tree clean before this Change.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` — `ReadSession` | Needs a recorded date for when a DNF outcome was saved (nullable; undated legacy rows stay unattributed). Schema is managed by `prisma db push` (no migrations in repo). | source-confirmed |
| `server/shelves.ts` — `shelvesRouter.put("/:isbn13")`, `syncCurrentSession`, `shelvesRouter.post("/:isbn13/re-reads")` | Records DNF outcomes (must stamp the recorded date) and hosts the resume path. The PUT path edits the current read in place, so a `dnf → reading/finished` edit would erase the DNF record — the gap the Change closes; resume must append instead. | source-confirmed (in-place edit visible in `syncCurrentSession`; re-reads already append) |
| `server/stats.ts` (proposed) + `server/app.ts` mount | New private `GET /api/stats?year=YYYY` computing the four finished figures and the separate DNF figures from read sessions, mirroring the goal endpoint's per-user scoping and year parsing. | proposed; `server/library.ts` `goalRouter` is the established pattern |
| `src/StatsPage.tsx` (proposed), `src/App.tsx` (`PROTECTED_PATHS`, route), `src/MyLibraryPage.tsx` (link), `src/ShelfPanel.tsx` ("Start Reading Again" when status is `dnf`), `src/book-types.ts` (stats response type) | Client surface for the approved behavior; route protection and the bookmarkable year selector follow the `MyLibraryPage` URL-state precedent. | source-confirmed touchpoints; StatsPage proposed |
| `features/yearly-stats.feature` (proposed), `features/re-reads.feature` (new Rule), `features/step_definitions/steps.ts`, `features/support/world.ts` | Pillar 1 reconciliation of the approved deltas; the suite is Playwright-driven against the real server on a disposable DB. | source-confirmed |
| `server/story07.test.ts` — "edits the current read in place instead of stacking sessions" | Its `dnf → reading` half codifies the in-place overwrite the approved Change explicitly retires ("a gap to close, not accepted behavior"); it must be updated to the appended-read outcome. The `finished → dnf` in-place half remains valid. | source-confirmed; authorized by the Change's baseline evidence + approval |
| `server/story09.test.ts` (proposed) | Unit coverage for the stats endpoint and the resume guard, following the `story08.test.ts` harness pattern. | proposed |

## Potential blast radius

- `ReadSession` gains a nullable column; existing DNF sessions stay undated and therefore unattributed to any year (confirmed by the approval). No existing reader/writer of sessions computes years from it today, so no current behavior changes except the retired in-place DNF overwrite.
- The PUT resume guard changes session bookkeeping for `dnf → reading/finished` only. Confirmed consumers of that transition: `reviews.test.ts` "excludes a did-not-finish reader's rating…restores it on return" (rating eligibility keys off the shelf entry's current status, so the outcome is unchanged) and the `community-reviews.feature` "Abandoning a rated book removes its rating, and returning restores it" scenario (same keying; asserts no history counts). `story07.test.ts` "keeps earlier completions counted when a re-read is abandoned" enters the PUT as `READING`, so it stays an in-place edit and is unaffected.
- `story07.test.ts`'s in-place test is the only existing check that codifies the retired overwrite; it is updated under the approved Change (anti-test-weakening guardrail considered: the Change explicitly authorizes retiring this undocumented behavior).
- Stats endpoint is read-only and per-user; the goal endpoint and its counting rule are untouched.
- Investigation stops at source level for the frontend; the Playwright BDD run provides the observed runtime evidence.

## Technical constraints and decisions

- Constraints: stats figures derive from read sessions (the same source as goal counting), never from shelf status; DNF pages sum recorded stopping pages (stopping points are page-based in the baseline; the confirmed percentage-conversion clause is defensive — unknown/absent stops add 0); average rating dedupes per rated book and ignores `hiddenAt`; existing readers' data preserved; no Git operations.
- Accepted ADRs: none identified within scope.
- Unresolved decisions: none material. The PUT resume guard is an implementation choice honoring "never erased by resuming" regardless of entry point; it is flagged here rather than silently absorbed.

## Verification and reconciliation outcomes

- Behavior: new `yearly-stats.feature` scenarios (year figures, re-read double count, unknown page count, no-rated state, hidden-rating inclusion, bookmarkable/fallback year, DNF separation, attribution year, X-abandon/Y-finish, empty state, privacy, route protection, library entry point) and the new re-reads Rule scenarios (resume keeps record; resumed finish counts and keeps record; control absent off-DNF). Preserved scenarios must pass untouched.
- Supporting verification: `server/story09.test.ts` (endpoint math, undated exclusion, resume guard, abandoned-date stamping) plus the existing suite; `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run bdd`.
- Pillar 1: approved deltas reconciled into `features/yearly-stats.feature` and `features/re-reads.feature`; existing scenarios untouched.
- Pillar 2: `.sourcespec` runtime-edges capture continues via the existing Playwright recorder; no catalog refresh claimed.
- Evidence actually checked: source inspection of every touchpoint above; no test runs performed while preparing this brief.

## Unknowns and handoff

- The BDD suite shares one disposable DB; absolute yearly figures are only deterministic after clearing the signed-in reader's recorded reads for the years a scenario asserts (fixture-only reset step, same precedent as the existing fixture/backdate steps). This is a harness detail, not a behavior change.
- Nothing material discovered beyond the above; any drift in intended behavior returns to the Change for agreement.
