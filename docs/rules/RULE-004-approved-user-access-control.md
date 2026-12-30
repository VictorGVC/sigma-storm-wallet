# RULE-004 - Approved-user access control and owner approval

> **Only the configured `App Owner` (matching `APP_OWNER_EMAIL`, case-insensitive, verified email) and explicitly `Approved Users` (matching an `approved` Access Request by case-insensitive verified email) may access portfolio UI or portfolio API routes; unauthenticated requests fail with `HTTP 401`, authenticated unapproved users (`pending`, `rejected`, `revoked`, or unverified email) are blocked from all portfolio routes with `HTTP 403`, first-time unapproved sign-in auto-creates a `pending` request, rejected/revoked users retain their saved `Portfolio` data and may submit a new `pending` request, only the `App Owner` may view or mutate access records, the `App Owner` cannot be revoked or rejected, and missing/empty `APP_OWNER_EMAIL` fails closed with no owner privileges granted.**

## Why

Personal financial portfolios must stay private to users explicitly trusted by
the app owner rather than open to any Google account. Bootstrapping the App
Owner via `APP_OWNER_EMAIL` keeps self-hosted deployments replicable
([DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md)) while preventing
accidental owner lockout, and preserving saved Portfolio data on revocation
avoids irreversible data loss if access is paused and later restored.

## Where it applies

- [FLOW-001 - Manage portfolio allocation hierarchy, step 1](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md#main-flow):
  gates entry to portfolio UI and API routes so only Approved Users (and the
  App Owner) access their own Portfolio.
- [FLOW-001 - Manage portfolio allocation hierarchy, alternatives A1, A5, and A6](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md#alternative-paths):
  enforces `HTTP 401` for unauthenticated callers, `HTTP 403` for cross-user
  portfolio access (including by the App Owner), and `HTTP 403` plus the
  access-status screen for authenticated unapproved users.
- [FLOW-002 - Request and manage user access approval, steps 1 to 4](../flows/FLOW-002-manage-user-access-approval.md#main-flow):
  governs auto-creation of `pending` Access Requests on first unapproved
  sign-in and owner approval into `approved` status.
- [FLOW-002 - Request and manage user access approval, alternatives A1 to A5](../flows/FLOW-002-manage-user-access-approval.md#alternative-paths):
  governs case-insensitive email pre-approval, rejection and re-request,
  revocation with data preservation, owner-only Access Management protection,
  self-lockout protection, and fail-closed owner configuration.

## Examples

| ID | Given | When | Then |
|---|---|---|---|
| E1 | `APP_OWNER_EMAIL=owner@example.com` and `newuser@example.com` has no Access Request | `newuser@example.com` signs in with a verified Google account and calls `GET /api/users/{uid}/portfolio` and `POST /api/users/{uid}/portfolio/actions` | A `pending` Access Request is auto-created for `newuser@example.com`, both portfolio API calls return `HTTP 403`, and the UI shows "Pending approval" with their email and Sign out (no portfolio workspace rendered) |
| E2 | `newuser@example.com` has a `pending` Access Request and `owner@example.com` is signed in as App Owner | `owner@example.com` approves `newuser@example.com`, then `newuser@example.com` accesses their own Portfolio | Status transitions to `approved`, `newuser@example.com` can read and mutate their own Portfolio (`HTTP 200`), and remains blocked (`HTTP 403`) from any other user's Portfolio |
| E3 | `owner@example.com` is signed in as App Owner and `alice@example.com` has never signed in | `owner@example.com` pre-approves `Alice@Example.com`, and Alice later signs in with verified email `alice@example.com` | The record is stored normalized as `alice@example.com` (`approved`), and Alice immediately enters her own Portfolio (`HTTP 200`) on first sign-in with no pending screen |
| E4 | `bob@example.com` has a `pending` Access Request | `owner@example.com` rejects `bob@example.com`, then Bob visits the app and clicks "Request access again" | After rejection, status is `rejected`, portfolio APIs return `HTTP 403`, and Bob sees "Access denied" with "Request access again" and Sign out; clicking "Request access again" transitions status back to `pending` and shows "Pending approval" |
| E5 | Approved User `carol@example.com` has a saved Portfolio containing Region `Brasil` | `owner@example.com` revokes `carol@example.com`, then later re-approves `carol@example.com` | Immediately on revoke, Carol's portfolio API calls return `HTTP 403` and the UI shows "Access denied" with "Request access again" and Sign out; after re-approval, Carol's portfolio API returns `HTTP 200` with Region `Brasil` intact |
| E6 | `carol@example.com` is an Approved User (non-owner), `bob@example.com` is unapproved, and `owner@example.com` is App Owner | Carol or Bob calls owner access-management endpoints (`GET` or `POST /api/admin/access*`), or `owner@example.com` calls `GET /api/users/{carolUid}/portfolio` | All non-owner admin calls return `HTTP 403` without disclosing or mutating access records, and the App Owner's attempt to read Carol's Portfolio returns `HTTP 403` |
| E7 | `APP_OWNER_EMAIL=owner@example.com` (and separately, an environment with `APP_OWNER_EMAIL` unset/empty or a token whose email is unverified) | A request attempts to revoke or reject `owner@example.com`; or a user signs in when `APP_OWNER_EMAIL` is unset/empty; or a caller presents a token without a verified email | Revoking/rejecting `owner@example.com` is rejected and the owner stays authorized; when `APP_OWNER_EMAIL` is unset/empty, no user receives owner privileges and unapproved users receive `HTTP 403`; unverified-email tokens receive `HTTP 403` |

## Verification

| Example | Check |
|---|---|
| E1 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`RULE-004/E1`) |
| E2 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`RULE-004/E2`) |
| E3 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`RULE-004/E3`) |
| E4 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`RULE-004/E4`) |
| E5 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`RULE-004/E5`) |
| E6 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`RULE-004/E6`) |
| E7 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`RULE-004/E7`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #9](https://github.com/VictorGVC/sigma-storm-wallet/pull/9) |
