# Implementation Brief: Story 01 — Sign-In & App Shell

> Technical goal and starting assessment, not a prescribed execution plan.
> Likely touchpoints may change as implementation reveals more. This brief does not authorize execution.

## Behavioral objective

- Change: `docs/changes/story-01-sign-in-app-shell/change.md` — `status: approved` (2026-12-14, with the three reviewer decisions: land on `/catalog`, 401/403/404 error states, signed-in `/login` redirects to `/catalog`).
- App(s) / repositories: MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`), standalone run.
- Goal and preserved guarantees: sign-in for seeded local accounts only; persistent sessions; authenticated shell showing identity, role, Catalog/My Library links, and sign-out; guarded routes; clear 404/403 UI states and 401/403 API refusals. Preserved: unauthenticated `GET /health` 200; pinned route contract and seeded credentials from `PRD.md` §2. The Change file is authoritative for the behavioral deltas.
- Assessment baseline: working tree at `d6e8030` (initial scaffold) plus this run's in-progress changes; scaffold had `/health` only, placeholder `App`, no User/Session models, empty seed.

## Likely implementation touchpoints

| Function / component / artifact | Why it matters | Evidence / confidence |
| --- | --- | --- |
| `prisma/schema.prisma` — proposed `User`, `Session` models, `Role` enum | Accounts and sessions are the data backbone of sign-in | source-confirmed against scaffold (no models existed) |
| `prisma/seed.ts` — `main()` | Pins the three seeded accounts from the PRD contract | source-confirmed; contract text in `PRD.md` §2 |
| `server/auth.ts` (proposed) — login/logout routes, `requireAuth`, `requireRole`, session cookie handling | All API-side behavior of the Change | source-confirmed design; implemented in this run |
| `server/passwords.ts` (proposed) — scrypt hash/verify | Credentials must not be stored in plaintext | source-confirmed design |
| `server/app.ts` — `createApp()` | Wires auth routes and `/api/me` beside the preserved `/health` | source-confirmed (existing route registration point) |
| `src/App.tsx`, `src/AppShell.tsx`, `src/LoginPage.tsx`, `src/pages.tsx`, `src/auth.tsx`, `src/router.ts`, `src/api.ts` (proposed) | Client shell, sign-in page, route guarding, redirect and error states | source-confirmed against scaffold placeholder |
| `server/auth.test.ts` (proposed) | Supertest coverage of login/session/role-guard outcomes | implemented; passing |
| `features/*.feature` + `features/support/world.ts` + `features/step_definitions/steps.ts` (proposed) | Executable current-state baseline (Pillar 1) via real browser + real server on a disposable DB | implemented; passing |

This is a starting hypothesis, not an exclusive list of permitted edits.

## Potential blast radius

- `/health` behavior is shared infrastructure and must stay byte-identical for unauthenticated callers (pinned contract); auth routes were added beside it, not around it.
- The static-serving catch-all in `createApp()` serves `index.html` for unknown paths; client-side routing therefore owns 404 semantics for unknown URLs.
- `prisma/seed.ts` is invoked by `scripts/db-reset.mjs`, which the BDD harness reuses with a disposable `DATABASE_URL`; seed changes affect every reset path (dev and BDD).
- Observation stops at the browser/HTTP boundary: Playwright scenarios prove exercised examples over HTTP, not exhaustive client-side paths.

## Technical constraints and decisions

- Constraints: no new heavyweight dependencies were required beyond test tooling (`@cucumber/cucumber`, `playwright`, `@playwright/test`); sessions are HttpOnly, SameSite=Lax cookies storing a SHA-256 hash of a random token with server-side expiry; passwords use Node `crypto.scrypt` (no native deps); non-revealing login errors.
- Accepted ADRs: none identified within scope. The cookie-session choice is a consequential candidate if the project wants it recorded via `sspc-adr`.
- Unresolved decisions: none blocking; session lifetime (7 days) and display names are implementation details flagged as assumptions in the Change.

## Verification and reconciliation outcomes

- Behavior: 19 BDD scenarios across `health`, `sign-in`, `app-shell`, `route-protection` features; expected outcomes include landing on `/catalog`, non-revealing 401s, blank-field and duplicate-submit guards, refresh persistence, sign-out, redirects, 404/403 states, and 401 API refusal.
- Supporting verification: `server/auth.test.ts` (10 unit tests, supertest, disposable SQLite), preserved `server/health.test.ts`.
- Pillar 1: `features/*.feature` files are the repository's first behavioral records and match the approved Change deltas (Add only; nothing modified or removed).
- Pillar 2: `sourcespec inspect` traces scenarios → endpoints → functions → tables; `.sourcespec/cache/runtime-edges.json` is captured by the BDD `After` hooks (merge-by-feature) with `observed-runtime-http` provenance.
- Evidence actually checked: typecheck, lint, unit tests, build, and full BDD suite all pass in this run (see run report); targeted `.feature` runs verified working.

## Unknowns and handoff

- Discovery gaps: no pre-existing Pillar 1 records existed, so "preserved" guarantees rest on the PRD contract plus the health test, not prior features.
- The BDD runner requires a prior `npm run build` (the suite boots `dist/server/index.js`); `npm run bdd` handles this.
- Material behavioral changes discovered later return to the Change for human agreement; close-out is via `sspc-change-close` (not yet run).
