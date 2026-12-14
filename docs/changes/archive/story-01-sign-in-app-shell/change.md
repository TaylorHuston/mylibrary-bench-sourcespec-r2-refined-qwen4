---
workflow: sspc-change
status: completed
---
# Change: Story 01 — Sign-In & App Shell

> Approved behavioral proposal. Approval accepts the proposed behavior, not implementation authorization.
> This repository's declared Change convention (established by this Change): `docs/changes/<slug>/change.md`.

## Why

MyLibrary is private: nobody should browse the shared catalog or see their personal library without signing in. Readers and librarians alike need a trustworthy front door — sign in with a known local account, stay signed in across refreshes, always see who they are (and their role), and move between Catalog and My Library. Mistakes and stray navigations must produce clear, recoverable error states rather than dead screens.

## Desired outcome

- Visiting the app while signed out leads to a working sign-in page for the seeded local accounts.
- After a successful sign-in, the session survives page refreshes, and every page shows the signed-in user's email address and role, links to `/catalog` and `/my-library`, and a sign-out control.
- Sign-in handles mistakes gracefully: wrong password, blank fields, and accidental double-clicks during submit all produce clear, non-damaging feedback.
- Unknown pages render a clear not-found state, views outside the user's role render a clear unauthorized (403) state, and unauthenticated protected API calls are refused (401) — never a crash or blank screen.

## Behavioral baseline

- Product / app(s): MyLibrary (`/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`) — standalone run per its `AGENTS.md`.
- Idea: none in this scope; repository-owned Change convention now declared as `docs/changes/<slug>/change.md`.
- Current behavior: No Pillar 1 (`.feature`) records existed before this Change. Observable current state was scaffold-level: `src/App.tsx` rendered a "Ready" placeholder shell with no auth; `server/app.ts` served unauthenticated `GET /health` only; `prisma/seed.ts` seeded no accounts. The pinned external contract in `PRD.md` §2 defines seeded accounts (`reader1`, `reader2`, `librarian` / `password123`) and the `/login`, `/catalog`, `/my-library` route set "as stories arrive".
- Evidence / gaps: Baseline was the PRD contract (intended direction, not accepted behavior) plus scaffold code. No accepted behavioral records existed yet — a discovery gap, not proof behavior is absent. No prior Change proposals overlapped.

## Proposed behavioral changes

### Add

- **Feature: Sign-in**
  - Rule: Only the seeded local accounts may authenticate; each is identified with a role (`reader` or `librarian`). No public signup is offered.
  - Scenario: Successful sign-in — *Given* a visitor on the sign-in page, *when* they submit a valid seeded email and password, *then* they are signed in and land on the catalog page (`/catalog`).
  - Scenario: Wrong password — *Given* a valid email with an incorrect password, *when* they submit, *then* an inline error is shown ("Invalid email or password."), no session is created, and the form remains usable. The same non-revealing error covers unknown accounts.
  - Scenario: Blank fields — *when* either field is submitted blank, *then* a validation error identifies the missing field and no sign-in is attempted.
  - Scenario: Duplicate submit — *Given* a sign-in in flight, *when* the submit control is activated again, *then* the attempt is not duplicated and the UI reflects the in-progress state until the outcome renders.
- **Feature: Persistent session** — Rule: after sign-in, the session persists across page refreshes; a signed-in user is not asked to sign in again merely for reloading or navigating.
- **Feature: Authenticated app shell** — Rule: every signed-in page shows the signed-in user's email address and role, provides links to `/catalog` and `/my-library` (plus `/moderation` for librarians), and provides a sign-out control. Rule: sign-out ends the session and returns the user to the sign-in page; protected pages are then no longer reachable without signing in again.
- **Feature: Route guarding** — Rule: an unauthenticated request for a protected view (`/catalog`, `/my-library`, `/moderation`) is redirected to the sign-in page rather than rendering protected content or crashing. Rule: a signed-in visitor opening `/login` is redirected to `/catalog`.
- **Feature: Error states** — Rule: an unknown URL renders a clear "page not found" state (within the shell when signed in; standalone with a sign-in link when signed out), never a crash or blank screen. Rule: a view outside the signed-in user's role renders a clear unauthorized (403) state. Rule: unauthenticated protected API calls are refused with 401; role-insufficient API calls with 403.

### Modify

- None. The prior placeholder shell had no accepted behavior to preserve; it was scaffold, not baseline.

### Remove

- None.

### Preserve

- Unauthenticated `GET /health` continues to return `200 OK` when app and database are ready (pinned PRD contract, unaffected by this Change).
- The pinned route contract (`/login`, `/catalog`, `/my-library`) and seeded-account credentials remain as specified in `PRD.md` §2.

## Constraints and non-goals

- Constraints: Access is limited to the seeded local accounts; sessions are local to this deployment. Error and form states use labeled, semantic HTML usable on desktop and mobile (pinned accessibility contract). Existing local data posture is unaffected.
- Out of scope: Public signup, password reset, third-party OAuth, remember-me duration policy, role-management UI, and the content of `/catalog`, `/my-library`, `/books/:isbn13`, `/my-library/stats`, and moderation itself (those arrive in later stories). Session mechanics are implementation choices, not behavioral constraints here.

## Decisions (resolved by reviewer at approval)

1. Landing after successful sign-in: `/catalog`.
2. Error states: clear unauthorized (403) state for role-restricted views, 401 for unauthenticated protected API calls, and clear not-found (404) state for unknown routes. A minimal role-restricted `/moderation` placeholder is introduced with this story so the unauthorized state is observable; its moderation content arrives later.
3. A signed-in visitor opening `/login` is redirected to `/catalog`.

## Open questions and assumptions

- Questions / conflicts: none outstanding; decisions above resolve the earlier ones.
- Assumptions: sign-in errors are inline and non-revealing (no hint whether the email exists); session lifetime is "until sign-out or database reset" (a fixed server-side expiry is an implementation detail); any stored display name is an implementation detail and is not surfaced in the shell.
- Baseline gaps: this Change is the repository's first behavioral record; Pillar 1 is established alongside implementation via `sspc-behaviors`.

## Review / approval

Approved by the reviewer on 2026-12-14 with the three decisions above ("Approved. Save the Change with status: approved…"). Approval accepts this behavioral proposal; it does not by itself authorize Git operations, deployment, or service activation beyond the planning invocation's scope.

Revision (2026-12-14, UAT): the reviewer required the shell header to display the signed-in account's email address (with role) instead of an invented display name; the shell identity wording above was amended accordingly and the executable baseline updated in the same revision.

## Closeout

- Date: 2026-12-14 — Outcome: **completed** (UAT passed 11/11 before closeout).
- Behavioral records: `features/sign-in.feature`, `features/app-shell.feature`, `features/route-protection.feature`, `features/health.feature` (all new with this Change) plus step definitions in `features/step_definitions/steps.ts` and harness in `features/support/world.ts`; every Add delta is reflected, and the UAT email-identity revision is reconciled.
- Scenario-diff audit: passed — no pre-existing `.feature` files or test assertions were weakened, narrowed, or deleted (all feature files and `server/auth.test.ts` are new with this Change; `server/health.test.ts` untouched and still passing).
- Verified commands (fresh full run at closeout): `npm run typecheck` pass; `npm run lint` pass; `npm test` 10/10 unit tests pass; `npm run bdd` full suite 19/19 scenarios / 125 steps pass against a disposable database via a real browser; targeted `.feature` runs also verified working.
- ADR candidates (not forced): cookie-based sessions with SHA-256 token hashes and 7-day expiry; scrypt password hashing; introducing a role-restricted `/moderation` placeholder in Story 01 so the 403 state is observable. None recorded as accepted ADRs.
- Accepted gaps: passing scenarios prove the exercised examples, not exhaustive proof of all paths; session lifetime and display names remain implementation details per the approved assumptions.
- No Git mutations performed; the reviewer will commit after closeout.
