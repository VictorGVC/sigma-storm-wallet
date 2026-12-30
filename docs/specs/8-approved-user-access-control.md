# Spec: #8 - Approved-user access control and owner approval flow

Stored as `docs/specs/8-approved-user-access-control.md`, committed with the
build PR, and linked from the ticket.
Investigation: [Issue #8](https://github.com/VictorGVC/sigma-storm-wallet/issues/8)

## Readiness evidence

- **Human scenario answers and impact conclusions:** All 9 confirmed behavioral
  decisions and the impact check are recorded in
  [Issue #8](https://github.com/VictorGVC/sigma-storm-wallet/issues/8).
- **Rule/decision per-file approval and independent review:** `@VictorGVC`
  explicitly approved all 4 drafted records on `feat/issue-8-user-access-approval`
  (commit `234e61c`):
  - [GLOSSARY.md](../../GLOSSARY.md)
  - [FLOW-001 - Manage portfolio allocation hierarchy](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md)
  - [FLOW-002 - Request and manage user access approval](../flows/FLOW-002-manage-user-access-approval.md)
  - [RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)
  - Solo-maintainer mode per [docs/harness.md](../harness.md): external
    second-developer review is unavailable unless a collaborator is added.
- **Blocking behavioral/contract questions:** None open. Deliberate exclusions
  are confirmed (no email/push notifications, no cross-user portfolio viewing by
  the App Owner, no multi-admin/role hierarchy beyond App Owner and Approved
  User, no replacement of Firebase Auth Google Sign-In).
- **Confirmed scope/criteria, validation approach, and coverage gaps:** All 14
  new cases (`FLOW-001/A6`, `FLOW-002/M`, `FLOW-002/A1`–`A5`,
  `RULE-004/E1`–`E7`) plus updates to `FLOW-001/A5` and existing E2E helpers are
  confirmed in Issue #8. Currently all 14 new cases carry `No linked check` gaps
  to be closed by tagged Playwright E2E tests in this PR (`npm run check:spec`,
  `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`,
  `npm run test:e2e`), plus independent `firebase-rules-auditor` scoring of
  deny-all client `firestore.rules`.

## Confirmed seams (confirmed by @VictorGVC)

1. **Pure access-control domain seam (`src/domain/access-control.ts` — new):**
   Pure TypeScript email normalization/validation, fail-closed `APP_OWNER_EMAIL`
   resolution, session access evaluation, owner command transitions
   (`preApprove`, `approve`, `reject`, `revoke`), and user re-request
   transitions (zero Next.js or Firebase imports).
   *Catches* invalid emails, case-sensitivity bugs, owner self-lockout,
   fail-closed unset `APP_OWNER_EMAIL`, and illegal status transitions in one
   place; *misses* persistence serialization and HTTP/auth transport.
2. **Access-request persistence seam (`AccessRequestRepository` port ->
   `FirestoreAccessRequestRepository` at `accessRequests/{normalizedEmail}` /
   `InMemoryAccessRequestRepository` when `STORAGE_MODE=memory` — new):**
   Per-email durable store separate from `users/{uid}/portfolios/default` so
   pre-approvals work before a user ever signs in and revocation never touches
   saved `Portfolio` data.
   *Catches* pre-approval before first sign-in, status transitions, data
   preservation on revoke, and deterministic offline CI tests; *misses* live
   Firestore latency, IAM permissions, and production quota behavior.
3. **Authentication & test-parity seam (`AuthVerifier` ->
   `FirebaseAuthVerifier` / `TestAuthVerifier` — changed):**
   Adds `emailVerified: boolean` to `AuthenticatedUser` (`decoded.email_verified`
   in prod). Under `AUTH_MODE=test` only, supports test email/verified overrides
   plus a per-request `x-test-owner-email` header so `APP_OWNER_EMAIL`
   unset/empty (`RULE-004/E7`) can be tested safely under `fullyParallel: true`
   without mutating global server state. Existing E2E tests pre-approve their
   test users through the real owner API (`APP_OWNER_EMAIL=owner@test.local`)
   rather than bypassing approval.
   *Catches* verified-email enforcement, fail-closed missing owner config, and
   real approval gating across all E2E specs; *misses* live Google OAuth popup
   flow and Firebase token expiry/refresh.
4. **HTTP API & authorization seam (`/api/auth/me`, new `/api/access/request`,
   new `/api/admin/access`, updated `/api/users/[uid]/portfolio` & `actions` —
   changed):**
   Enforces `HTTP 401` unauthenticated and `HTTP 403` for unapproved,
   unverified, non-owner admin calls, and cross-user portfolio access (including
   the App Owner trying to read another user's portfolio). Auto-creates a
   `pending` Access Request on first unapproved sign-in via `/api/auth/me`.
   *Catches* every authorization boundary (`FLOW-001/A1|A5|A6`,
   `FLOW-002/A4|A5`, `RULE-004/E1..E7`) and structured error contracts; *misses*
   Cloud Run ingress or reverse-proxy header behavior.
5. **UI delivery seam (`PortfolioWorkspace`, `SignInView`, new
   `AccessStatusView`, new owner-only `AccessManagementPanel` + Playwright
   `tests/e2e/access-control.spec.ts` — changed):**
   Routes unapproved signed-in users to "Pending approval" or "Access denied"
   (with "Request access again" + Sign out), switches live to "Access denied" if
   revoked mid-session, and exposes the owner-only Access Management panel
   (approve, pre-approve by email, reject, revoke).
   *Catches* full browser journeys for `FLOW-001/A6` and `FLOW-002/M|A1..A5`
   plus regression coverage of all 21 existing cases; *misses* visual styling
   outside Chromium.
6. **Defense-in-depth Firestore rules seam (`firestore.rules` — new):**
   Deny-all client rules (`allow read, write: if false;`) documenting the
   server-only Admin SDK data model (`users/{uid}/portfolios/{portfolioId}` and
   `accessRequests/{email}`), independently scored via `firebase-rules-auditor`
   (`firebase-score-rules`, score >= 4) during build; **not deployed** without
   explicit approval.
   *Catches* accidental direct client Firestore exposure if a client Firestore
   SDK is ever added; *misses* live runtime enforcement until explicitly
   deployed to project `folkloric-pact-r4flp`.

## Changes

Every confirmed case from [Issue #8](https://github.com/VictorGVC/sigma-storm-wallet/issues/8)
maps to a change below:

| # | Behavior change | Where in the code | Cases | Seam / level | Test |
|---|---|---|---|---|---|
| 1 | Pure access-control domain invariants (email normalization/validation, fail-closed `APP_OWNER_EMAIL`, access evaluation, state transitions, sorting) | `src/domain/access-control.ts` | `FLOW-002/M`, `FLOW-002/A1`–`A5`, `RULE-004/E1`–`E7` | Domain seam exercised end-to-end (Playwright) | `tests/e2e/access-control.spec.ts` |
| 2 | `AccessRequestRepository` port and Firestore / In-Memory adapters (`accessRequests/{normalizedEmail}` separate from portfolio docs) | `src/application/ports.ts`, `src/application/access-control-service.ts`, `src/adapters/firestore/firestore-access-request-repository.ts`, `src/adapters/memory/in-memory-access-request-repository.ts`, `src/adapters/container.ts` | `FLOW-002/M`, `FLOW-002/A1`–`A3`, `RULE-004/E1`–`E5` | Persistence + application seam exercised end-to-end (Playwright, `STORAGE_MODE=memory`) | `tests/e2e/access-control.spec.ts` |
| 3 | `emailVerified` identity extraction, test-mode parity headers/cookies (`x-test-email`, `x-test-email-verified`, `x-test-owner-email`), and `auth.authStateReady()` reload fix | `src/adapters/auth/firebase-auth-verifier.ts`, `src/adapters/auth/test-auth-verifier.ts`, `src/adapters/auth/firebase-client.ts`, `src/app/api/test/auth/route.ts`, `src/app/api/test/reset/route.ts`, `playwright.config.ts` | `RULE-004/E7`, plus parity across all 35 cases | Authentication seam (Playwright, `AUTH_MODE=test`) | `tests/e2e/access-control.spec.ts`, `tests/e2e/auth-and-isolation.spec.ts` |
| 4 | API access gating: `/api/auth/me` session bootstrap + auto-pending creation, `/api/access/request` re-request, owner-only `/api/admin/access`, and portfolio routes enforcing approval + strict user isolation (including App Owner isolation) | `src/app/api/auth/me/route.ts`, `src/app/api/access/request/route.ts`, `src/app/api/admin/access/route.ts`, `src/app/api/users/[uid]/portfolio/route.ts`, `src/app/api/users/[uid]/portfolio/actions/route.ts` | `FLOW-001/A1`, `FLOW-001/A5`, `FLOW-001/A6`, `FLOW-002/M`, `FLOW-002/A1`–`A5`, `RULE-004/E1`–`E7` | HTTP/API seam (Playwright) | `tests/e2e/auth-and-isolation.spec.ts`, `tests/e2e/access-control.spec.ts` |
| 5 | UI access gating (`AccessStatusView` for pending/rejected/revoked/unverified), mid-session revoke fallback in `PortfolioWorkspace`, and owner-only `AccessManagementPanel` | `src/app/components/AccessStatusView.tsx`, `src/app/components/AccessManagementPanel.tsx`, `src/app/components/PortfolioWorkspace.tsx` | `FLOW-001/A6`, `FLOW-002/M`, `FLOW-002/A1`–`A5`, `RULE-004/E1`–`E6` | UI delivery seam (Playwright) | `tests/e2e/auth-and-isolation.spec.ts`, `tests/e2e/access-control.spec.ts` |
| 6 | Update E2E helpers and existing portfolio specs to approve test users via the real owner API (`POST /api/admin/access`) with zero bypass | `tests/e2e/helpers.ts`, `tests/e2e/portfolio-hierarchy.spec.ts`, `tests/e2e/hierarchy-rules.spec.ts`, `tests/e2e/target-weights.spec.ts`, `tests/e2e/valuation.spec.ts` | `FLOW-001/M`, `FLOW-001/A2`–`A5`, `RULE-001/E1`–`E6`, `RULE-002/E1`–`E4`, `RULE-003/E1`–`E5` | End-to-end test harness | Existing 4 portfolio specs + `auth-and-isolation.spec.ts` |
| 7 | Document `APP_OWNER_EMAIL` in `.env.example` and add deny-all client `firestore.rules` audited via `firebase-rules-auditor` (not deployed) | `.env.example`, `firestore.rules` | Defense-in-depth (`FLOW-002` boundaries) | Static security audit (`firebase-rules-auditor`) | `firebase-score-rules` audit >= 4 |
| 8 | Update `## Verification` tables in `FLOW-001`, `FLOW-002`, and `RULE-004` with verified test file links once tests pass | `docs/flows/FLOW-001-manage-portfolio-allocation-hierarchy.md`, `docs/flows/FLOW-002-manage-user-access-approval.md`, `docs/rules/RULE-004-approved-user-access-control.md` | All 14 new cases (`FLOW-001/A6`, `FLOW-002/M|A1..A5`, `RULE-004/E1..E7`) | Spec-first validator | `node scripts/check-spec-first.mjs --mode=project --strict --report -` |

## No code change

- [DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting](../decisions/DEC-001-tech-stack-and-hosting.md): holds unchanged.
- [RULE-001](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md), [RULE-002](../rules/RULE-002-sibling-target-weight-balance.md), and [RULE-003](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md): domain rules inside an authorized portfolio hold unchanged.
- [docs/research/spreadsheet-baseline.md](../research/spreadsheet-baseline.md): unrelated to access control.
- Deliberate exclusions (email/push notifications, App Owner cross-user portfolio viewing, multi-admin hierarchies, replacing Firebase Auth Google Sign-In) intentionally have no code in Issue #8.

## Tasks

- [x] Move Issue #8 to `implement`, install dependencies (`npm ci`), inspect Next.js 16 docs, configure `playwright.config.ts` `APP_OWNER_EMAIL`, and commit this spec (changes #3, #8 prep).
- [x] Write failing Playwright E2E tests first covering `FLOW-001/A5` (App Owner isolation), `FLOW-001/A6`, `FLOW-002/M|A1..A5`, and `RULE-004/E1..E7`, and update existing E2E helpers to approve test users through the real owner API (changes #4, #5, #6).
- [x] Implement pure domain module `src/domain/access-control.ts`, update `src/application/ports.ts`, and implement `src/application/access-control-service.ts` (changes #1, #2).
- [x] Implement auth/persistence adapters, container wiring, API routes (`/api/auth/me`, `/api/access/request`, `/api/admin/access`, portfolio routes, test routes), `.env.example`, and deny-all `firestore.rules` audited via `firebase-rules-auditor` (changes #2, #3, #4, #7).
- [x] Implement `AccessStatusView`, `AccessManagementPanel`, and `PortfolioWorkspace` integration (changes #5).
- [x] Update `## Verification` links in `FLOW-001`, `FLOW-002`, and `RULE-004`; run `lint`, `format:check`, `typecheck`, `build`, `test:e2e`, and strict `check-spec-first.mjs`; open PR and move Issue #8 to `validate` (changes #8).

**PRs:** **One PR for Issue #8** (explicitly confirmed by `@VictorGVC` alongside all 6 seams). Because `.github/workflows/spec-first.yml` runs `check-spec-first.mjs --mode=project --strict` on every push and PR, all 14 new confirmed cases ship with passing tagged Playwright E2E tests in this PR.

Merging, deployment, database migration, and `firestore.rules` release remain separately gated on explicit human approval.

## Risks

- **Header spoofing of `x-test-owner-email` / `x-test-email` / `x-test-email-verified`:** Strictly guarded inside `isTestAuthEnabled()` (`process.env.AUTH_MODE === "test"`); production `FirebaseAuthVerifier` and `resolveOwnerEmailForRequest` never read test headers.
- **Parallel Playwright test interference:** `playwright.config.ts` uses `fullyParallel: true`. Never call global reset or mutate `process.env` in tests; use unique per-test emails/UIDs, per-email resets, and per-request `x-test-owner-email`.
- **Owner lockout or unset `APP_OWNER_EMAIL` in production:** Missing/empty `APP_OWNER_EMAIL` fails closed (zero owner privileges, unapproved users receive `403`). Valid owner emails cannot be rejected or revoked (`403 OWNER_PROTECTED`).
- **Live `firestore.rules` not yet deployed:** Adding `firestore.rules` to the repo protects against accidental future client SDK exposure once released, but deployment to project `folkloric-pact-r4flp` requires explicit `@VictorGVC` approval.

## Contracts and state transitions

- **Access Request lifecycle (`accessRequests/{normalizedEmail}`):**
  - Unseen verified non-owner sign-in -> `pending` (auto-created on `GET /api/auth/me`)
  - Owner `preApprove` (new or existing email) -> `approved`
  - Owner `approve` (`pending` / `rejected` / `revoked`) -> `approved`
  - Owner `reject` (`pending`) -> `rejected` (`400` from `approved` — use `revoke`)
  - Owner `revoke` (`approved`, idempotent from `revoked`) -> `revoked` (saved `Portfolio` untouched)
  - User `POST /api/access/request` (`rejected` / `revoked` / missing) -> `pending`
  - Owner email (`APP_OWNER_EMAIL`) -> always `approved`, `isOwner: true`; `reject`/`revoke` returns `403 OWNER_PROTECTED`; `preApprove`/`approve` returns `400 OWNER_IMMUTABLE`.
- **REST endpoints:**
  - `GET /api/auth/me` -> `200 { user, access: { status, isOwner, canAccessPortfolio } }` (or `401 { user: null }` if unauthenticated). Auto-creates `pending` Access Request for first-time verified unapproved users.
  - `POST /api/access/request` -> `200 { user, access }` moving `rejected`/`revoked` (or missing) back to `pending`; `401` unauthenticated; `403` unverified email.
  - `GET /api/admin/access` -> `200 { ownerEmail, requests }` (sorted: `pending`, `approved`, `rejected`, `revoked`); `401` unauthenticated; `403` non-owner.
  - `POST /api/admin/access` -> `{ action: "preApprove" | "approve" | "reject" | "revoke", email }` -> `200 { request, requests }`; `400` invalid email/action/transition/owner immutable; `401` unauthenticated; `403` non-owner or owner protected; `404` missing record on `reject`/`revoke`.
  - `GET /api/users/[uid]/portfolio` & `POST /api/users/[uid]/portfolio/actions` -> `401` unauthenticated; `403` if `!canAccessPortfolio` (`ACCESS_DENIED` / `EMAIL_UNVERIFIED` with `accessStatus`) OR if `user.uid !== [uid]` (`FORBIDDEN`, including App Owner).
  - `POST /api/test/auth` (only `AUTH_MODE=test`, else `404`) -> accepts `{ uid, email?, emailVerified? }` and sets/clears test cookies.
  - `POST /api/test/reset` (only `STORAGE_MODE=memory`, else `404`) -> accepts `{ uid?, email? }` to clear targeted portfolio and/or access request state (clears all only if both omitted).

## Operational constraints (NFRs)

- **Authorization & fail-closed default:** Every portfolio and admin endpoint enforces verified identity (`401`), approval status (`403`), owner role (`403`), and strict `user.uid === targetUid` ownership (`403`). Missing/empty `APP_OWNER_EMAIL` grants no owner privileges.
- **Zero cloud cost / Starter Tier compliance (`DEC-001`):** Local and CI test runs operate fully offline via in-memory/test seams; no billing account, paid API, or live GCP resource creation is triggered.
- **Determinism & isolation:** Playwright E2E runs with `fullyParallel: true`, `AUTH_MODE=test`, `STORAGE_MODE=memory`, and `APP_OWNER_EMAIL=owner@test.local`, exercising the real approval gate for every test user.
