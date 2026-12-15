# Implementation Brief: Story 07 — Re-Reads & Multi-Completion Goals

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-07-re-reads-and-multi-completion/change.md` — **approved** (human review, 2026-02-10) with five resolutions recorded.
- App(s) / repositories: MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), standalone run.
- Goal and preserved guarantees: readers can start re-reads of finished books without losing earlier read history; `/books/:isbn13` shows the reader's private read history; a reader can remove an individual read session; every completed read counts toward the year it was finished (including repeated reads of the same book); one public rating per reader per book is preserved. See the Change for the authoritative deltas.
- Assessment baseline: working tree on `main` at `67d3510` (Story 06), clean before this Change.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` — new `ReadSession` model | A read session must outlive the single `ShelfEntry` (`@@unique([userId, isbn13])`), so history needs its own table keyed to user+book. | source-confirmed: `ShelfEntry` is one-per-user-per-book today. |
| `server/shelves.ts` — `PUT /:isbn13`, `DELETE /:isbn13`, new re-read + session routes | The main shelf form edits the *current* read (Story 04/05 corrections must keep working); a re-read appends a session; shelf removal clears history. | source-confirmed: existing status/progress/notes routes and removal. |
| `server/library.ts` — `finishedCountInYear` | Goal progress must count completed *read sessions* in the year, not currently-finished shelf entries, so a re-read in the same year counts again. | source-confirmed: current count queries `shelfEntry`. |
| `server/books.ts` — `DELETE /:isbn13` | Librarian deletion stays blocked (409) while any reader's shelf entry *or read session* references the book. | source-confirmed: existing shelf-entry guard. |
| `src/ShelfPanel.tsx` / `src/BookDetailPage.tsx` | Read history display and Start-Re-Read / remove-session controls live on the book page. | source-confirmed: shelf panel is the private shelf UI. |
| `src/book-types.ts`, `src/MyLibraryPage.tsx` | New `ReadSession` type; My Library keeps one row per book (no duplicate rows for re-reads). | source-confirmed. |
| `features/re-reads.feature` *(proposed)*, `features/step_definitions/steps.ts` | New executable baseline for re-reads, history, session removal, and multi-completion goals. | source-confirmed: BDD runner + step patterns exist. |

This is a starting hypothesis, not an exclusive list of permitted edits.

## Potential blast radius

- `finishedCountInYear` is read by both `GET /api/goal` and `PUT /api/goal`; switching its source to `ReadSession` affects every goal-progress assertion (Story 05 scenarios must still pass).
- `PUT /:isbn13` (shelf status) is used by many Story 03/04/05 scenarios; the session-sync added there must not change the observable shelf outcome for those flows.
- Shelf removal (`DELETE /:isbn13`) and librarian book deletion (`DELETE /api/books/:isbn13`) both gain a history reference; the 409 guard must extend to read sessions.
- Progress logging and notes remain on `ShelfEntry`; they are not per-session and are untouched.
- Investigation stops at the HTTP/API and Gherkin boundaries; no external service is involved.

## Technical constraints and decisions

- Constraints: existing readers' saved shelf data is preserved as their existing read history; read history is private per reader; the one-rating-per-book guarantee is unchanged.
- Accepted ADRs: none identified within scope.
- Unresolved decisions: none material. Per-session progress detail is shown via the shelf panel for the current read; the history lists outcomes (the shelf entry remains the source of the current read's progress).

## Verification and reconciliation outcomes

- Behavior: new `re-reads.feature` scenarios (start re-read keeps earlier finish; finishing a re-read counts again toward the year; DNF re-read requires stopping point + reason; removing a session recalculates the goal; history is private; one rating per book preserved). All Story 03/04/05/06 scenarios must still pass.
- Supporting verification: `npm run typecheck`, `npm run lint`, `npm run test` (vitest), `npm run build`, `npm run bdd`.
- Pillar 1: reconcile the approved Change deltas into `features/re-reads.feature` and the modified `my-library.feature` goal rule; keep preserved scenarios untouched.
- Pillar 2: `sourcespec inspect` can refresh `.sourcespec/cache/graph.json` and read runtime edges captured by the BDD harness; no committed catalog refresh required.
- Evidence actually checked: source inspection of the touchpoints above; no test run performed while preparing this brief.

## Unknowns and handoff

- The exact session-sync semantics in `PUT /:isbn13` (editing the current read) must be confirmed against the Story 05 "giving up on a finished book lowers the goal" scenario during implementation.
- Material behavioral changes would return to the Change for agreement; otherwise the implementer may choose their own execution method.
