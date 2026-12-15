---
workflow: sspc-change
status: completed
---
# Implementation Brief: Story 08 — Review Flagging & Librarian Moderation

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-08-review-flagging-and-librarian-moderation/change.md` — **approved** (human review, this conversation; resolutions recorded in its Review / approval section).
- App(s) / repositories: MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), standalone run per its `AGENTS.md`; `main`, clean tree at assessment time.
- Goal and preserved guarantees: readers flag another reader's review with a required non-empty reason (no self-flag 403, duplicate open flag 409); librarians get an open-flags queue at `/api/moderation` + `/moderation` page where they dismiss a flag (review untouched) or hide a review with a required reason behind a confirmation (hiding resolves **all** open flags on the review). A hidden review's content is invisible to other readers, its rating leaves the public summary on `/books/:isbn13` **and** `/catalog`, the author sees a clear notice (reason included is acceptable), and the author cannot edit, delete, or repost while hidden. Hiding never touches shelf entries or the Annual Reading Goal. Preserved: one rating/review per reader per book, DNF exclusion by current shelf status, review-without-rating behavior, librarian-only curation, nav moderation link, route-protection states.
- Assessment baseline: `main` at `b283752` (Story 07 closeout state), working tree clean before this Change.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` — `Review` model | Needs hidden state (e.g. `hiddenAt`/`hiddenReason`); existing `@@unique([userId, isbn13])` keeps one-record-per-reader invariant. | source-confirmed (`static`) |
| `prisma/schema.prisma` — new `ReviewFlag` model *(proposed)* | Open flags per review per flagger with reason and resolution status; cascade with Review and User. | proposed; no existing table |
| `server/reviews.ts` — `ratingSummariesFor` | Single source of the public rating summary; shared by book page (`GET /api/reviews/:isbn13`) and catalog cards (`server/books.ts` L215) — the one place hidden-rating exclusion lands. | source-confirmed (`static`, both call sites verified) |
| `server/reviews.ts` — `GET/PUT/DELETE /:isbn13`, `PUT/DELETE /:isbn13/:reviewId` | Hidden reviews must be withheld from non-authors; author edit/delete blocked while hidden (409). | source-confirmed (`static`) |
| `server/reviews.ts` — new flag route *(proposed)* `POST /api/reviews/:isbn13/:reviewId/flag` | Reader-side flag creation with self-flag 403, blank-reason 400, duplicate-open-flag 409. | proposed |
| `server/moderation.ts` *(proposed new router)* | Librarian queue: list open flags, dismiss one flag, hide a review with reason (resolving all its open flags); `requireRole("librarian")` pattern already exists in `server/auth.ts` L76. | proposed; guard pattern source-confirmed |
| `server/app.ts` — router mounts | Mount the moderation router; existing mount pattern at L23–28. | source-confirmed (`static`) |
| `src/ReviewPanel.tsx` | Flag control on other readers' reviews; author notice for a hidden own review; community list rendering. | source-confirmed (`static`) |
| `src/pages.tsx` — `ModerationPage` placeholder (L4) | Replace placeholder with the real queue; `src/App.tsx` L86–87 already routes `/moderation` librarian-only → `UnauthorizedPage` for readers (keep). | source-confirmed (`static`) |
| `src/book-types.ts`, `src/api.ts` | Review DTO gains hidden fields; new moderation types; `fetchJson` helper reusable. | source-confirmed (`static`) |
| `features/community-reviews.feature` — Rule "The community rating shows on the book page and the catalog cards" | Approved Modify delta: add hidden-review exclusion to the rule's normative text (additive only). | source-confirmed (`static`) |
| `features/review-moderation.feature` *(proposed new)* | New capability scenarios; existing app-shell/route-protection moderation scenarios must keep passing untouched. | proposed |
| `features/step_definitions/steps.ts` | Append-only Story 08 steps (Story 06/07 pattern); direct-API steps use the existing `page.evaluate` fetch pattern. | source-confirmed (`static`) |
| `server/story08.test.ts` *(proposed new)* | Unit/integration coverage following the `story07.test.ts` supertest pattern (scratch DB, `prisma db push`). | proposed |

`sourcespec inspect` confirms the moderation touchpoints: behaviors in `app-shell.feature` and `route-protection.feature` (3 scenarios) and `fn:src/pages.tsx#ModerationPage` are the only existing moderation-related records; no endpoints or tables exist yet for flags.

## Potential blast radius

- **Shared rating summary:** `ratingSummariesFor` feeds both `/api/reviews/:isbn13` and catalog cards (`server/books.ts`), plus library pages that embed `ratings` — adding a `hiddenAt: null` filter changes all of them consistently, which is exactly the approved behavior (book page **and** catalog). No other consumer computes averages separately (verified by grep).
- **Review list endpoint:** withholding hidden reviews from non-authors changes the `GET /api/reviews/:isbn13` payload shape (new `hidden`/`hiddenReason` fields on the author's own record); `src/ReviewPanel.tsx` is the only consumer.
- **Existing review routes:** PUT/DELETE gain a hidden-state guard (409). Existing Story 04 scenarios exercise these routes only on non-hidden reviews, so they should pass untouched — any failure there is a conflict to surface, not a scenario to weaken (sspc-behaviors guardrail).
- **Schema migration:** new columns/table via `prisma db push` in `scripts/db-reset.mjs`; BDD harness and unit tests both reset/dispose their own databases, so no committed data migration is needed. Seeded users/books unchanged.
- **Navigation/routing:** `/moderation` page content changes from placeholder to queue; the librarian-only gate in `src/App.tsx` and nav link in `src/AppShell.tsx` stay as-is.
- Evidence stops at the HTTP/browser boundary: Playwright steps drive the real app; no mocking of domain logic.

## Technical constraints and decisions

- Constraints:
  - Hiding is additive state on `Review`, never deletion; shelf entries, read sessions, and goals are untouched by design (approved resolution 2).
  - Duplicate-open-flag and self-flag refusals are enforced server-side (409/403 per approved resolutions 4–5); client errors mirror them.
  - Blank flag or hide reasons rejected server-side (400).
  - Author edit/delete/repost while hidden rejected server-side (409) — deleting is blocked, so repost-after-delete cannot bypass moderation.
  - No un-hide/restore in this story (approved resolution 1).
- Accepted ADRs: none recorded for this scope. Story 07's append-only `ReadSession`/goal ADR candidates are unrelated to flags.
- Unresolved decisions: none material — the seven Change questions were resolved by the reviewer (see Change Review / approval).

## Verification and reconciliation outcomes

- Behavior: new `features/review-moderation.feature` scenarios (flag with reason; self-flag/duplicate/blank refusals; librarian-only queue; dismiss leaves review public; hide with confirmation + reason removes content and rating from book page and catalog cards; author notice; shelf/goal untouched; author edit/delete blocked; hide resolves all open flags). Preserved: `app-shell.feature`, `route-protection.feature`, `librarian-curation.feature`, `community-reviews.feature` scenarios pass untouched; `community-reviews.feature` gains only the approved additive rule text.
- Supporting verification: `server/story08.test.ts` for endpoint-level guarantees (status codes, flag lifecycle, summary exclusion); existing suites (`reviews.test.ts`, `story07.test.ts`, etc.) must stay green.
- Pillar 1: `features/*.feature` reconciled with the approved Change deltas; no scenario weakened.
- Pillar 2: `sourcespec inspect` refreshes `.sourcespec/cache/graph.json` automatically; BDD runtime-edges recorder captures new endpoints per scenario (existing harness feature).
- Evidence actually checked: static inspection of all touchpoints above; `sourcespec list --match moderation` output. No test runs yet at brief time.

## Unknowns and handoff

- Exact hidden-state field names and flag lifecycle enum are implementer's choice; behavior contracts (409/403/400 semantics, resolution of all flags on hide) are fixed by the Change.
- The reviewer holds closeout (`sspc-change-close`) and any Git commit; implementer must not commit or close out.
- If any existing scenario fails during implementation without an approved delta authorizing the change, stop and surface the conflict.
