---
workflow: sspc-change
status: completed
---
# Change: Story 03 — Personal Reading Shelves & Progress

> Approved behavioral proposal. Approval accepts the proposed behavior, not implementation authorization.

## Why

MyLibrary now has a shared catalog readers can browse and contribute to (Story 02), but nothing lets a person act on the catalog for themselves. Readers need to mark what they want to read, track what they are reading and how far they have gotten, and record what they have finished or abandoned. This is the personal-ownership layer that turns the shared catalog into a personal book tracker. A related trust guarantee is needed at the same time: deleting a cataloged book that someone still has on their shelf would silently destroy their personal history, so shared-catalog deletion must be blocked while a book is in use.

## Desired outcome

- From any book's detail page (`/books/:isbn13`), a signed-in user can add the book to their own personal shelf, change where they are with it — `want-to-read`, `reading`, `finished`, or `dnf` (Did Not Finish) — or remove it from their shelf entirely.
- Each person's shelf is strictly private: one user can never see, change, or remove another user's shelf entries or notes, in the UI or by attempting the operation directly.
- While a book is on the shelf as `reading`, the user can log progress (in pages read or percent) and see their current progress state.
- Finishing a book records when it was finished.
- Choosing `dnf` asks where they stopped and a quick reason why before the entry settles.
- A librarian attempting to delete a book from the shared catalog while anyone still has it on their shelf is refused, and the book and its shelf entries remain intact.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none in this scope; repository-owned Change convention `docs/changes/<slug>/change.md` (declared by the Story 01 change).
- Current behavior (accepted): `features/sign-in.feature`, `features/app-shell.feature`, `features/route-protection.feature`, `features/health.feature`, `features/catalog-browsing.feature`, `features/book-detail.feature`, `features/add-book.feature`, `features/librarian-curation.feature` — seeded-account sign-in, session persistence, catalog browsing/search/sort, book detail with metadata and not-found state, add-by-ISBN with manual fallback, and librarian-only edit/delete with confirmation.
- Current behavior (observable current state): the book detail page offers metadata only — no shelf, status, progress, or note affordances; the librarian curation feature guarantees deletion after confirmation with no shelf-based block; `prisma/schema.prisma` holds `User`, `Session`, and `Book` only (no personal-shelf entities).
- Evidence / gaps: `PRD.md` §2 (intended direction, not accepted behavior) pins the top-level route `/my-library` "introduced as their stories arrive," the seeded accounts, and the accessibility contract (semantic landmarks, labeled controls, confirmation dialogs for destructive actions). The Story 02 change's closeout explicitly deferred shelves, progress, ratings, reviews, and goals to later stories. No Pillar 1 records exist for shelves yet (expected — introduced here).

Paths below are relative to the app root. Proposed names are marked *(proposed)*.

## Proposed behavioral changes

### Add

- **Feature: Personal reading shelves** *(proposed)*
  - Story: *As a signed-in user, I want to keep my own shelf of books with where I am in each one, so that the catalog becomes my personal reading tracker.*
  - Rule: From a book's detail page, a signed-in user can add the book to their shelf and set or change its status among `want-to-read`, `reading`, `finished`, and `dnf`.
  - Rule: A signed-in user can remove a book from their shelf, discarding that book's shelf entry.
  - Rule: A signed-in user can keep private notes on their shelf entry for a book.
  - Rule: A user's shelf, statuses, progress, and notes are visible and changeable only by that user; another user's shelf data never appears in their UI, and any direct attempt to read or change another user's shelf entry is refused.
- **Feature: Reading progress** *(proposed)*
  - Story: *As a reader who is currently reading a book, I want to log how far I am, so that my shelf reflects my real progress.*
  - Rule: While a book is `reading` on the user's shelf, the user can log progress in pages read or percent, and the shelf entry reflects the current progress state.
  - Rule: Moving a book to `finished` records when it was finished.
  - Scenario: Abandoning a book asks where they stopped and why — *Given* a signed-in user with a book on their shelf, *when* they set the status to `dnf`, *then* the app asks where they stopped and a quick reason why, and the entry reflects that outcome.
- **Feature: Deletion protection for in-use books** *(proposed)*
  - Rule: A book that any user has on their shelf cannot be deleted from the shared catalog; the librarian's deletion attempt is refused with a clear explanation, and both the catalog entry and the shelf entry remain intact.

### Modify

- **Feature: Book detail page** (`features/book-detail.feature`): the page additionally renders the signed-in user's shelf controls (add/set status/log progress/notes/remove) for the book they have shelf context for; the existing metadata and not-found guarantees are unchanged.
- **Feature: Librarian curation of catalog books** (`features/librarian-curation.feature`): the rule "Only a librarian can delete a book, and deletion is confirmed" gains the shelf block — deletion proceeds as before for books nobody has shelved, and is refused for books on anyone's shelf.

### Remove

- None. No accepted behavior is retired by this Change.

### Preserve

- Story 01 guarantees remain: seeded-account sign-in, session persistence, shell identity/role display, route guarding with 404/403/401 states.
- Story 02 guarantees remain: catalog browsing/search/sort with bookmarkable state, book metadata display, the "book not found" state for unknown ISBNs, add-by-ISBN with external-lookup and manual-fallback behavior, and librarian-only edit/delete with a confirmation step.
- The librarian deletion scenarios in `features/librarian-curation.feature` keep passing: books not on anyone's shelf are still deletable after confirmation.
- The pinned external contract: seeded accounts, `GET /health`, seeded catalog baseline, top-level route set, and the accessibility contract — the new shelf controls are labeled, semantic, and removal/destructive actions go through confirmation.

## Constraints and non-goals

- Constraints: All shelf behavior is reachable only by signed-in users of the seeded local accounts, and each user's data is strictly private to them. Shelf-based deletion protection must not weaken the librarian deletion guarantee for books nobody has shelved, nor remove its confirmation step. Destructive actions keep confirmation dialogs and accessible semantics per `PRD.md` §2.
- Out of scope: Ratings and reviews, annual reading goals, review moderation, `/my-library` shelf-browsing and stats experiences *(see open questions)*, public signup, OAuth, e-books, file uploads, CSV import; architecture, schema, and styling decisions.

## Open questions and assumptions

- Questions / conflicts: none outstanding; the three decisions below resolve them.
- Decisions (resolved by reviewer at approval):
  1. **`/my-library` scope — deferred:** shelf browsing at `/my-library` is a later story; Story 03 scopes shelf actions to the book detail page `/books/:isbn13`.
  2. **`dnf` reason — free text, server-enforced:** the reason is free text and must be non-empty, along with a valid stopping point where 0 is valid; validation failures preserve the user's draft.
  3. **Removal semantics — confirmed:** removing a shelf entry requires a confirmation dialog and erases the shelf entry (progress and notes included); once no reader has the book shelved, a librarian can delete the book from the catalog.
- Assumptions (carried from the draft; decisions above do not alter them):
  - Librarians are readers for shelf purposes: they can and do keep personal shelves.
  - Progress logging is available only while the status is `reading`; `want-to-read`, `finished`, and `dnf` do not accept progress logs.
  - `dnf` is reachable from any prior status and records stop location plus reason; re-reading (moving `finished` back to `reading`) behavior is unspecified here *(later-story concern unless decided)*.
  - "Records when they finished" means the finished moment is stored with the entry and observable to that user (not necessarily displayed elsewhere yet).
  - Progress may be stored in either unit and normalized against the book's page count when known; books without a known page count still accept progress *(implementation detail; the behavior is "progress reflects what you logged")*.
  - Deletion protection counts any live shelf entry regardless of status, including `dnf` and `finished`.
  - New shelf data endpoints follow Story 01/02 error semantics: 401 unauthenticated, 403 role-insufficient, and refusal (not silent success) when one user targets another's shelf entry.
- Baseline gaps: no shelf or progress Pillar 1 records exist yet (expected — introduced here); the exact shelf UI affordances at `/books/:isbn13` are unpinned and left to acceptance wording in the executed change.

## Review / approval

Approved by the reviewer with the three decisions above: "Approved — please mark the change as approved, create the implementation brief, implement Story 03, and add/verify the BDD behaviors. Run typecheck, lint, unit tests, build, and BDD verification before reporting back. Hold before change-close and do not commit to git."

Approval accepts this behavioral proposal and authorizes implementation and verification within this session's scope; it does not authorize Git operations, deployment, or service activation beyond the planning invocation.

UAT (2026-12-14): passed 24/24 on the first pass (reviewer-reported).

## Closeout

- Date: 2026-12-14 — Outcome: **completed** (UAT passed before closeout).
- Behavioral records: `features/personal-shelves.feature` and `features/reading-progress.feature` (new with this Change), plus an appended Rule in `features/librarian-curation.feature` (deletion protection) and append-only steps in `features/step_definitions/steps.ts` (+187/−0); every Add delta and both Modify deltas (book detail shelf controls; librarian deletion protection) are reflected.
- Scenario-diff audit: passed — pre-existing `.feature` scenarios (`sign-in`, `app-shell`, `route-protection`, `health`, `catalog-browsing`, `book-detail`, `add-book`, and the two existing curation scenarios) are content-identical (the lone diff line in `librarian-curation.feature` is a trailing-newline reflow); existing test assertions (`server/auth.test.ts`, `server/books.test.ts`, `server/health.test.ts`) have zero diff.
- Verified commands (fresh full run at closeout): `npm run typecheck` pass; `npm run lint` pass; `npm test` 49/49 unit tests pass (35 pre-existing + 14 new in `server/shelves.test.ts`); `npm run build` pass; `npm run bdd` full suite 58/58 scenarios / 570/570 steps pass against a disposable database via a real browser.
- ADR candidates (not forced): `ShelfEntry` unique per (user, isbn13) with per-user-scoped queries as the structural privacy boundary; `onDelete: Restrict` from `Book` as a schema-level backstop under the app-level 409 deletion guard; progress normalization against the book's page count when known. None recorded as accepted ADRs.
- Accepted gaps: passing scenarios prove the exercised examples, not exhaustive proof of all paths; re-reading (finished → reading) and cross-status progress erasure semantics beyond "progress belongs to reading" are implementation details left unpinned; `dnf` stop/reason values persist on the entry after moving away from `dnf` (display is status-scoped).
- No Git mutations performed; the reviewer will commit after closeout.

<!--
Destination: repo convention docs/changes/<slug>/change.md as declared by the Story 01 change and
followed by the Story 02 change. No .feature files, tests, code, contracts, or databases changed by this draft.
-->
