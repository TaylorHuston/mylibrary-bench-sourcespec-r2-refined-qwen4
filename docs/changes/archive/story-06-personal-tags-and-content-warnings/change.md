---
workflow: sspc-change
status: completed
---
# Change: Story 06 — Personal Reader Tags & Canonical Content Warnings

> Completed behavioral proposal. Approval accepted the proposed behavior, not implementation authorization.

## Why

Two independent organizing needs have converged:

1. **Personal organization.** A reader's shelf (Story 03) now supports statuses, progress, ratings, and a filtered/searchable/sortable `/my-library` (Story 05) — but all of those are fixed vocabularies. Readers cannot group books with their own labels (e.g. "re-read", "classics", "gift"), and `/my-library` cannot narrow by such labels.
2. **Shared care information.** Catalog books carry only neutral metadata. Librarians have no way to record content warnings (e.g. violence, sexual content) on a catalog book, and readers browsing `/catalog` have no way to avoid books carrying a warning they wish to exclude.

These are two distinct guarantees — tags are strictly private per reader; warnings are shared and librarian-managed — and both build on existing pages rather than new ones.

## Desired outcome

- On `/books/:isbn13`, a signed-in reader can add a personal tag to a book and remove it again. Tags are private: no other reader can ever see or edit them.
- On `/my-library`, a reader can filter by their own tags in addition to reading status, search, and sort, with the chosen tag filter(s) captured in the bookmarkable address; a tag filter combines with the existing filters and an unrecognized or non-matching selection shows a clear state rather than an error.
- On `/books/:isbn13`, a librarian can add or remove shared content warnings on a catalog book. All readers see the book's current warnings on its book page.
- On `/catalog`, readers can exclude books carrying specific content warnings while browsing, alongside the existing search and sort.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none in this scope; repository-owned Change convention `docs/changes/<slug>/change.md` (declared by the Story 01 change, followed through Story 05).
- Current behavior (accepted):
  - `features/personal-shelves.feature` — private per-user shelf with `want-to-read`/`reading`/`finished`/`dnf` statuses; add/remove shelf entry with confirmation; "Each person's shelf is strictly private to them"; unauthorized shelf requests refused.
  - `features/book-detail.feature` — every cataloged book has a detail page showing full metadata; unknown ISBN shows a clear not-found state. No tags or warnings exist here yet.
  - `features/my-library.feature` — rules for status filtering, title/author search, sort (title default, recently updated, rating), and the bookmarkable-address rule ("The browsing state is captured in a bookmarkable address": unrecognized selections fall back to the default view).
  - `features/catalog-browsing.feature` — paginated browsing; search by title/author/ISBN; sort by title or publication year; bookmarkable address. No warning-based exclusion exists yet.
  - `features/librarian-curation.feature` — only librarians see/invoke curation controls on a book page; a reader's direct change attempt is "refused as not authorized"; curation is edit-metadata and delete.
  - `features/route-protection.feature` — signed-in requirements and role-mismatch handling for the existing routes.
- Evidence / gaps: no existing behavioral record mentions tags or content warnings (verified by search of `features/` and archived Changes); this is a genuine behavioral gap, not merely undocumented behavior. The PRD does not yet describe either capability, so this Change is the first record of the intended behavior.

Paths below are relative to the MyLibrary app root. Proposed names are labeled *proposed*.

## Proposed behavioral changes

### Add

- **Personal tags, private per reader** (book page, *proposed* rule in `features/personal-shelves.feature` or a new `features/personal-tags.feature`):
  - Rule: *A reader can add and remove their own tags on a book.*
    - Scenario: a reader adds a tag "re-read" on a catalog book and sees it listed on the book page; removing the tag makes it disappear for that reader.
  - Rule: *Tags are strictly private to their reader* (parallels the existing shelf-privacy rule):
    - Scenario: after reader1 tags a book, reader2 opening the same book page sees no tag controls' output for reader1's tags and cannot see them anywhere; a direct attempt by another reader (or a signed-out visitor) to read or change the book's tags is refused as not authorized, mirroring the shelf-request guard.
- **Tag filtering in the personal library** (my-library, *proposed*):
  - Rule: *The library can be filtered by the reader's own tags.* A tag filter narrows the list to shelf entries carrying the selected tag(s) and combines with the status filter, search, and sort; a tag filter without matches shows the same clear "no books match" empty state, not an error.
- **Bookmarkable tag selection** (my-library, *proposed*):
  - The existing bookmarkable-address guarantee extends to the tag filter(s): a remembered address revisits the same tag-filtered view; an unrecognized or no-longer-existing tag selection falls back to the default view rather than failing.
- **Shared content warnings, librarian-managed** (book page, *proposed* extension of librarian curation):
  - Rule: *Only librarians can add or remove content warnings on a catalog book.*
    - Scenario: a librarian on a book page adds a content warning (e.g. "violence") and sees it listed; removing it makes it disappear; a reader attempting the same directly is refused as not authorized (mirrors the existing reader-change-refused scenario).
  - Rule: *All readers see a book's content warnings on its book page.*
    - Scenario: any signed-in reader opening the book page sees the book's current content warnings listed as part of the shared book information.

### Modify

- `features/my-library.feature` — Rule "The browsing state is captured in a bookmarkable address": the captured browsing state gains the tag filter alongside filter/search/sort; the fallback-to-default guarantee is unchanged in shape and extended to tag selections.
- `features/book-detail.feature` — "Opening a book shows its full metadata": the book page's shown information gains the reader's own tags and the book's shared content warnings, when present; the not-found and full-metadata guarantees are unchanged.
- `features/librarian-curation.feature` — "Only librarians can see or invoke curation of a book": curation scope widens from edit-metadata and delete to also include managing content warnings; the reader-sees-no-controls and refusal guarantees are unchanged.

### Remove

- Nothing is deliberately retired by this Change.

### Preserve

- Shelf strict privacy (`personal-shelves.feature`): tags must not leak across readers any more than shelf entries do.
- Existing `/my-library` status filter, search, sort, empty-state, and default-sort guarantees — the tag filter is additive.
- Existing `/catalog` search, sort, pagination, and bookmarkable-address behavior — warning exclusion is additive and must not disturb existing views.
- Existing librarian authorization model: curation actions remain librarian-only with clear refusals for readers and signed-out visitors; deletion guards (e.g. shelved-book protection) are untouched.

## Constraints and non-goals

- Constraints:
  - Tag privacy is absolute: one reader's tags are invisible to and uneditable by every other reader and by signed-out visitors, matching the shelf-privacy precedent.
  - Existing users' shelf entries, ratings, progress, and goals remain intact; this Change adds data without altering existing records.
  - Content warnings are shared and canonical: they belong to the catalog book, not to any individual reader.
- Out of scope:
  - Tag suggestions, tag autocomplete vocabularies, or admin-managed tag lists (tags are reader-free-form in this story, per assumption below).
  - Warning-triggered content hiding or age gates — readers *choose* to exclude; nothing is hidden by default.
  - Sorting or searching the catalog by warnings beyond exclusion; tag-based catalog search.
  - Any new top-level page or route beyond the existing `/books/:isbn13`, `/my-library`, and `/catalog`.

## Resolved decisions (human review, 2026-06)

All four open questions were answered explicitly by the human reviewer:

1. **Tag scope:** Tags belong to a reader's shelf entry — a book must be on the shelf to be tagged. Removing a book from the shelf removes that reader's private tags for that entry, without touching canonical content warnings on the book.
2. **Normalization & multiple tags:** Trim whitespace; reject blank or overlong labels; deduplicate case-insensitively per shelf entry (tags) or per book (warnings) — e.g. "Cozy" and "cozy" store only one label. Filtering `/my-library` by tag alongside status/search/sort works for single or any-of selections.
3. **Warning vocabulary:** Free-form librarian-entered labels (trimmed, non-blank, case-insensitively deduplicated per book). Readers are forbidden (403) from mutating warnings.
4. **Exclusion semantics & bookmarking:** Excluding any selected warning hides books carrying that warning. Catalog warning exclusions are URL-synced and bookmarkable alongside search/sort/pagination; active exclusions are preserved when searching/sorting, and pagination resets to page 1 when toggling an exclusion.

Remaining assumptions carried forward (now accepted as part of the approval):

- A reader may apply multiple tags to one book; case-insensitive plain text per the normalization above.
- Content warnings are visible on the book page to all signed-in readers without any extra disclosure step.

Baseline gaps: no prior behavioral record described either capability; PRD §1 does not mention tags or content warnings, so acceptance rests on this proposal.

## Review / approval

Approved by the human reviewer in conversation (Story 06 request), including the four resolved decisions above. Approval accepts the proposed behavior, not implementation authorization. Implementation and BDD authoring were explicitly requested in the same message; no git commit, archive, or deployment is authorized.

## Closeout

- **Date:** 2026-06-06 · **Outcome:** completed
- **Behavioral records updated:**
  - New: `features/personal-tags.feature` (8 scenarios), `features/content-warnings.feature` (10 scenarios).
  - Modified: `features/my-library.feature` (new tag-filter rule; bookmarkable-address rule wording widened to tag selection; tag bookmark scenario), `features/book-detail.feature` (tags/warnings display rule), `features/librarian-curation.feature` (curation scope widened to warnings; reader-sees-no-controls extended).
  - Step definitions and world support extended in `features/step_definitions/steps.ts`, `features/support/world.ts`.
- **Scenario-diff audit:** reviewed `git diff` of every pre-existing `.feature` file and test file. All deltas are additive or the two approved wording widenings (bookmarkable rule; curation scope). No existing scenario, step, or assertion was weakened, narrowed, or deleted. All previously passing scenarios pass untouched.
- **Verification (fresh, full):**
  - `npm run typecheck` ✅ · `npm run lint` ✅
  - `npm test` — 84/84 unit tests (14 new endpoint tests in `server/story06.test.ts`) ✅
  - `npm run build` ✅
  - `npm run bdd` — 115/115 scenarios, 1486/1486 steps ✅ (three consecutive full-suite runs after harness stabilization; re-confirmed green on the final closeout session's fresh full run, first pass)
  - UAT reported by the human reviewer: 36/36 on first pass.
- **Harness note (disclosed):** during closeout verification, a pre-existing Story 04 race surfaced intermittently (rating selection racing the review panel's async data fill). Root-caused via controlled A/B runs (HEAD green 6/6; working tree failed ~2/3 until the step waited for `networkidle` before selecting). Fixed in the step definition only — a determinism hardening, not a behavior or assertion change; no `.feature` text altered.
- **ADR candidates:** none warranted. The schema decisions (case-insensitive `labelKey` dedupe columns, cascade-on-shelf-removal for tags, label-based warning mutation) are recorded in the Resolved decisions above.
- **Accepted gaps:** none. Working tree clean of scratch files; no Git mutation performed (commit deferred to the human reviewer).

<!--
Home: docs/changes/story-06-personal-tags-and-content-warnings/change.md per the repository's
declared Change convention (docs/changes/<slug>/change.md), followed through Story 05.
Leave existing .feature files, specs, tests, code, and catalogs unchanged until a later
authorized workflow.
-->
