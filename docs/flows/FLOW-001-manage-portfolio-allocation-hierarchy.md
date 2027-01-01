# FLOW-001 - Manage portfolio allocation hierarchy

## Goal

An Approved User creates, edits, deletes, and reviews a dynamic 4-level
portfolio allocation hierarchy (`Region -> Asset Class -> Strategy Bucket -> Asset`)
with multi-currency valuation consolidated into a Base Currency and local
`Atual %` vs. `Meta %` comparisons at every level.

## Actors

- Approved User (authenticated portfolio owner, including the App Owner)
- Authentication boundary (Firebase Auth Google Sign-In, see
  [DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md))
- Market data boundary (`MarketDataProvider`: on-demand free external APIs
  `brapi.dev`, `Finnhub`, and `Frankfurter` plus user `Manual Overrides`, see
  [DEC-002](../decisions/DEC-002-free-market-data-providers.md) and
  [FLOW-003](FLOW-003-refresh-market-data-quotes-and-fx.md#main-flow))

## Preconditions

- The application runs with Google Sign-In enabled and user-scoped persistence
  per [DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting](../decisions/DEC-001-tech-stack-and-hosting.md).
- Only explicitly Approved Users (or the configured App Owner) may access
  portfolio features per
  [RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)
  and [FLOW-002 - Request and manage user access approval](FLOW-002-manage-user-access-approval.md#main-flow).

## Main flow

Cite the main path as a whole as `FLOW-001/M`.

1. The user signs in with Google; unauthenticated visitors cannot view or edit
   portfolio data, only explicitly Approved Users (or the App Owner) can access
   portfolio features, and each Approved User—including the App Owner—accesses
   only their own portfolio
   ([DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md),
   [RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md),
   [FLOW-002 - Request and manage user access approval](FLOW-002-manage-user-access-approval.md#main-flow)).
2. The user opens their portfolio (empty on first visit, with an optional
   one-click spreadsheet-based starter template containing 0 positions) and
   reviews or configures the Base Currency (default `BRL`).
3. The user creates or renames Regions (choosing each Region's currency), Asset
   Classes, Strategy Buckets, and Assets (ticker-quoted or manual-value),
   enforcing the fixed 4-level semantic hierarchy, case-insensitive sibling
   name uniqueness, portfolio-wide ticker uniqueness, and numeric bounds
   ([RULE-001 - Portfolio hierarchy structure, uniqueness, and numeric bounds](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md)).
4. The user sets or edits local `Target Weight (Meta %)` (`0%` to `100%`) at
   any of the 4 levels; edits save freely while any parent with one or more
   children whose sibling `Meta %` sum differs from `100%` displays an explicit
   unbalanced-allocation warning
   ([RULE-002 - Sibling target weight balance](../rules/RULE-002-sibling-target-weight-balance.md)),
   and a Region's currency remains locked once it contains at least one asset
   ([RULE-001 - Portfolio hierarchy structure, uniqueness, and numeric bounds](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md)).
5. The user deletes empty nodes directly, or deletes a non-empty Region, Asset
   Class, or Strategy Bucket after explicit confirmation, cascade-deleting all
   descendants underneath.
6. The user enters or clears `Manual Overrides` for ticker-quoted asset quotes
   and foreign `FX Rates` or triggers an on-demand `Market Data Refresh` from
   free external APIs
   ([FLOW-003 - Refresh market data quotes and FX rates](FLOW-003-refresh-market-data-quotes-and-fx.md#main-flow),
   [RULE-005 - Market data refresh, override precedence, and daily quota](../rules/RULE-005-market-data-refresh-precedence-and-quota.md))
   and reviews local `Atual %` vs. `Meta %` at every level plus the
   consolidated portfolio total in Base Currency, with any missing quote or FX
   rate isolated as an explicit incomplete state rather than `NaN`
   ([RULE-003 - Multi-currency valuation and local allocation](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md)).

## Alternative paths

| ID | Step | Given | When | Then |
|---|---|---|---|---|
| A1 | 1 | A visitor is not signed in | The visitor navigates to the portfolio screen | No portfolio data is shown or writable; the Google Sign-In screen is presented ([DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md)) |
| A2 | 2 | A newly signed-in user has an empty portfolio | The user selects the optional starter template | An editable BR/EUA 4-level hierarchy modeled after the spreadsheet is created with 0 positions and can be freely renamed, edited, or deleted afterward |
| A3 | 5 | Strategy Bucket `Ações Dividendos` contains Asset `ITUB4` | The user requests deletion of `Ações Dividendos` | An explicit confirmation prompt is shown; canceling keeps `Ações Dividendos` and `ITUB4` intact, while confirming cascade-deletes both |
| A4 | 4 | Region `Brasil` uses currency `BRL` and contains Asset `ITUB4` | The user attempts to change `Brasil` currency to `USD` | The change is rejected and `Brasil` remains `BRL` ([RULE-001](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md)) |
| A5 | 1 | Approved User A owns a portfolio and Approved User B (or the App Owner) is signed in with a different account | User B (or the App Owner) attempts to read or modify User A's portfolio | Access is denied (`HTTP 403`); each user can only view and modify their own portfolio ([DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md), [RULE-004](../rules/RULE-004-approved-user-access-control.md)) |
| A6 | 1 | A visitor signs in with Google using a verified email that is neither the App Owner nor an Approved User (`pending`, `rejected`, or `revoked`) | The user opens the portfolio screen or calls any portfolio API route | No portfolio data is shown or writable; portfolio API routes return `HTTP 403`, and the UI displays the access-status screen ("Pending approval" or "Access denied" with "Request access again") plus Sign out ([RULE-004](../rules/RULE-004-approved-user-access-control.md), [FLOW-002](FLOW-002-manage-user-access-approval.md#main-flow)) |

## Outcome

- The Approved User's 4-level portfolio hierarchy, local `Meta %` targets,
  asset positions, and persisted API quotes or manual overrides are stored
  under their own account, displaying accurate local `Atual %` values, clear
  unbalanced-weight warnings, and explicit incomplete states whenever a quote
  or FX rate is missing.

## Boundaries

- **Cash (`Caixa`) is out of scope for Issue #2:** Confirmed reason — `Caixa`
  is used as "how much I should invest now" and will be modeled in a separate
  contribution feature (Issue #4).
- **External market-data / FX API refresh is governed separately:** Handled in
  [FLOW-003](FLOW-003-refresh-market-data-quotes-and-fx.md#main-flow),
  [RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md),
  and [DEC-002](../decisions/DEC-002-free-market-data-providers.md) behind
  `MarketDataProvider`.
- **B3 custody position import is governed separately:** Handled in
  [FLOW-004](FLOW-004-import-b3-positions.md#main-flow),
  [RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md),
  and [DEC-003](../decisions/DEC-003-b3-position-xlsx-import.md) via
  user-uploaded B3 Position `.xlsx` files.
- **Moving / re-parenting existing nodes across parents is out of scope for
  Issue #2:** Deferred to a later ticket; nodes are edited in place or
  deleted and recreated.
- **Rebalance action status (`Aguardar`/`Aportar`), contribution simulation
  (`Aporte`), and share-quantity rounding (`Quantidade a Alocar`) are out of
  scope for Issue #2:** To be specified in future tickets building on this
  hierarchy.

## Verification

| Path | Check |
|---|---|
| M | [portfolio-hierarchy.spec.ts](../../tests/e2e/portfolio-hierarchy.spec.ts) (`FLOW-001/M`) |
| A1 | [auth-and-isolation.spec.ts](../../tests/e2e/auth-and-isolation.spec.ts) (`FLOW-001/A1`) |
| A2 | [portfolio-hierarchy.spec.ts](../../tests/e2e/portfolio-hierarchy.spec.ts) (`FLOW-001/A2`) |
| A3 | [portfolio-hierarchy.spec.ts](../../tests/e2e/portfolio-hierarchy.spec.ts) (`FLOW-001/A3`) |
| A4 | [hierarchy-rules.spec.ts](../../tests/e2e/hierarchy-rules.spec.ts) (`FLOW-001/A4`) |
| A5 | [auth-and-isolation.spec.ts](../../tests/e2e/auth-and-isolation.spec.ts) (`FLOW-001/A5`) |
| A6 | [auth-and-isolation.spec.ts](../../tests/e2e/auth-and-isolation.spec.ts) (`FLOW-001/A6`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #12](https://github.com/VictorGVC/sigma-storm-wallet/pull/12) |
