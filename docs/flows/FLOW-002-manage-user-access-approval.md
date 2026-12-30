# FLOW-002 - Request and manage user access approval

## Goal

Allow unapproved signed-in Google users to request access and allow the App
Owner to review, approve, pre-approve by email, reject, or revoke user access
from an in-app Access Management panel.

## Actors

- Signed-in Google user (unapproved visitor or Approved User)
- App Owner (administrator configured via `APP_OWNER_EMAIL`)
- Authentication boundary (Firebase Auth Google Sign-In or `AUTH_MODE=test`,
  see [DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md))

## Preconditions

- The application runs with Google Sign-In enabled per
  [DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting](../decisions/DEC-001-tech-stack-and-hosting.md).
- `APP_OWNER_EMAIL` is configured in the server environment (missing or empty
  configuration fails closed with no owner privileges granted) and server-side
  access checks are enforced per
  [RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md).

## Main flow

Cite the main path as a whole as `FLOW-002/M`.

1. A first-time unapproved user signs in with Google using a verified email;
   the system automatically creates a `pending` Access Request keyed by
   normalized lowercase email, blocks all portfolio API routes (`HTTP 403`),
   and presents a "Pending approval" screen displaying their signed-in email,
   a status refresh action, and Sign out
   ([RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)).
2. The App Owner signs in with the verified email matching `APP_OWNER_EMAIL`,
   enters their own workspace, and opens the owner-only Access Management panel
   ([RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)).
3. The App Owner reviews the pending Access Request and clicks Approve,
   transitioning the user's Access Request status from `pending` to `approved`
   ([RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)).
4. The newly Approved User refreshes or signs in again and immediately gains
   access to their own Portfolio
   ([FLOW-001 - Manage portfolio allocation hierarchy, step 1](FLOW-001-manage-portfolio-allocation-hierarchy.md#main-flow)).

## Alternative paths

| ID | Step | Given | When | Then |
|---|---|---|---|---|
| A1 | 2 | The App Owner opens Access Management and `alice@example.com` has never signed in | The App Owner pre-approves `Alice@Example.com`, and Alice later signs in with Google as `alice@example.com` | The email is stored normalized in lowercase (`alice@example.com`) with status `approved`, and Alice enters her own Portfolio immediately on first sign-in without seeing a pending screen ([RULE-004](../rules/RULE-004-approved-user-access-control.md)) |
| A2 | 3 | `bob@example.com` has a `pending` Access Request | The App Owner clicks Reject, and Bob later views the app and clicks "Request access again" | Reject transitions Bob to `rejected` (portfolio APIs return `HTTP 403`; UI displays "Access denied" with "Request access again" and Sign out), and clicking "Request access again" transitions Bob back to `pending` ("Pending approval" screen) for owner review ([RULE-004](../rules/RULE-004-approved-user-access-control.md)) |
| A3 | 3 | Approved User `carol@example.com` has a saved Portfolio containing Region `Brasil` | The App Owner revokes `carol@example.com`, and later re-approves `carol@example.com` | Revocation immediately blocks Carol from portfolio UI and API routes (`HTTP 403`) and shows "Access denied" with "Request access again" and Sign out while preserving her saved Portfolio (`Brasil`); once re-approved, Carol regains access with `Brasil` intact ([RULE-004](../rules/RULE-004-approved-user-access-control.md)) |
| A4 | 2 | `carol@example.com` is an Approved User (not the App Owner), or `bob@example.com` is unapproved | The non-owner user attempts to open Access Management or call any owner access-management API endpoint | Access is denied with `HTTP 403`, and no access records are disclosed or modified ([RULE-004](../rules/RULE-004-approved-user-access-control.md)) |
| A5 | 3 | `owner@example.com` is configured as `APP_OWNER_EMAIL` | A request attempts to revoke or reject `owner@example.com`, or attempts to pre-approve a blank or malformed email address | The request is rejected with a validation or forbidden error, `owner@example.com` remains authorized, and existing access records remain unchanged ([RULE-004](../rules/RULE-004-approved-user-access-control.md)) |

## Outcome

- Only the App Owner and explicitly Approved Users can enter and mutate their
  own Portfolios (`FLOW-001`), while the App Owner manages pending requests,
  pre-approvals, rejections, and revocations in-app without touching other
  users' saved Portfolio data.

## Boundaries

- **Email and push notifications are out of scope for Issue #8:** Confirmed
  reason — users check their approval status in the app and the App Owner
  reviews requests in the in-app Access Management panel.
- **No cross-user Portfolio access for the App Owner:** Even the App Owner can
  only manage access status and cannot view or edit another user's Portfolio
  ([FLOW-001/A5](FLOW-001-manage-portfolio-allocation-hierarchy.md#alternative-paths)).
- **No multi-admin or role hierarchy beyond App Owner and Approved User:**
  Confirmed exclusion for Issue #8.
- **Test-mode parity (`AUTH_MODE=test`):** Automated E2E tests enforce the same
  approval gate using a configured test owner email rather than bypassing
  access control.
- **Defense-in-depth `firestore.rules`:** All Firestore access currently runs
  server-side via `firebase-admin`; Issue #8 includes a deny-all client
  `firestore.rules` file (`allow read, write: if false;`), with any deployment
  requiring explicit `@VictorGVC` approval.

## Verification

| Path | Check |
|---|---|
| M | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`FLOW-002/M`) |
| A1 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`FLOW-002/A1`) |
| A2 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`FLOW-002/A2`) |
| A3 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`FLOW-002/A3`) |
| A4 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`FLOW-002/A4`) |
| A5 | [access-control.spec.ts](../../tests/e2e/access-control.spec.ts) (`FLOW-002/A5`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #9](https://github.com/VictorGVC/sigma-storm-wallet/pull/9) |
