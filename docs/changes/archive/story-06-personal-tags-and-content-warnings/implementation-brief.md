# Implementation Brief: Story 06 — Personal Reader Tags & Canonical Content Warnings

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-06-personal-tags-and-content-warnings/change.md` — **approved** (human review resolved all four open questions; approval and implementation request given in the same conversation).
- App(s) / repositories: MyLibrary standalone run (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), per its `AGENTS.md`.
- Goal and preserved guarantees (authoritative deltas in the Change):
  - Private per-reader tags on shelf entries (`/books/:isbn13`), removed with the shelf entry; `/my-library` tag filter combined with status/search/sort, tag selections bookmarkable, unrecognized selections fall back to default.
  - Shared free-form content warnings, librarian-managed (readers get 403 on mutation), shown to all readers on the book page; `/catalog` warning exclusion hiding books carrying any selected warning, URL-synced with search/sort/pagination (exclusions preserved when searching/sorting; page resets to 1 when toggling an exclusion).
  - Preserve: shelf strict privacy; existing catalog/my-library view guarantees; librarian-only curation authorization; shelf-entry deletion guards.
- Assessment baseline: working tree at `main` @ `99cf565` (Story 05), clean before this Change; assessment date today.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` — new `Tag` (shelf-entry-scoped, cascade delete, case-insensitive dedupe key) and `ContentWarning` (book-scoped, cascade delete) models | Tags must be erased with the shelf entry and never leak across users; warnings live on the book, independent of shelves | Source-confirmed: `ShelfEntry` already cascades on user delete and restricts on book delete (`server/books.ts` deletion guard counts shelf entries); no existing tag/warning tables (schema read) |
| `server/shelves.ts` — `GET/PUT/DELETE /api/shelves/:isbn13` and its `ShelfDto`/`toDto` | Tag add/remove needs the caller's own shelf entry; tags should ride the existing per-user shelf DTO so privacy scoping is inherited; removal already erases the entry | Source-confirmed (`shelvesRouter.use(requireAuth)`, all queries scoped by `userId`); `sourcespec` behavior edges for the shelf feature load via runtime-edges |
| *Proposed* `server/tags.ts` (or routes inside `shelves.ts`) — POST tag / DELETE tag under the shelf path | New mutating surface; keep authorization identical to shelves (session + own entry) | Source-confirmed pattern from `server/reviews.ts` (per-user mutating routes with ownership checks) |
| `server/books.ts` — `BookDto`/`toDto`, `GET /api/books/:isbn13`, `GET /api/books/` list, and the `requireRole("librarian")` PUT/DELETE precedents | Warnings must appear on the book page for all readers; catalog list needs an `exclude`-style filter applied before pagination; librarian-only mutation matches the existing curation pattern (403 for readers) | Source-confirmed: list filtering happens in memory before `slice` pagination, so exclusion composes with search/sort/page |
| `server/library.ts` — `GET /api/library` filtering/sorting pipeline and `LibraryEntryDto` | Tag filter is any-of over the reader's own tags, combined with status/search/sort; the response can also expose the reader's available tags for the filter UI | Source-confirmed: rows are loaded per-user then filtered in memory |
| `src/ShelfPanel.tsx`, `src/BookDetailPage.tsx` | Tag add/remove UI on the book page (only when shelved); shared warnings display for all readers; librarian warning controls beside existing curation controls | Source-confirmed: `BookDetailPage` already gates curation UI on `isLibrarian` and shows `ShelfPanel` only with shelf data |
| `src/MyLibraryPage.tsx` — `readParams`/`buildQuery` (`LibraryParams`) | Tag selections must live in the URL with default-view fallback for unrecognized selections | Source-confirmed: bookmarkable address pattern already implemented for status/search/sort |
| `src/CatalogPage.tsx` — `readParams`/`buildQuery` (`CatalogParams`) | Warning exclusions must be URL-synced, preserved across search/sort, and reset page to 1 on toggle | Source-confirmed: sort/search handlers already set `page: 1` |
| `features/personal-tags.feature`, `features/content-warnings.feature` (proposed new), `features/my-library.feature`, `features/step_definitions/steps.ts` | Pillar 1 reconciliation of the approved deltas; step definitions own the executable translation | Source-confirmed: existing steps use Playwright against the running app with runtime-edge recording |
| `server/*.test.ts` vitest suites (shelves/books/library pattern) | Existing per-router supertest suites are the natural home for endpoint-level checks of the new surfaces | Source-confirmed: `shelves.test.ts`, `books.test.ts`, `library.test.ts` follow the same disposable-DB + cookie pattern |

This is a starting hypothesis, not an exclusive list of permitted edits.

## Potential blast radius

- **Shared tables:** `ShelfEntry` gains a dependent (`Tag`) with cascade delete — the Story 03 "removal erases the entry" scenario and the Story 03 librarian deletion-guard (`prisma.shelfEntry.count`) are unaffected because the guard counts entries, not dependents. `Book` gains a dependent (`ContentWarning`) with cascade delete — the librarian book-deletion flow must keep working for books that carry warnings (cascade removes warnings, guard still blocks shelved books).
- **Endpoints:** `GET /api/shelves/:isbn13` and `GET /api/library` DTOs widen (additive fields — existing clients/steps only read named fields, so additive DTO changes are low risk); `GET /api/books` list gains an optional exclusion query (absent ⇒ unchanged behavior); new mutating endpoints.
- **Frontend pages:** all three touched pages own their URL state locally (`readParams`/`buildQuery`); no shared router change expected. `src/pages.tsx`/`App.tsx` route table unchanged (no new pages).
- **Seeded baseline:** no seed changes required — tags/warnings start empty; scenarios create their own fixtures.
- **Observation limits:** no runtime capture exists yet for the new endpoints; provenance above is static (source + Gherkin step matches) until BDD runs record runtime edges.

## Technical constraints and decisions

- Constraints:
  - Tag privacy is absolute: every tag query/mutation scoped to the signed-in user's own shelf entry; signed-out ⇒ 401 via existing `requireAuth`; foreign/absent tag ⇒ not-found style refusal (never leak existence).
  - Label normalization (approved): trim; reject blank or overlong (propose ≤ 50 chars, 400 otherwise); case-insensitive dedupe per shelf entry (tags) / per book (warnings) — first spelling stored, e.g. "Cozy"/"cozy" keep one label.
  - Warnings: `requireRole("librarian")` ⇒ readers 403, signed-out 401; free-form labels.
  - Tag removal with shelf entry happens via the existing shelf-delete route's cascade (no separate erase logic); warnings are untouched by shelf removal.
  - Existing scenario suites must stay green untouched (anti-test-weakening guardrail).
- Accepted ADRs: none identified in scope; repo keeps decisions inside Change records.
- Unresolved decisions (implementation-level, not behavioral): exact URL param shape for tag/exclusion selection (proposed: repeated `tag=` on `/my-library`, repeated `exclude=` on `/catalog`); how the tag filter UI lists available tags (proposed: from a server-provided `availableTags` on the library response); exact overlong limit (proposed 50 chars). None of these change approved behavior.

## Verification and reconciliation outcomes

- Behavior: new Scenarios for tag add/remove, tag privacy, tag-with-shelf-erasure, tag normalization, librarian warning add/remove with reader 403, warnings visible to readers, catalog exclusion + bookmarking + page reset; preserved Scenarios: all existing `personal-shelves`, `reading-progress`, `catalog-browsing`, `my-library`, `librarian-curation`, `book-detail`, `route-protection`, `sign-in`, `app-shell` scenarios must pass unchanged.
- Supporting verification: existing vitest suites (`npm test`) plus focused endpoint tests for the new routes following the `shelves.test.ts`/`library.test.ts` pattern; `npm run typecheck`, `npm run lint`, `npm run build`.
- Pillar 1: reconcile the approved add/modify deltas into `features/` (new feature files for tags/warnings are acceptable per the Change; `my-library.feature` bookmarkable rule and `book-detail.feature`/`librarian-curation.feature` scope widen as the Change states).
- Pillar 2: `sourcespec inspect` graph auto-refreshes; BDD runtime-edge recording will capture the new endpoint edges automatically (`features/support/world.ts` already records per-scenario requests).
- Evidence actually checked: static source inspection of all listed touchpoints and the full `.feature` baseline; no live run performed for this brief.

## Unknowns and handoff

- Implementation was explicitly requested in the same message as approval; no git commit, archive (`sspc-change-close`), or deployment is authorized — hold before close.
- Discoveries that could change this assessment: Prisma relation naming for the composite uniqueness of dedupe keys; any Express 5 route-ordering surprise when adding `/:isbn13/warnings` beside existing `/:isbn13` routes (source-confirmed pattern exists in `reviews.ts` for sub-paths).
