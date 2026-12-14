---
workflow: sspc-change
status: completed
---
# Change: Story 05 — Personal Library & Annual Reading Goal

> Approved behavioral proposal. Approval accepts the proposed behavior, not implementation authorization.

## Why

Readers can already browse the shared catalog (Story 02), keep a private shelf with statuses, progress, and DNF capture (Story 03), and rate books at quarter-star precision (Story 04) — but all of that personal data only exists one book page at a time. There is no place to see *my* books at a glance: what I'm reading, what I finished, where I gave up, and what I thought of each one. `/my-library` is currently a placeholder ("Browsing your shelves and reading stats arrive in a later story").

Beyond a personal shelf view, the PRD names an annual reading goal as a core reader capability (`PRD.md` §1). Readers who track reading volume want to pick a year, commit to a finish-count target, and see live progress against it — counted only by books actually finished, so abandoned or in-progress books never inflate the number.

## Desired outcome

- On `/my-library`, a signed-in reader sees their own shelf entries in a dedicated view, each showing its reading status, its progress (or DNF stopping point/reason details), and their personal rating for that book.
- The reader can filter the view by reading status and search it by title or author, with the chosen view captured in a bookmarkable address that revisits the same result set.
- The reader can sort the view, including by title, by recently updated, and by rating.
- On `/my-library`, the reader can set a personal Annual Reading Goal: pick a calendar year, set a target number of books to finish, and see their progress toward that target for the selected year.
- Only books currently `finished` with a finish date inside the selected calendar year count toward the goal; `dnf`, `reading`, and `want-to-read` entries do not.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none in this scope; repository-owned Change convention `docs/changes/<slug>/change.md` (declared by the Story 01 change and followed through Story 04).
- Current behavior (accepted):
  - `features/personal-shelves.feature` — private per-user shelf with `want-to-read`/`reading`/`finished`/`dnf` statuses; add/remove with confirmation; strict per-user privacy; unauthorized shelf requests refused.
  - `features/reading-progress.feature` — progress logging in pages or percent only while `reading`; finish records the finished date; `dnf` captures stopping point and reason with draft-preserving validation.
  - `features/route-protection.feature` — `/my-library` requires a signed-in visitor (signed-out opens redirect to sign in); unknown pages and role-mismatched views show clear states.
  - Story 04 accepted behavior (`docs/changes/archive/story-04-quarter-star-ratings-and-community-reviews/change.md`): quarter-star personal ratings with one rating/review per book; public average excludes `dnf` users' ratings.
  - `features/catalog-browsing.feature` — the established bookmarkable-state pattern (search/sort/pagination captured in the address), which this Change extends to the personal view by analogy.
- Current behavior (observable current state): `src/pages.tsx` renders `MyLibraryPage` as a static placeholder under the protected route and the "My Library" nav link; `prisma/schema.prisma` already stores `ShelfEntry.status/progressPages/progressPercent/finishedAt/stoppedAt/stoppedReason` and `Review.rating`, so the personal data this Change displays largely exists without new capture flows.
- Evidence / gaps: `PRD.md` §1 names the annual reading goal (intended direction); §2 pins `/my-library` as a top-level route and the accessibility contract. No Pillar 1 records exist yet for a personal library page or a reading goal (expected — introduced here).

Paths below are relative to the app root. Proposed names are marked *(proposed)*.

## Proposed behavioral changes

### Add

- **Feature: Personal library page** *(proposed; `features/my-library.feature`)*
  - Story: *As a signed-in reader, I want one page showing my own books with their status, progress or DNF details, and my personal rating, so that I can see my reading life at a glance.*
  - Rule: The signed-in reader sees their own shelf entries at `/my-library`, each showing its reading status; books `reading` show progress, books `dnf` show the DNF stopping point and reason, and entries with a personal rating show that rating.
  - Rule: The reader can filter the list by reading status (all / want-to-read / reading / finished / did-not-finish).
  - Rule: The reader can search the list by title or author; a search with no matches shows a clear empty-result state rather than an error.
  - Rule: The reader can sort the list, including by title, by recently updated, and by rating; books without a rating sort predictably (not ahead of rated ones) when sorting by rating.
  - Rule: The current filter, search, and sort selection are captured in a bookmarkable address that revisits the same view; an unrecognized or malformed view selection falls back to the default view rather than failing.
  - Scenario (proposed): *Given* reader1 has books on shelves in every status, *when* reader1 opens `/my-library` and filters by "finished", *then* only reader1's finished books are shown, with finish information, and reader2 opening the same address sees none of reader1's books.*
  - Scenario (proposed): *Given* reader1 set the view to finished-status filter, *when* reader1 bookmarks or reopens that address, *then* the list again shows only finished books.*
- **Rule: Personal Annual Reading Goal** *(proposed; new Rule in the personal library Feature, shown on `/my-library`)*
  - Rule: The reader can select a calendar year (defaulting to the current calendar year) and set a target number of books to finish in that year, and sees their progress toward the target (books finished vs. target) for the selected year.
  - Rule: Goals are kept per calendar year; each year may have its own target. Changing the selected year shows that year's goal and progress; the target applies to the selected year.
  - Rule: Only books currently on the shelf as `finished` with a finish date inside the selected calendar year count toward the goal; `dnf` and unfinished (`want-to-read`, `reading`) entries do not. Moving a finished book to `dnf` or removing it from the shelf immediately decrements the count for that year.
  - Rule: A goal target must be a whole number of books at least 1; a value of `0`, negative, or fractional is refused with a clear validation message, leaving the reader's previous goal for that year unchanged.
  - Rule: A reader cannot view or change another reader's goal; any attempt is refused and the other reader's goal is untouched.
  - Scenario (proposed): *Given* reader1 finished two books in 2025 and set a 2025 target of 4, *when* reader1 opens the goal on `/my-library` for 2025, *then* progress shows 2 of 4.*
  - Scenario (proposed): *Given* reader1 set a 2025 target, *when* one of reader1's 2025-finished books is moved to `dnf` and another `reading` book is finished in 2025, *then* the 2025 progress count reflects those changes (the dnf book no longer counts; the newly finished one does).*

### Modify

None identified. `/my-library` moves from placeholder to real content, but that is captured as the Add above; the route-protection and app-shell guarantees it sits inside are unchanged.

### Remove

None identified.

### Preserve

- Shelf privacy (Story 03): the personal library shows only the signed-in user's entries; one reader's library and goal are never visible to another, and the page remains behind sign-in (`features/route-protection.feature` redirect guarantee).
- Shelf/progress/`dnf` capture semantics and their validation guarantees (`features/personal-shelves.feature`, `features/reading-progress.feature`) are unchanged — this Change displays existing data, it does not alter how it is captured.
- Rating semantics from Story 04 (one rating per book, quarter-star precision, edit/delete by author only) are unchanged; the personal library shows the reader's own rating as recorded.
- The catalog's search/sort/bookmarkable guarantees (`features/catalog-browsing.feature`) remain exactly as accepted; this Change reuses the pattern on a different page without altering it.

## Constraints and non-goals

- Constraints: `/my-library` remains a protected route per the PRD §2 route contract; page must use accessible semantic HTML with labeled controls per PRD §2.6; goal progress is derived from finish dates already recorded, so existing finished entries should count immediately after release without re-capture.
- Out of scope: `/my-library/stats` deeper reading statistics (later story per the route contract), moderation page content, reading-goal history/reports across years, streaks or badges, reminders, and any change to how shelf status, progress, `dnf`, or ratings are captured.

## Open questions and assumptions

- Questions / conflicts: all three raised at draft time were resolved by the reviewer at approval (see Review / approval below):
  - Goal shape: **resolved** — a goal per calendar year (defaulting to the current year), target a whole number ≥ 1, rejected server-side otherwise with the previous goal preserved; finished→dnf or removal decrements the count immediately; goals are private per user.
  - Default sort: **resolved** — title A-to-Z (matching the catalog), with clear empty-shelf and empty-filter states.
  - Personal rating on `dnf` books: **resolved** — shown as recorded on the private view; DNF exclusion applies only to public averages.
- Assumptions:
  - "Recently updated" means most-recently-updated shelf entry first (any status change or edit counts as an update).
  - When sorting by rating, unrated entries sort after rated ones; direction (highest-first) is the natural reading of a rating sort.
- Baseline gaps: no Pillar 1 records for the personal library page or the goal exist yet (expected — introduced here); exact UI affordances (card vs. row layout, pagination of the personal list) are unpinned and left to acceptance wording in the executed change.

## Review / approval

Approved by the reviewer with the three decisions recorded above: "Approved — please mark the change as approved, create the implementation brief, implement Story 05, and add/verify the BDD behaviors. Run typecheck, lint, unit tests, build, and BDD verification before reporting back. Hold before change-close and do not commit to git."

Approval accepts this behavioral proposal and authorizes implementation and verification within this session's scope; it does not authorize Git operations, deployment, or service activation beyond the planning invocation.

UAT (reviewer-reported): passed 32/32 on the first pass.

## Closeout

- Date: 2026-12-14 — Outcome: **completed** (UAT passed before closeout).
- Behavioral records: `features/my-library.feature` (new with this Change, 21 scenarios across 6 rules — view content, privacy, status filter, search, sorts, bookmarkable state + fallback, goal set/progress, finished-only counting, dnf/removal decrement, invalid-target refusal, per-year goals, cross-user goal isolation), plus append-only steps in `features/step_definitions/steps.ts` (+288/−0) and `features/support/world.ts` (+4/−0); every Add delta is reflected, and both no-op categories (Modify/Remove) required no record changes.
- Scenario-diff audit: passed — pre-existing `.feature` files have zero diff; existing test assertions (`server/auth.test.ts`, `server/books.test.ts`, `server/health.test.ts`, `server/shelves.test.ts`, `server/reviews.test.ts`, `server/isbn.test.ts`) have zero diff; `steps.ts` and `world.ts` changes are purely additive.
- Verified commands (fresh full run at closeout): `npm run typecheck` pass; `npm run lint` pass; `npm test` 70/70 unit tests pass (56 pre-existing + 14 new in `server/library.test.ts`); `npm run build` pass; `npm run bdd` full suite 91/91 scenarios / 1100/1100 steps pass against a disposable database via a real browser.
- ADR candidates (not forced): `ReadingGoal` unique per (user, year) with per-user-scoped queries as the structural privacy boundary, matching the Story 03/04 pattern; goal progress derived from currently-`FINISHED` entries with `finishedAt` inside the year (so `finished → dnf` or removal decrements the count without extra machinery); personal rating displayed as recorded on the private view while DNF exclusion remains scoped to public averages. None recorded as accepted ADRs.
- Accepted gaps: passing scenarios prove the exercised examples, not exhaustive proof of all paths; goal-year selection UI affordances (input vs. picker) and library row layout are unpinned display details; the `2.5`/`0`/`-2` invalid-target Examples cover the refusal boundary but not every malformed payload shape.
- No Git mutations performed; the reviewer will commit after closeout.

<!--
Destination: repo convention docs/changes/<slug>/change.md as declared by the Story 01 change and
followed by Stories 02-04. No .feature files, tests, code, contracts, or databases changed by this draft.
-->