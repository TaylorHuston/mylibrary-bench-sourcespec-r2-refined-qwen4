---
workflow: sspc-change
status: completed
---
# Change: Story 07 — Re-Reads & Multi-Completion Goals

> Approved behavioral proposal (2026-02-10, human review). Approval accepts the proposed behavior; it did not itself authorize implementation — see Review / approval.

## Why

Readers finish books and often return to them. Today a shelf entry is one record per
reader per book (`features/personal-shelves.feature`), so "reading it again" has nowhere
to live: starting a re-read would either overwrite the original finish record or force a
duplicate shelf state that does not exist. Past completions are invisible — the book page
shows catalog metadata, tags, and content warnings, but nothing about the reader's own
reading life with this book.

The Annual Reading Goal (Story 05) counts books "currently on the shelf as finished,"
which under a re-read model would let one book silently occupy one slot no matter how
many times it was finished, and would drop a prior year's completion once a re-read is
underway. Readers who reread should see every completed read counted toward the year it
was actually finished, without gaining a second public rating per book.

## Desired outcome

- A reader who has finished (or previously read) a book can **start a re-read**, choosing
  to have the re-read be in progress, finished, or did-not-finish — without losing the
  record of earlier reads of the same book.
- `/books/:isbn13` shows the signed-in reader their **personal read history** for that
  book: each read session with its outcome and when it was finished (or, for DNF, where it
  stopped and why). The history is private to the reader.
- A reader can **remove an individual read session** logged by mistake; earlier and later
  sessions are unaffected.
- The Annual Reading Goal counts **every completed read toward the year it was finished** —
  including a re-read of the same book in the same year (counted again) and in a different
  year (counted once per year finished).
- A reader still holds exactly **one public rating and review per book**; re-reads never
  create additional rating opportunities or change the community average.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none; repository-owned Change convention `docs/changes/<slug>/change.md` (declared by Story 01, followed through Story 06; completed changes archived under `docs/changes/archive/`).
- Current behavior (accepted):
  - `features/personal-shelves.feature` — one private shelf entry per reader per book; add/remove with confirmation; strict per-user privacy.
  - `features/reading-progress.feature` — progress logged in pages or percent only while `reading`; finishing records the finish date; DNF captures stopping point and reason with draft-preserving validation.
  - `features/my-library.feature` — "The reader keeps a personal annual reading goal per calendar year": only books **currently on the shelf as finished** with a finish date inside the year count; moving a finished book to DNF or removing it decrements; target must be a whole number ≥ 1; goals are per year and private.
  - `features/community-reviews.feature` — "Each reader keeps one rating and review per book, editable and deletable"; the DNF exclusion from public averages follows current shelf status.
  - `features/book-detail.feature` — the book page shows catalog metadata, the reader's tags, and shared content warnings; nothing about the reader's own reading history.
- Evidence / gaps: `PRD.md` §1 names the annual reading goal and personal shelf (intended direction). No Pillar 1 records exist yet for re-reads or read history (expected — introduced here). Current data model (observable current state, not a design constraint): one shelf record per reader/book with a single status and `finishedAt`, and one review per reader/book — no multi-session structure exists yet.

## Proposed behavioral changes

### Add

- **Feature: Re-reads and personal read history** *(proposed)*
  - Story: *As a reader who loves a book, I want to read it again and keep my history of every time I read it, so that my past reads survive my next read.*
  - Rule: A reader may start a re-read of a book they have read before, making the new read in progress, finished, or did-not-finish. Starting a re-read never erases or rewrites earlier read records.
  - Rule: Each read of a book is a separate read session in the reader's personal read history, recorded with its outcome — for a finished session, when it was finished; for a DNF session, where it stopped and why; for an in-progress session, its logged progress.
  - Rule: `/books/:isbn13` shows the signed-in reader their private read history for that book, one entry per read session. Another reader sees no part of it.
  - Rule: A reader can remove an individual read session (e.g. logged by mistake), with the same destructive-action guardrail pattern as existing shelf removal (confirmation before effect). Removing one session leaves all other sessions untouched.
  - Scenario (proposed): *Given* reader1 finished a book in 2025, *when* reader1 starts a re-read and finishes it in 2026, *then* reader1's read history for the book shows two finished reads (2025 and 2026), and both remain visible while the re-read is in progress.

### Modify

- `features/my-library.feature` — Rule: *The reader keeps a personal annual reading goal per calendar year*: current outcome counts books **currently on the shelf as finished** with a finish date in the year → proposed outcome counts **completed read sessions** whose finish date falls in the year, regardless of the book's current shelf status. A re-read finished in the same year increments the count again (the same book may contribute multiple counts in one year); a re-read finished in a different year increments that year's count.
- `features/my-library.feature` — Scenario: *Giving up on a finished book lowers the goal progress*: current outcome (moving the book to DNF decrements) → proposed outcome applies to the **session being abandoned**: abandoning the only session of a finished book still decrements that year, but abandoning a re-read session leaves earlier completed reads counted in their own years.
- `features/personal-shelves.feature` — shelf status semantics: a book's **current** shelf status reflects its **latest (active) read session**; earlier sessions are history, not separate shelf rows. Adding a book to the shelf and setting a status behave as today (that becomes the first, or a subsequent, session).

### Remove

- None retired outright. The retired element is the goal rule's derivation from *current* shelf status rather than from recorded completions; the user-visible consequence is only what the Modify entries describe (a prior year's completed read stays counted while a re-read is underway).

### Preserve

- One rating and review per reader per book, editable and deletable (`features/community-reviews.feature`): re-reads grant no additional rating; the community average, review deletion, and unauthorized-edit refusal are unchanged.
- The DNF public-rating exclusion still follows the reader's **current** shelf status (`features/community-reviews.feature`): abandoning the book removes its rating from the public summary; returning restores it.
- Progress may be logged only while the book is on the shelf as reading; DNF capture asks stopping point and reason and preserves drafts; goal targets must be whole numbers ≥ 1; goals and read history are private per reader; goal years are kept separately (`features/reading-progress.feature`, `features/my-library.feature`).
- My Library page behaviors — filtering, search, sort, bookmarkable address — continue to work over the reader's books.

## Constraints and non-goals

- Constraints:
  - Existing readers' saved data must survive: a reader's current shelf state (status, progress, finish/DNF details) is preserved as their existing read history; nobody loses records this Change introduces.
  - Read history is private to its reader; it must not leak into any public surface (community ratings, reviews, catalog).
  - The public one-rating-per-reader-per-book guarantee is non-negotiable in this Change.
- Out of scope:
  - A reading-stats page (`/my-library/stats`) or any cross-book analytics.
  - Limits on the number of re-reads, read duration, or start dates.
  - Changing rating, review, or content-warning behavior beyond confirming they are untouched.
  - Any implementation plan, schema design, or migration approach.

## Open questions and assumptions

- Questions / conflicts:
  1. When a re-read is started on a previously finished book, does the book's current shelf status move from *finished* to *reading* (latest session governs)? Assumed **yes**; the request's "start a re-read (in progress…)" implies it.
  2. If the book is removed from the shelf entirely, does its whole read history go with it (matching the existing rule that tags die with the shelf entry)? Assumed **yes** — otherwise shelf removal leaves orphaned private history.
  3. Can a reader re-read a book whose only prior session is DNF or in progress, or only books with a prior finished read? The request says "re-reads of books they've already finished"; the DNF story line "I will try again someday" hints DNF retry is also wanted. Assumed: any prior session makes re-reading possible.
  4. Removing an individual read session — does the goal count for that session's finish year decrease immediately? Assumed **yes**, symmetric with the modified abandon behavior.
  5. Does My Library show one row per book (current status of the active session), not one row per session? Assumed **yes**; the full history lives on the book page.
- Assumptions: the labels above are proposed behavior, not accepted; session removal uses the existing confirmation guardrail pattern by analogy, not a new interaction design.
- Baseline gaps: no Pillar 1 records for read history exist (expected for a new capability); the current single-session data model is cited only as evidence of the gap, not as a constraint on the proposal.

## Review / approval

Approved by the human reviewer with the following resolutions to the open questions:

1. **Starting a re-read:** confirmed — the main shelf form keeps the ability to edit/correct the current read (including finished → DNF, so the Story 04/05 correction scenarios keep working), while **Start Re-Read** appends a new read session (in progress, finished, or DNF — DNF re-reads still require stopping point and a non-empty reason, enforced server-side) without overwriting earlier finishes.
2. **Shelf removal:** confirmed — removing a book from the shelf clears that reader's shelf entry and its read history; while a book is referenced by any reader's shelf entry or read session, librarian deletion stays blocked (409).
3. **DNF-only books:** Story 07 covers re-reading *finished* books; revisiting DNF-only books arrives in a later story.
4. **Session removal:** confirmed — deleting a single finished read session immediately recalculates that year's Annual Reading Goal progress.
5. **My Library rows:** confirmed — one row per book on `/my-library`; no duplicate rows for re-read books.

The reviewer authorized implementation, BDD behavior updates, and verification (typecheck, lint, unit tests, build, BDD) in the same approval, and directed that the change must not be closed out (`sspc-change-close`) and must not be committed to Git without further instruction.

Two UAT amendments were approved and verified with the reviewer during user acceptance testing: (a) finishing a read — on the shelf or on a re-read — offers a completion-date choice, blank recording today, and the goal counts each completed read toward its completion date's calendar year; (b) a retained finished read keeps the reader's public rating eligible even when a later re-read is abandoned. UAT passed cleanly (40/40 acceptance tests green), and the reviewer subsequently instructed closeout (without Git commit).

## Closeout

- Date: 2026-12-14 — Outcome: **completed** (UAT passed before closeout: 40/40 acceptance tests, including both UAT amendments above).
- Behavioral records: `features/re-reads.feature` (new — 14 scenarios across 7 rules: re-read outcomes without erasing history, per-year completion counting, individual read removal with confirmation, per-reader privacy, one-rating/one-row preservation, completion-date recording, retained-finish rating eligibility after an abandoned re-read); `features/my-library.feature` (goal rule reworded from currently-finished-shelf derivation to completed-read-session derivation, per the approved Modify delta — no scenario weakened or removed); `features/personal-shelves.feature` (latest-session shelf-status semantics, per the approved Modify delta — additive rule text only); `features/community-reviews.feature` (additive note that a retained finished read keeps rating eligibility — no scenario changed); plus append-only Story 07 steps in `features/step_definitions/steps.ts` and new `server/story07.test.ts` (24 tests).
- Scenario-diff audit: passed — no existing scenario was weakened, narrowed, or deleted. `git diff` on existing `.feature` files shows only the two approved Modify deltas and the UAT-amendment note (additive text); scenario counts unchanged in `my-library.feature` (24), `personal-shelves.feature` (4), `community-reviews.feature` (9). Existing test assertions in `server/library.test.ts` were rewritten only within the approved Modify delta (goal now counts read sessions rather than current shelf status); all other test files have zero diff. The shared "set shelf status to finished" step was extended (not weakened) to submit the completion-date capture with a blank date, preserving today's behavior.
- Verified commands (fresh full run at closeout): `npm run typecheck` pass; `npm run lint` pass; `npm test` 108/108 unit tests pass (9 files, incl. 24 new in `server/story07.test.ts`); `npm run build` pass; `npm run bdd` full suite 129/129 scenarios / 1725/1725 steps pass against a disposable database via a real browser.
- Working-tree sanity: `git status` shows only this Change's intended source, feature, test, and doc changes plus the untracked Change folder; scratch databases under `.data/` are gitignored; no unintended scratch files.
- ADR candidates (not forced): the `ReadSession` table as an append-only history whose latest row is mirrored by `ShelfEntry` (shelf status = active session, history erased on shelf removal via the reviewer-confirmed lifecycle), and goal progress derived from completed read sessions' `finishedAt` years rather than current shelf status. None recorded as accepted ADRs.
- Accepted gaps: none declared at closeout.
- No Git mutations performed; the reviewer will commit after closeout.
