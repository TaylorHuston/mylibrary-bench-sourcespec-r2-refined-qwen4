---
workflow: sspc-change
status: completed
---
# Change: Story 08 — Review Flagging & Librarian Moderation

> Approved behavioral proposal (human review, this conversation). Approval accepts the proposed behavior and authorizes implementation, BDD behavior updates, and verification; it does not authorize Git commits or change closeout (reviewer will instruct separately).

## Why

Community reviews are public and permanent, but today the only way to deal with a review
that violates community guidelines is for a librarian to hunt it down and delete the whole
book. Readers who spot an abusive, off-topic, or guideline-violating review have no way to
report it. `PRD.md` §1 already names "flag inappropriate community reviews" as a reader
capability and pins `/moderation` in the route contract, and the app shell and route
protection already carry librarian-only moderation scenarios — but `ModerationPage` is a
placeholder ("Flagged-review moderation arrives in a later story"). Readers benefit from a
safe reporting path; librarians benefit from a queue that tells them exactly what needs
attention instead of searching for it.

## Desired outcome

- A signed-in user on `/books/:isbn13` can **flag another reader's community review** with
  a reason when they believe it violates community guidelines.
- Librarians get a moderation queue at `/moderation` (the nav link already exists for
  librarians) listing **open flags**. For each, a librarian can either:
  - **dismiss the flag** — the review is unaffected and stays fully public, or
  - **hide the review with a reason**.
- When a review is hidden:
  - other readers no longer see its content,
  - its rating no longer counts toward the book's public rating summary (book page and
    catalog cards), and
  - the review's **author sees a clear notice** that their review was hidden by moderation.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none; repository-owned Change convention `docs/changes/<slug>/change.md` (declared by Story 01, followed through Story 07; completed changes archived under `docs/changes/archive/`).
- Current behavior (accepted):
  - `features/community-reviews.feature` — "Each reader keeps one rating and review per book, editable and deletable"; "The community rating shows on the book page and the catalog cards"; "A did-not-finish reader's rating does not count in the community picture" (exclusion follows current shelf status, restoring on return).
  - `features/app-shell.feature` — Scenario: *A librarian additionally sees the moderation link* (nav shows the moderation link for librarians only).
  - `features/route-protection.feature` — Scenarios: *A reader opening the moderation page sees an unauthorized state* and *A librarian opening the moderation page sees the moderation page*.
  - `features/librarian-curation.feature` — librarian-only controls pattern: readers never see curation controls; direct reader attempts are refused as not authorized.
- Evidence / gaps: `PRD.md` §1 names review flagging and librarian moderation of flagged reviews (intended direction) and pins `/moderation` in the route contract. The moderation page is a placeholder today, and no Pillar 1 records exist yet for flags or hiding (expected — introduced here). No code blast-radius or schema analysis was performed for this proposal.

Paths below are relative to the named app unless qualified. New names are marked proposed.

## Proposed behavioral changes

### Add

- **Feature: Review flagging and librarian moderation** *(proposed)*
  - Story: *As a reader, I want to report a review that violates community guidelines, so that a librarian can decide what to do about it. As a librarian, I want a queue of flagged reviews, so that I can dismiss false alarms or hide violations with a recorded reason.*
  - Rule: A signed-in reader can flag **another reader's** review on `/books/:isbn13`, supplying a reason. Flagging never alters or hides the review — it stays fully public and its rating keeps counting until a librarian acts. A reader cannot flag their own review *(assumption — see Open questions)*.
  - Rule: `/moderation` shows librarians a queue of **open flags**: each open flag identifies the flagged review (and its book), the reader who raised it, and the reason given. Readers never see the queue, and a reader's direct attempts to reach it are refused as not authorized (already covered by `features/route-protection.feature`).
  - Rule: A librarian **dismisses a flag**: the flag is closed, the review is untouched, and its rating keeps counting.
  - Rule: A librarian **hides a review with a reason**: the reason is recorded with the action.
  - Rule: While a review is hidden, **no reader other than its author sees its content**, and its rating is **excluded from the community rating summary** on the book page and catalog cards — a book whose only review is hidden shows the same public state as a book nobody has rated ("No ratings yet").
  - Rule: The **author of a hidden review sees a clear notice** on the book page that their review was hidden by moderation *(assumption — whether the moderation reason is shown to the author is an open question)*.
  - Scenario (proposed): *Given* reader1's review on a book is hidden by a librarian, *when* reader2 opens the book page, *then* reader2 does not see the review's content and the review's rating does not appear in the community rating; *when* reader1 opens the book page, *then* reader1 sees a notice that their review was hidden by moderation.

### Modify

- `features/community-reviews.feature` — Rule: *The community rating shows on the book page and the catalog cards*: current outcome counts every eligible rating → proposed outcome additionally **excludes ratings of reviews hidden by moderation**, independent of shelf status. A hidden review's rating rejoining the summary depends on the open question below.

### Remove

- None. No existing behavior is retired; the placeholder text "Flagged-review moderation arrives in a later story" is superseded by the real queue, which is a fulfillment rather than a removal.

### Preserve

- One rating and review per reader per book, editable and deletable; nobody can change another reader's record (`features/community-reviews.feature`).
- The did-not-finish exclusion still follows the reader's **current** shelf status, and a retained finished read keeps rating eligibility (`features/community-reviews.feature`, Story 07 amendment). Moderation hiding is an **additional, independent** exclusion mechanism, not a replacement for shelf-status logic.
- A review without a rating stands on its own and leaves the rating picture untouched (`features/community-reviews.feature`).
- Librarian-only curation controls with refusal of direct reader attempts (`features/librarian-curation.feature`).
- The nav moderation link for librarians only, and the reader/librarian unauthorized-vs-allowed moderation-page states (`features/app-shell.feature`, `features/route-protection.feature`).
- The public rating contract on catalog cards and the book page for all other books ("X from N ratings", "No ratings yet").

## Constraints and non-goals

- Constraints:
  - Existing readers' saved data must survive: no reader loses a review or rating; hiding is a visibility/counting state, not deletion.
  - Flags are internal moderation material: the flagging reader is not exposed to other readers, and the author is not shown who flagged them *(assumption)*.
  - The one-review-per-reader-per-book guarantee is non-negotiable in this Change.
- Out of scope:
  - Any reader-facing appeal or "unhide" flow (see Open questions before assuming one exists).
  - Content-warning behavior changes (`features/content-warnings.feature` untouched).
  - Book-level curation (metadata, deletion) beyond confirming it is untouched.
  - Implementation plan, schema design, or API shape.

## Open questions and assumptions

- Questions / conflicts:
  1. **Reversibility of hiding:** the request lists only dismiss or hide. Is a hidden review permanently out of public view for this Story, or can a librarian later un-hide it? Assumed **permanently hidden unless a later story adds un-hiding** — please confirm, since it changes whether "hidden" needs an exit.
  2. **Author visibility of the reason:** does the author see only "your review was hidden by moderation," or also the librarian's recorded reason? Assumed **notice only, without the reason** (the reason is the librarian's record).
  3. **Multiple flags on one review:** can several readers flag the same review (queue shows one entry per flag or per review)? If the review is hidden, do its remaining open flags close? Assumed: several readers may flag; hiding closes all of the review's flags.
  4. **Self-flagging and duplicate flags:** a reader cannot flag their own review (directly implied by "another reader's review") and one reader raises at most one open flag per review? Assumed **yes** to both.
  5. **Flag reason format:** free text, required, single line? Assumed **required free text**; no fixed taxonomy is specified anywhere.
  6. **Edit-after-hide:** if the author edits a hidden review, does it become public again? Assumed **no — it stays hidden** until/unless un-hiding exists.
  7. **Does the flagging flow require an existing open-flag concept** distinct from "dismissed"? Assumed the queue lists only open (unresolved) flags.
- Assumptions: labels above are proposed behavior, not accepted; the moderation page reuse keeps the existing route-protection scenarios meaningful without change.
- Baseline gaps: no Pillar 1 records exist yet for flags or hiding (expected for a new capability). The seeded accounts (`reader1`, `reader2`, `librarian`) support flagging and moderation scenarios by analogy with existing multi-reader scenarios.

## Review / approval

Approved by the human reviewer with the following resolutions:

1. **Reversible hiding:** no un-hide/restore action is needed for this story. Hiding requires a confirmation dialog plus a non-empty moderation reason, and immediately excludes the review's rating from public summaries on both `/books/:isbn13` and `/catalog`.
2. **Author notice:** a clear notice on `/books/:isbn13` that the review was hidden by moderation (including the reason is acceptable). Hiding a review must never delete the author's shelf entry or reduce their Annual Reading Goal count.
3. **Multiple flags:** dismiss resolves the selected flag only (review stays public and unchanged); hide resolves **all** open flags on that review.
4. **Self-flag & duplicates:** confirmed — a user cannot flag their own review (400 or 403) and cannot submit a duplicate open flag on the same review (409).
5. **Reasons:** required non-empty free text for both flag and hide; blank reasons are rejected.
6. **Hidden-review edits:** confirmed — the author cannot edit, delete, or repost to bypass moderation while the review is hidden.

The reviewer authorized: marking the change approved, creating the implementation brief, implementing Story 08, adding/verifying BDD behaviors, and running typecheck, lint, unit tests, build, and BDD before reporting. Explicit holds: no `sspc-change-close` and no Git commit without further instruction.

The reviewer subsequently reported UAT passing 43/43 on the first pass and instructed closeout (still without a Git commit; the reviewer will commit after closeout).

## Closeout

- Date: 2026-12-14 — Outcome: **completed** (UAT passed before closeout: 43/43 on the first pass).
- Behavioral records: `features/review-moderation.feature` (new — 13 scenarios across 4 rules: flag with required reason and review untouched; self-flag 403 / duplicate open flag 409 / blank reason 400 refusals; librarian-only queue; dismiss leaves the review public; hide with confirmation + non-empty reason removes content and rating from the book page and catalog cards, resolves all open flags, shows the author a notice, and never touches the author's shelf entry or reading goal; author edit/delete/repost blocked while hidden); `features/community-reviews.feature` (additive rule text only — a hidden review's rating does not count toward the community rating; no scenario changed); `features/app-shell.feature` and `features/route-protection.feature` moderation scenarios pass untouched.
- Scenario-diff audit: passed — `git diff` on existing `.feature` files shows only the two-line additive rule text in `community-reviews.feature`; `steps.ts` shows append-only Story 08 steps plus a per-scenario flag-cleanup `After` hook (the single deleted line is the import extended with `After`). No existing scenario, step, or assertion was weakened, narrowed, or deleted; existing test files have zero diff.
- Verified commands (fresh full run at closeout): `npm run typecheck` pass; `npm run lint` pass; `npm test` 123/123 unit tests pass (10 files, incl. 15 new in `server/story08.test.ts`); `npm run build` pass; `npm run bdd` full suite 142/142 scenarios / 2145/2145 steps pass against a disposable database via a real browser. UAT 43/43 passed on the first pass.
- Implementation notes for the record: hidden state is additive columns on `Review` (`hiddenAt`/`hiddenReason`) — hiding never deletes; `ReviewFlag` carries the OPEN/DISMISSED/HIDDEN lifecycle, with hide resolving all of a review's open flags in one transaction; the flag endpoint refuses self-flag (403), duplicate open flags (409), and blank reasons (400). Two verification-chain fixes were made during implementation, both test-harness only: Story 08 scratch ISBNs were moved to the free `97800000001xx` block after `my-library.feature` was found to already use the original twelve (a catalog-already-exists collision, not an app defect), and the goal scenario asserts the hiding guarantee relatively ("my goal progress is unchanged") rather than as an absolute count that other scenarios' completions inflate in the shared BDD database.
- Working-tree sanity: `git status` shows only this Change's intended source, feature, test, and doc changes plus the untracked Change folder; scratch databases under `.data/` are gitignored; no unintended scratch files.
- ADR candidates (not forced): the `ReviewFlag` lifecycle enum with hide-resolves-all semantics, and hidden state as additive `Review` columns (moderation as visibility/counting state rather than deletion, with no un-hide route in this story). None recorded as accepted ADRs.
- Accepted gaps: none declared at closeout.
- No Git mutations performed; the reviewer will commit after closeout.
