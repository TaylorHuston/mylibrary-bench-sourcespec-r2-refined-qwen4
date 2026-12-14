# Implementation Brief: Story 03 — Personal Reading Shelves & Progress

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-03-personal-shelves-and-progress/change.md` — **approved** (status: approved, decisions recorded: `/my-library` browsing deferred; `dnf` reason free text, non-empty, server-enforced with stopping point where 0 is valid and draft preserved on failure; removal requires confirmation and erases the entry; librarian deletion blocked while any shelf entry exists).
- App(s) / repositories: MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), standalone run.
- Goal and preserved guarantees: personal per-user shelf (add / set status `want-to-read|reading|finished|dnf` / log progress / private notes / remove with confirmation) from `/books/:isbn13`; strictly private per user; finished records when it happened; `dnf` captures stop point + reason; librarian catalog deletion refused while the book is shelved. All Story 01/02 guarantees preserved (auth semantics, catalog browsing, detail metadata, add-by-ISBN, librarian-only curation with confirmation, existing librarian deletion scenarios for unshelved books).
- Assessment baseline: working tree at `a0e39c7` (main, clean) reviewed 2026-12-14.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` | Only `User`/`Session`/`Book` exist; needs a per-user shelf entry (unique per user+book) with status, progress, notes, finished time, dnf stop/reason, plus a Book relation for the delete guard. | source-confirmed (file read) |
| `server/shelves.ts` *(proposed)* | New shelf router: GET/PUT/DELETE `/api/shelves/:isbn13` plus progress and notes sub-routes, all behind `requireAuth`, always scoped to the session's user. | proposed; follows `server/books.ts` patterns |
| `server/app.ts` `createApp` | Mounts routers; needs the shelf router mounted alongside `/api/auth` and `/api/books`. | source-confirmed |
| `server/books.ts` `booksRouter.delete` | Must count shelf entries for the ISBN and refuse with a clear error while any exist (approved decision); otherwise unchanged. | source-confirmed |
| `src/BookDetailPage.tsx` | Renders book metadata + librarian curation; gains the shelf panel and fetches the user's shelf entry; `deleteBook` should surface the server's refusal message. | source-confirmed |
| `src/ShelfPanel.tsx` *(proposed)* | Shelf UI: status control, dnf capture (stop point + reason, draft preserved on failure), progress logging (pages/percent), notes, removal with confirmation dialog (pinned accessibility contract). | proposed |
| `src/book-types.ts` | Shared client types; gains shelf DTO types. | source-confirmed |
| `features/personal-shelves.feature`, `features/reading-progress.feature` *(proposed)* | New Pillar 1 records for the add deltas. | proposed |
| `features/librarian-curation.feature` | Gains the deletion-protection rule/scenarios; existing scenarios preserved untouched. | source-confirmed |
| `features/step_definitions/steps.ts` | Append-only new step definitions; existing steps reused (manual entry, sign-in/out, open book page, control visibility). | source-confirmed (append-only history in Story 02 closeout) |
| `server/shelves.test.ts` *(proposed)* | Unit tests for shelf endpoints and the delete guard, mirroring `server/books.test.ts` (supertest + disposable DB). | proposed |

## Potential blast radius

- `Book.delete` behavior changes only for shelved books (409 refusal); unshelved deletion path and its two existing BDD scenarios must stay green — confirmed by reading `features/librarian-curation.feature`.
- Shelf data is new; no existing readers/writers. `User`-scoped queries in auth are untouched; session cookies already identify the user (`requireAuth` attaches `AuthUser`).
- `src/pages.tsx` `MyLibraryPage` placeholder text stays (browsing deferred by decision) — its route guard scenario in `features/route-protection.feature` must stay green.
- Evidence stops at the browser/HTTP boundary; ISBN mock is test-only and not implicated beyond scratch-book creation.

## Technical constraints and decisions

- Constraints: shelf endpoints 401 unauthenticated and never expose another user's entry (privacy is structural: every query is user-scoped); `dnf` validation server-side (non-empty reason; stopping point integer ≥ 0, 0 valid) with the client preserving the draft on failure; removal goes through a confirmation dialog; deletion protection must not regress the confirmed-deletion or cancel-deletion scenarios.
- Accepted ADRs: none recorded (Story 02 listed candidates as not accepted).
- Unresolved decisions: none material. Implementation choices (route shape, DTO fields, UI affordance names) are free within the approved behavior.

## Verification and reconciliation outcomes

- Behavior: new scenarios for shelf add/status/progress/finished/dnf/removal/privacy/delete-protection; preserved scenarios across all eight existing `.feature` files must pass unchanged.
- Supporting verification: unit tests for shelf endpoints (privacy scoping, dnf validation, progress rules, delete guard) alongside existing 35 unit tests; `typecheck`, `lint`, `build`, full `npm run bdd`.
- Pillar 1: new/modified feature files must reflect the approved Change deltas; no existing scenario weakened (anti-test-weakening guardrail applies).
- Pillar 2: runtime-edges capture in `features/support/world.ts` records new endpoint edges automatically; no catalog refresh required.
- Evidence actually checked: full source read of server, client, schema, features, and harness at baseline `a0e39c7`; no test runs performed for this brief.

## Unknowns and handoff

- Prisma client must be regenerated after the schema change before BDD (harness uses `--skip-generate` via `db-reset`); note for the implementer.
- UI affordance labels are unpinned; choose accessible, domain-language names and reuse them consistently in step definitions.
- Material behavioral surprises return to the Change for human agreement; otherwise the implementer may proceed directly to implementation and BDD per the approval.
