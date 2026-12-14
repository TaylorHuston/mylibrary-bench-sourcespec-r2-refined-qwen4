# Implementation Brief: Story 04 — Quarter-Star Ratings & Community Reviews

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-04-quarter-star-ratings-and-community-reviews/change.md` — **approved** (decisions recorded: standalone text-only reviews allowed and excluded from rating count/average; ratings strictly multiples of 0.25 from 0.25 to 5.00 inclusive, server-rejected otherwise without altering saved data; deletion removes rating/review as one unit behind a confirmation dialog, others' reviews are 403-protected; DNF exclusion is dynamic in both directions; zero qualifying ratings shows a clear "No ratings yet" state, never 0.00/NaN).
- App(s) / repositories: MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), standalone run.
- Goal and preserved guarantees: per-user rating (optional, quarter-star precision) + optional review text on `/books/:isbn13`, one record per user per book, author-only edit/delete, public average + count on the book page and catalog cards, `dnf`-shelf ratings excluded dynamically. All Story 01/02/03 guarantees preserved (auth semantics, catalog browsing/search/sort/bookmarkability, book detail metadata and not-found state, add-by-ISBN, librarian curation and deletion protection, shelf privacy and progress rules).
- Assessment baseline: working tree at `79284c1` (main, clean) reviewed 2026-12-14.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` | Only `User`/`Session`/`Book`/`ShelfEntry` exist; needs a `Review` entity (unique per user+isbn13) holding optional `rating` (Float, quarter multiples) and optional `text`, plus relations to `User` and `Book`. | source-confirmed (file read) |
| `server/reviews.ts` *(proposed)* | New router: `GET/PUT/DELETE /api/reviews/:isbn13` (list+summary, upsert own, delete own) plus ownership-checked `PUT/DELETE /api/reviews/:isbn13/:reviewId` for direct edit/delete attempts (403 when not the author, per approved decision). All behind `requireAuth`; 404 for unknown ISBNs, mirroring `server/shelves.ts` conventions. | proposed; follows `server/shelves.ts` patterns |
| `server/app.ts` `createApp` | Mounts routers; needs the reviews router mounted alongside `/api/auth`, `/api/books`, `/api/shelves`. | source-confirmed |
| `server/books.ts` `booksRouter.get("/")` and `get("/:isbn13")` | Catalog cards and book page must show the public average + count; the `BookDto` gains a per-book rating summary computed from qualifying (non-`dnf`) ratings. | source-confirmed |
| `src/book-types.ts` | Shared client types; `Book` gains the rating summary, new review DTO types. | source-confirmed |
| `src/BookDetailPage.tsx` | Renders metadata + shelf panel; gains the rating summary and the review panel, and should refresh reviews after a shelf-status change (DNF exclusion is dynamic). | source-confirmed |
| `src/ReviewPanel.tsx` *(proposed)* | Rating/review UI: quarter-star control (0.25–5.00), optional review text, edit of own entry, delete with confirmation dialog (pinned accessibility contract), community reviews list. | proposed |
| `src/CatalogPage.tsx` | Book cards gain the average + count (or "No ratings yet"). | source-confirmed |
| `features/community-reviews.feature` *(proposed)* | New Pillar 1 records for the Add deltas. | proposed |
| `features/book-detail.feature`, `features/catalog-browsing.feature` | Modified Features: existing scenarios stay content-identical; new acceptance wording lives in the new feature file to keep existing records untouched (the Modify delta is additive UI, and its scenarios are exercised in the new file). | source-confirmed |
| `features/step_definitions/steps.ts` | Append-only new step definitions; existing steps reused (manual entry, sign-in/out, open book page, shelf status set incl. dnf capture). | source-confirmed (append-only history in Stories 02/03 closeouts) |
| `server/reviews.test.ts` *(proposed)* | Unit tests for rating validation, one-per-user upsert, ownership 403, DNF-excluded summary, standalone reviews; mirrors `server/shelves.test.ts` (supertest + disposable DB). | proposed |

This is a starting hypothesis, not an exclusive list of permitted edits.

## Potential blast radius

- `BookDto` shape changes (additive field) — consumed by `src/CatalogPage.tsx`, `src/BookDetailPage.tsx`, and asserted in `server/books.test.ts` via `toMatchObject`/field-level checks; additive changes should keep those green, but the full unit suite must confirm.
- Review data is new; no existing readers/writers. Shelf entries are read (not written) by the summary computation — the `dnf` status semantic from Story 03 becomes load-bearing for rating summaries but its own behavior must not change.
- `Book` deletion path (`server/books.ts` `delete`) is untouched by this Change; reviews on a deleted book disappear with it only if a librarian deletes an unshelved book (existing guard behavior unchanged).
- Evidence stops at the browser/HTTP boundary; ISBN mock is test-only and implicated only via scratch-book creation in new scenarios.

## Technical constraints and decisions

- Constraints: rating validation is server-side and all-or-nothing (invalid attempts never alter the saved record); one record per user per book enforced structurally (unique user+isbn13); summary excludes any reviewer whose *current* shelf status is `dnf`; text-only reviews never enter the count/average; zero qualifying ratings renders a distinct unrated state; deletion behind a confirmation dialog; others' reviews return 403 on direct edit/delete attempts; all review endpoints 401 unauthenticated and 404 for unknown ISBNs (Story 01/03 error semantics).
- Accepted ADRs: none recorded (Stories 02/03 listed candidates as not accepted).
- Unresolved decisions: none material. Choices left free: exact route/DTO shape for reviews, star-widget affordance, review ordering, average display rounding (underlying average stays exact), and whether the id-suffixed ownership routes are needed (the approved 403 decision requires *some* way to address another user's review directly; the brief hypothesizes `/api/reviews/:isbn13/:reviewId`).

## Verification and reconciliation outcomes

- Behavior: new scenarios in `features/community-reviews.feature` for rate+review, edit, delete-with-confirmation, standalone review, one-per-user, invalid-rating rejection, cross-user 403, unrated state, DNF exclusion in both directions, and summary visibility on book page + catalog card. All pre-existing scenarios across the ten existing `.feature` files must pass unchanged (anti-test-weakening guardrail applies).
- Supporting verification: unit tests for the reviews endpoints alongside the existing suite; `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and the full `npm run bdd` suite.
- Pillar 1: new feature file must reflect the approved Change deltas; no existing scenario weakened or rewritten.
- Pillar 2: runtime-edges capture in `features/support/world.ts` records new endpoint edges automatically; no catalog refresh required.
- Evidence actually checked: full source read of server routers, client pages/components, schema, features, step definitions, and harness at baseline `79284c1`; no test runs performed for this brief.

## Unknowns and handoff

- Prisma client must be regenerated after the schema change before BDD (harness resets the DB with `--skip-generate`).
- UI affordance labels are unpinned; choose accessible, domain-language names and reuse them consistently in step definitions.
- `server/books.test.ts` assertions on the book DTO are field-level; an additive summary field should not break them, but any breakage is a signal to reconcile, not to weaken assertions.
- Material behavioral surprises return to the Change for human agreement; otherwise the implementer may proceed directly to implementation and BDD per the approval.
