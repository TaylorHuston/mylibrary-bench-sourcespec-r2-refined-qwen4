---
workflow: sspc-change
status: completed
---
# Change: Story 02 — Shared Book Catalog & Adding Books by ISBN

> Approved behavioral proposal. Approval accepts the proposed behavior, not implementation authorization.

## Why

MyLibrary is a shared personal book tracker: once signed in, readers and librarians need something to actually do. The shared catalog is the community core of the product — everyone browses the same books, readers contribute what they own by ISBN, and librarians keep the canonical metadata trustworthy. Today `/catalog` is only a placeholder ("The shared catalog arrives in a later story."), so no real user outcome exists yet.

## Desired outcome

- Any signed-in user can open `/catalog` and browse the shared catalog: see books across multiple pages, search by title, author, or ISBN, and sort the list (including by title and publication year) — with the current browsing state reflected in a bookmarkable URL that can be shared or revisited.
- Clicking a book opens its detail page at `/books/:isbn13`, showing its full metadata (title, authors, page count, publication year, description, cover image where available).
- Any signed-in user can add a book by entering an ISBN — 10-digit or 13-digit, with or without hyphens/spaces. The app prefers its own catalog and only reaches out to the external ISBN lookup service when needed.
- If the external service cannot find the book or is down/slow, the user is smoothly offered a manual entry form pre-filled with the ISBN they typed, so the book can still be added.
- Only librarians can edit a book's metadata or delete a book from the catalog; deletion goes through an explicit confirmation step. Readers attempting these actions never see the editing/deleting affordances and are refused if they attempt the action directly.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none in this scope; repository-owned Change convention `docs/changes/<slug>/change.md` (declared by the Story 01 change).
- Current behavior (accepted): `features/sign-in.feature`, `features/app-shell.feature`, `features/route-protection.feature`, `features/health.feature` — sign-in for seeded accounts, persistent session, app shell identity/navigation, route guarding with 404/403/401 error states.
- Current behavior (observable current state): `src/pages.tsx` `CatalogPage` is a placeholder; `prisma/schema.prisma` has only `User` and `Session` models (no book entities); no catalog data endpoints exist.
- Evidence / gaps: The pinned external contract in `PRD.md` §2 (intended direction, not accepted behavior) defines the seeded catalog baseline (≥12 books including `9780140449136` The Odyssey and `9780441172719` Dune), the top-level routes `/catalog` and `/books/:isbn13`, the external ISBN lookup contract (`ISBN_API_BASE_URL`, `GET {base}/isbn/{isbn13}.json`), and the accessibility contract (semantic landmarks, labeled controls, confirmation dialogs for destructive actions).

Paths below are relative to the app root. Proposed names are marked *(proposed)*.

## Proposed behavioral changes

### Add

- **Feature: Browsing the shared catalog** *(proposed)*
  - Rule: Any signed-in user at `/catalog` sees the shared catalog's books paginated across pages (not one unbounded list).
  - Rule: A signed-in user can search the catalog by title, author, or ISBN and see only matching books.
  - Rule: A signed-in user can sort the catalog, including by title and by publication year.
  - Rule: The current page, search text, and sort are reflected in the catalog URL so a bookmarked or shared catalog URL revisits the same view.
- **Feature: Book detail page** *(proposed)*
  - Rule: From the catalog, clicking/activating a book opens its detail page at `/books/:isbn13` showing the book's full metadata (title, authors, page count, publication year, description, cover image where one exists).
  - Rule: Opening `/books/:isbn13` for an ISBN not in the catalog renders a clear not-found state, not a crash or blank screen.
- **Feature: Adding a book by ISBN** *(proposed)*
  - Story: *As a signed-in user, I want to add a book by entering its ISBN, so that I can contribute a book I own to the shared catalog.*
  - Rule: The ISBN accepted for entry may be 10 or 13 digits, with or without hyphens or spaces; the catalog canonicalizes it.
  - Rule: Before contacting the external ISBN service, the app checks its own catalog for the ISBN.
  - Scenario: New book via external lookup — *Given* a signed-in user submits an ISBN not in the catalog, *when* the external service finds the book, *then* the book is added to the shared catalog with the looked-up metadata and becomes visible to all signed-in users.
  - Scenario: Already in the catalog — *Given* a signed-in user submits an ISBN that is already in the catalog, *then* the book is not duplicated and the user is shown/directed to the existing book.
  - Scenario: Book not found externally — *Given* the external service cannot find the submitted ISBN, *when* that outcome is delivered, *then* the user sees a manual entry form pre-filled with their entered ISBN and can still add the book.
  - Scenario: External service down or slow — *Given* the external service is unreachable or too slow to answer, *then* the user is smoothly offered the same pre-filled manual entry form without the page hanging or crashing.
- **Feature: Librarian curation of catalog books** *(proposed)*
  - Rule: Only librarians can edit a book's metadata; readers see no editing affordance, and a direct reader attempt is refused.
  - Rule: Only librarians can delete a book from the catalog.
  - Scenario: Deleting with confirmation — *Given* a librarian on a book, *when* they choose to delete it, *then* an explicit confirmation step is required before the book is removed from the shared catalog for everyone.
  - Scenario: Canceling deletion — *when* a librarian declines the confirmation, *then* the book remains in the catalog unchanged.

### Modify

- `/catalog` currently renders the Story 01 placeholder text; it is modified to render the real browsable catalog. The surrounding shell and route (pinned in `PRD.md` §2 and `features/route-protection.feature`) stay the same.

### Remove

- None. No accepted behavior is retired by this Change.

### Preserve

- The Story 01 guarantees remain unchanged: seeded-account sign-in, session persistence, shell identity/role display, `/login` → `/catalog` redirect, 404/403 error states, and 401 refusal of unauthenticated protected app data. The refusal guarantees extend naturally to any new catalog data endpoints *(assumption, see below)*.
- The pinned external contract: seeded accounts and credentials, `GET /health`, seeded catalog baseline of ≥12 books including The Odyssey (`9780140449136`) and Dune (`9780441172719`), route set, and the external ISBN lookup endpoint shape in `PRD.md` §2.
- The accessibility contract: semantic landmarks, labeled form controls, and confirmation dialogs for destructive actions (directly relevant to add/edit/delete forms).

## Constraints and non-goals

- Constraints: All new behavior is reachable only by signed-in users of the seeded local accounts. Metadata added by any user becomes shared catalog content visible to everyone. The external ISBN service is reached only per the pinned `ISBN_API_BASE_URL` contract. Deletion requires a confirmation step (pinned accessibility contract). Existing local data posture is unaffected.
- Out of scope: Personal shelves, reading progress, ratings, reviews, reading goals, and review moderation content (later stories); public signup, OAuth, e-books, file uploads, CSV import; visual styling and architecture decisions.

## Decisions (resolved by reviewer at approval)

1. **Reader self-curation — confirmed no:** readers can add books, but only librarians see or invoke Edit Metadata / Delete Book; the server rejects reader attempts with 403. Deletion requires a confirmation step.
2. **ISBN already in catalog — confirmed:** a local hit returns/navigates to the existing book with zero external API calls; duplicate ISBN-13 creation is rejected.
3. **Defaults — confirmed:** title A→Z default sort; case-insensitive substring search; spaces/hyphens stripped; ISBN-10 and ISBN-13 checksums validated on the server (invalid checksums rejected before any external call); valid ISBN-10 (including a trailing `X`) normalized to canonical ISBN-13.

## Open questions and assumptions

- Questions / conflicts: none outstanding; decisions above resolve the earlier ones.
- Assumptions carried forward from the draft (labeled):
  - ISBN-10 input is canonicalized to its ISBN-13 form so the detail-page route is always `/books/:isbn13`.
  - "Down or slow" means any non-happy response or a bounded timeout; the exact timeout is an implementation detail, the smooth fallback is the behavior.
  - The manual fallback form carries the fields of the pinned lookup response (title, authors, page count, publication year, description, cover URL) with the entered ISBN pre-filled.
  - New catalog data endpoints follow Story 01's error semantics (401 unauthenticated, 403 role-insufficient).
  - Deleting a book removes it from the shared catalog for all users; what future stories do with any reader-owned shelves referencing it is a later-story concern.
- Baseline gaps: No Pillar 1 records exist for the catalog yet (expected — it is being introduced here). PRD §2 content is intended direction, not accepted behavior, until this Change's records are exercised.

## Review / approval

Approved by the reviewer with the three decisions above: "Approved — please mark the change as approved, create the implementation brief, implement Story 02, and add/verify the BDD behaviors. Run typecheck, lint, unit tests, build, and BDD verification before reporting back. Hold before change-close and do not commit to git."

Approval accepts this behavioral proposal and authorizes implementation and verification within this session's scope; it does not authorize Git operations, deployment, or service activation beyond the planning invocation.

UAT (2026-12-14): passed 19/19 on the first pass.

## Closeout

- Date: 2026-12-14 — Outcome: **completed** (UAT passed before closeout).
- Behavioral records: `features/catalog-browsing.feature`, `features/book-detail.feature`, `features/add-book.feature`, `features/librarian-curation.feature` (all new with this Change) plus appended step definitions in `features/step_definitions/steps.ts` and the mock-ISBN bridge in `features/support/world.ts` / `features/support/isbn-mock.ts`; every Add delta and the `/catalog` Modify delta are reflected.
- Scenario-diff audit: passed — pre-existing `.feature` files (`sign-in`, `app-shell`, `route-protection`, `health`) and existing test assertions (`server/auth.test.ts`, `server/health.test.ts`) have zero diff; `steps.ts` is append-only (+304/−0); `world.ts` changes are additive harness support (mock ISBN service wiring), not behavior weakening.
- Verified commands (fresh full run at closeout): `npm run typecheck` pass; `npm run lint` pass; `npm test` 35/35 unit tests pass (10 pre-existing + 25 new); `npm run build` pass; `npm run bdd` full suite 46/46 scenarios / 371/371 steps pass against a disposable database via a real browser.
- ADR candidates (not forced): SQLite lacks Prisma's insensitive filter mode, so catalog search matches in memory over DB-ordered rows; test-controlled mock ISBN service keyed by `ISBN_API_BASE_URL` with mode control and a query counter; ISBN-13 as the `Book` primary key. None recorded as accepted ADRs.
- Accepted gaps: passing scenarios prove the exercised examples, not exhaustive proof of all paths; byte-wise title ordering means "The …" sorts before "To …" within A→Z; external-service timeout value is an implementation detail.
- No Git mutations performed; the reviewer will commit after closeout.

<!--
Destination resolved per repo convention declared by the Story 01 change: docs/changes/<slug>/change.md.
Leave existing .feature files, tests, code, and contracts unchanged until approval and execution planning.
-->