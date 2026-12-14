---
workflow: sspc-change
status: completed
---
# Change: Story 04 — Quarter-Star Ratings & Community Reviews

> Approved behavioral proposal. Approval accepts the proposed behavior, not implementation authorization.

## Why

MyLibrary readers can browse a shared catalog (Story 02) and track books on their personal shelves (Story 03), but the community side of the product — telling others what you thought of a book — does not exist yet. Readers want to rate books with fine-grained precision (quarter-star, StoryGraph-style, `0.25`–`5.00`) and optionally attach a written review. Future readers benefit from seeing a book's community verdict — public average rating and rating count — while browsing `/catalog` cards and reading `/books/:isbn13`. Trust matters here: each reader gets exactly one voice per book (editable and deletable by its author only), and a reader who abandoned a book (`dnf`) should not be counted in the book's public rating summary.

## Desired outcome

- On `/books/:isbn13`, a signed-in user can rate the book at quarter-star precision (`0.25`, `0.50`, … `5.00`) and optionally include a written review in the same act.
- Each user can have at most one rating/review per book. They can edit their own rating and review, and delete their own rating/review, afterwards.
- Nobody can modify or delete anyone else's rating or review, in the UI or by attempting the operation directly.
- The book's public average rating and rating count are shown on `/books/:isbn13` and on `/catalog` book cards.
- Ratings by users whose shelf status for the book is `dnf` (Did Not Finish) are excluded from the public average and rating count.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none in this scope; repository-owned Change convention `docs/changes/<slug>/change.md` (declared by the Story 01 change and followed through Story 03).
- Current behavior (accepted): `features/sign-in.feature`, `features/app-shell.feature`, `features/route-protection.feature`, `features/health.feature`, `features/catalog-browsing.feature`, `features/book-detail.feature`, `features/add-book.feature`, `features/librarian-curation.feature`, `features/personal-shelves.feature`, `features/reading-progress.feature` — seeded-account sign-in and session persistence; catalog browsing/search/sort with bookmarkable state; book detail metadata with not-found state; add-by-ISBN with manual fallback; librarian-only edit/delete with confirmation and shelf-based deletion protection; private per-user shelves with `want-to-read`/`reading`/`finished`/`dnf` statuses; reading-progress logging with `dnf` stop/reason capture.
- Current behavior (observable current state): the book detail page shows metadata, shelf controls, progress, and notes only — no rating, review, or rating-summary affordances; catalog cards show title/author metadata only, no ratings; `prisma/schema.prisma` holds `User`, `Session`, `Book`, and `ShelfEntry` with no rating or review entities; Story 03 closeout explicitly deferred ratings, reviews, moderation, and goals to later stories.
- Evidence / gaps: `PRD.md` §1 (intended direction) names rating/reviewing, one-voice-per-book trust, review flagging/moderation, and the annual reading goal as reader/librarian capabilities delivered across sequenced stories; §2 pins the route set (`/books/:isbn13`, `/catalog`), seeded accounts, and the accessibility contract. No Pillar 1 records exist for ratings or reviews yet (expected — introduced here).

Paths below are relative to the app root. Proposed names are marked *(proposed)*.

## Proposed behavioral changes

### Add

- **Feature: Quarter-star ratings and community reviews** *(proposed)*
  - Story: *As a signed-in reader, I want to rate books from a quarter of a star up to five stars, in quarter-star steps, and optionally write a review, so that I can record my own verdict and contribute to the book's community picture.*
  - Rule: A signed-in user can rate a book at quarter-star precision — any multiple of `0.25` from `0.25` up to `5.00` — and optionally include a review with the rating.
  - Rule: A rating outside quarter-star precision (e.g. `3.3`), at or below `0`, or above `5.00` is refused, and the user's rating attempt fails without silently altering any existing rating.
  - Rule: Each user has at most one rating/review per book. A user who already rated a book instead edits their existing rating/review; a second independent rating/review for the same book is not possible.
  - Rule: A user can edit their own rating and/or review at any time, and the book's public average and rating count reflect the edit.
  - Rule: A user can delete their own rating/review, after a confirmation dialog, and the book's public average and rating count reflect the deletion.
  - Rule: A user cannot modify or delete another user's rating or review; any direct attempt is refused and the original rating/review is untouched.
  - Scenario (proposed): *Given* reader1 has rated a book 3.5 stars with a review, *when* reader1 edits the rating to 4.0 and rewrites the review, *then* the book page shows 4.0 stars and the updated review, and the public average reflects 4.0 instead of 3.5.
  - Scenario (proposed): *Given* reader1 has rated a book, *when* reader2 attempts to edit or delete that rating, *then* the attempt is refused and reader1's rating remains unchanged.
- **Rule: The community rating summary is shown with the book** *(proposed)*
  - Rule: The book's public average rating and rating count are visible on the book detail page `/books/:isbn13` and on the book's card in `/catalog`.
  - Rule: A book with no qualifying ratings shows a clear unrated state (no average displayed as if it were real), rather than a misleading number.
  - Scenario (proposed): *Given* two readers have rated a book 4.0 and 3.0, *when* any signed-in user opens the book page or sees its catalog card, *then* they see the average 3.5 and a rating count of 2.
- **Rule: Did Not Finish ratings do not count in the public summary** *(proposed)*
  - Rule: A rating by a user whose current shelf status for the book is `dnf` is excluded from the book's public average and rating count; the rating itself remains visible as that reader's personal entry.
  - Rule: Exclusion follows current shelf status: moving a book to `dnf` removes its rating from the summary, and moving off `dnf` lets the existing rating count again, without the reader re-rating.
  - Scenario (proposed): *Given* reader1 rated a book 5.0 and reader2 rated it 3.0, *when* reader1's shelf status for the book becomes `dnf`, *then* the book's public average becomes 3.0 with a count of 1 for everyone, while reader1 still sees their own 5.0.

### Modify

- **Feature: Book detail page** (`features/book-detail.feature`): the page additionally presents the rating/review controls (rate, optional review, edit, delete) and the public rating summary for the book; its metadata and not-found guarantees are unchanged.
- **Feature: Browsing the shared catalog** (`features/catalog-browsing.feature`): catalog book cards additionally show the public average rating and rating count (or an unrated state); browsing, searching, sorting, and bookmarkable-state guarantees are unchanged.

### Remove

- None. No accepted behavior is retired by this Change.

### Preserve

- Story 01 guarantees remain: seeded-account sign-in, session persistence, shell identity/role display, route guarding with 404/403/401 states.
- Story 02 guarantees remain: catalog browsing/search/sort with bookmarkable state, book metadata, the book-not-found state, add-by-ISBN with external-lookup and manual fallback, and librarian-only edit/delete with confirmation.
- Story 03 guarantees remain: strictly private shelves with the four statuses, progress logging rules, `dnf` stop/reason capture, shelf-entry removal with confirmation, and librarian deletion protection while a book is shelved.
- Rating and review controls follow Story 03's error semantics: 401 for unauthenticated attempts and refusal (not silent success) when one user targets another's rating/review.
- The pinned external contract (`PRD.md` §2): seeded accounts, `GET /health`, seeded catalog baseline, top-level route set, and the accessibility contract — the new controls are labeled and semantic, and rating/review deletion goes through a confirmation dialog.

## Constraints and non-goals

- Constraints: Rating/review authoring is available only to signed-in users of the seeded local accounts; one rating/review per user per book; only the author can edit or delete; destructive actions keep confirmation dialogs and accessible semantics per `PRD.md` §2. Ratings by `dnf` readers stay excluded from the public summary as long as that status holds.
- Out of scope: flagging/reporting reviews and librarian review moderation *(PRD reader/librarian capability, later story)*, `/my-library` ratings/reviews experience, annual reading goals, review sorting or pagination, following/messaging, public signup, OAuth, e-books, file uploads, CSV import; architecture, schema, and styling decisions.

## Open questions and assumptions

- Questions / conflicts: none outstanding; the three decisions below resolve them.
- Decisions (resolved by reviewer at approval):
  1. **Standalone reviews — allowed:** a text-only review is allowed without a numeric rating; it appears in community reviews without changing the public rating count or average. When a numeric rating is provided it must be strictly a multiple of `0.25` from `0.25` through `5.00` inclusive; the server rejects `0`, negatives, `3.3`, `5.25`, etc. without altering saved data.
  2. **Deletion — one unit, confirmed:** deleting removes the rating/review as one unit and requires a confirmation dialog; readers cannot edit or delete others' reviews (403).
  3. **Dynamic DNF exclusion — confirmed:** switching a rated book `finished` → `dnf` immediately excludes that rating from public summaries on both `/books/:isbn13` and `/catalog`; `dnf` → `finished` restores it. With zero qualifying ratings, show a clear unrated / "No ratings yet" state — never `0.00` or `NaN`.
- Assumptions (carried from the draft; decisions above do not alter them):
  - DNF exclusion is driven by current shelf status, not by when the rating was cast, and a `dnf` reader's own view of their rating is unaffected.
  - A user without a shelf entry for a book can still rate and review it (rating is independent of shelving).
  - Librarians are readers for rating purposes and behave like any other user here.
  - Editing a rating preserves the user's review unless the reviewer edits it in the same act.
  - An invalid rating attempt never changes the existing rating (all-or-nothing per submission).
- Baseline gaps: no rating or review Pillar 1 records exist yet (expected — introduced here); exact UI affordances (star widget interaction, review display ordering) are unpinned and left to acceptance wording in the executed change.

## Review / approval

Approved by the reviewer with the three decisions above: "Approved — please mark the change as approved, create the implementation brief, implement Story 04, and add/verify the BDD behaviors. Run typecheck, lint, unit tests, build, and BDD verification before reporting back. Hold before change-close and do not commit to git."

Approval accepts this behavioral proposal and authorizes implementation and verification within this session's scope; it does not authorize Git operations, deployment, or service activation beyond the implementation invocation.

UAT (2026-12-14): passed 29/29 on the first pass (reviewer-reported).

## Closeout

- Date: 2026-12-14 — Outcome: **completed** (UAT passed before closeout).
- Behavioral records: `features/community-reviews.feature` (new with this Change, 12 scenarios / 87 steps) plus append-only steps in `features/step_definitions/steps.ts` (+168/−0); every Add delta is reflected, and both Modify deltas (book-detail rating/review UI; catalog-card rating summary) are exercised by the new scenarios while their existing files stay untouched. No Remove deltas.
- Scenario-diff audit: passed — all ten pre-existing `.feature` files are content-identical (zero diff); existing test assertions (`server/auth.test.ts`, `server/books.test.ts`, `server/health.test.ts`, `server/isbn.test.ts`) have zero diff. One implementation note: a catalog-card assertion was scoped to the specific book's card (`I see the card rating for "<title>" as …`) to avoid a strict-mode locator collision during catalog re-render; no product behavior and no existing step was altered.
- Verified commands (fresh full runs at implementation): `npm run typecheck` pass; `npm run lint` pass; `npm test` 62/62 unit tests pass (49 pre-existing + 13 new in `server/reviews.test.ts`); `npm run build` pass; `npm run bdd` full suite 70/70 scenarios / 774/774 steps pass twice in a row against a disposable database via a real browser.
- ADR candidates (not forced): `Review` unique per (user, isbn13) with upsert semantics as the structural one-voice boundary; DNF exclusion computed dynamically from current `ShelfEntry` status rather than snapshotted on the rating; quarter-multiple rating validation as a server-side pure function (`isValidQuarterRating`) shared by validation tests. None recorded as accepted ADRs.
- Accepted gaps: passing scenarios prove the exercised examples, not exhaustive proof of all paths; average display rounding (underlying average exact) and review ordering are unpinned implementation details; ownership-checked `/:reviewId` routes are exercised by unit tests and one direct-attempt scenario, not exhaustively at the browser boundary.
- No Git mutations performed; the reviewer will commit after closeout.

<!--
Destination: repo convention docs/changes/<slug>/change.md as declared by the Story 01 change and
followed by Stories 02–03. No .feature files, tests, code, contracts, or databases changed by this draft.
-->
