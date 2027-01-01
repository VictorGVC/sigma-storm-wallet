# FLOW-003 - Refresh market data quotes and FX rates

## Goal

An Approved User (or the App Owner) explicitly refreshes unit `Quotes` for
eligible `Ticker-quoted Assets` and required foreign `FX Rates` from free
external APIs, persists the updated values with freshness timestamps, and
reviews updated portfolio valuation without losing manual overrides or crashing
on partial provider failures.

## Actors

- Approved User (authenticated portfolio owner, including the App Owner)
- External free market-data providers behind `MarketDataProvider`: `brapi.dev`
  (`BRL`), `Finnhub` (`USD`), and `Frankfurter` (`FX Rates`) per
  [DEC-002](../decisions/DEC-002-free-market-data-providers.md)
- Authentication and access-control boundary
  ([RULE-004](../rules/RULE-004-approved-user-access-control.md))

## Preconditions

- The caller is an authenticated `Approved User` (or `App Owner`) accessing
  their own `Portfolio`
  ([RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)).
- Free market-data provider endpoints/keys are configured via environment
  variables per [DEC-002 - Free market-data and FX provider stack behind MarketDataProvider](../decisions/DEC-002-free-market-data-providers.md)
  (or stubbed deterministically in automated E2E tests).

## Main flow

Cite the main path as a whole as `FLOW-003/M`.

1. The Approved User opens their portfolio workspace; the system displays
   persisted quotes, FX rates, last-updated timestamps, `Stale` badges for any
   API quote or FX rate older than 24 hours, and (for non-owner users) the
   remaining daily refresh quota without calling any external API on page load
   ([RULE-005 - Market data refresh, override precedence, and daily quota](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)).
2. The user clicks **"Refresh quotes"** to trigger an on-demand
   `Market Data Refresh` on their own portfolio.
3. The server verifies authentication and user-scoped portfolio access
   ([RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)),
   determines the eligible ticker symbols and foreign FX pairs (excluding
   `Manual-value Assets`, active `Manual Overrides`, and currencies without a
   configured equity provider), and verifies the daily UTC refresh quota for
   non-owner users (2 refreshes per UTC day; App Owner unlimited)
   ([RULE-005 - Market data refresh, override precedence, and daily quota](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)).
4. The server consumes 1 daily refresh slot for non-owner users and fetches
   eligible `BRL` tickers sequentially from `brapi.dev` (stripping any optional
   `.SA` suffix), `USD` tickers from `Finnhub`, and foreign `FX Rates` from
   `Frankfurter`, rejecting any non-positive or non-finite external value
   ([DEC-002](../decisions/DEC-002-free-market-data-providers.md),
   [RULE-005 - Market data refresh, override precedence, and daily quota](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)).
5. The server persists all successfully fetched quotes and FX rates with their
   `fetchedAt` timestamp to the user's `Portfolio`, recomputes consolidated
   totals and local `Atual %` values
   ([RULE-003 - Multi-currency valuation and local allocation](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md)),
   and returns the refreshed portfolio view, updated remaining quota, and any
   per-item warnings or notices.

## Alternative paths

| ID | Step | Given | When | Then |
|---|---|---|---|---|
| A1 | 3 | Portfolio has `ITUB4` with a `Manual Override` of `31.50` and `VOO` without an override (`Finnhub` returns `620.00`) | The user clicks "Refresh quotes", then clears the `Manual Override` on `ITUB4` and clicks "Refresh quotes" again (`brapi.dev` returns `36.00`) | The first refresh preserves `ITUB4` at `31.50` (`Manual`) while updating `VOO` to `620.00`; clearing `ITUB4`'s override removes the `Manual` lock and falls back to any persisted API quote (or `Incomplete`); the second refresh updates `ITUB4` to `36.00` ([RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)) |
| A2 | 4 | Portfolio has `ITUB4` (`BRL`), `UNKNOWN99` (`BRL`, never fetched), and `VOO` (`USD`, last-known API quote `600.00` fetched 30 hours ago); `brapi.dev` returns `35.00` for `ITUB4` and `404` for `UNKNOWN99`, and `Finnhub` returns `c: 0` or an error for `VOO` | The user clicks "Refresh quotes" | `ITUB4` updates to `35.00`; `VOO` preserves `600.00` with its 30-hour-old timestamp and `Stale` indicator (never overwritten with `0` or `NaN`); `UNKNOWN99` stays `Incomplete` ([RULE-003](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md)); an explicit warning summarizes the failed items, and 1 daily quota slot is still consumed for a non-owner user ([RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)) |
| A3 | 3 | Non-owner Approved User has already used `2 / 2` refreshes on the current UTC day (while the App Owner has also run 2 refreshes today) | The non-owner clicks "Refresh quotes" a 3rd time on the same UTC day (and separately, the App Owner clicks "Refresh quotes" a 3rd time) | The non-owner request is rejected with `HTTP 429` (`REFRESH_LIMIT_REACHED`), zero external API calls are made, existing quotes/FX remain intact, and the UI shows `0 / 2` refreshes remaining today; the App Owner's 3rd refresh succeeds normally ([RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)) |
| A4 | 3 | Portfolio has no eligible symbols or FX pairs to refresh (empty portfolio, only `Manual-value Assets`, or every ticker and FX pair has an active `Manual Override`) | The user clicks "Refresh quotes" | Zero external API calls are made, zero daily quota slots are consumed for a non-owner user, existing values remain unchanged, and an explicit notice explains there were no eligible items to refresh ([RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)) |
| A5 | 4 | Portfolio has Base Currency `BRL` and Region `Europa` (`EUR`) containing Ticker-quoted Asset `ASML` (or a `BRL`/`USD` ticker when its provider API key is not configured) | The user clicks "Refresh quotes" | `Frankfurter` still refreshes `EUR:BRL`, while unsupported-currency tickers (`ASML`) or unconfigured-provider tickers are skipped gracefully without crashing and listed in the refresh notice ([DEC-002](../decisions/DEC-002-free-market-data-providers.md), [RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)) |

## Outcome

- All eligible `Ticker-quoted Assets` and foreign `FX Rates` reflect fresh
  persisted API prices with timestamps, `Manual Overrides` and
  `Manual-value Assets` remain intact, any failed or unsupported items are
  explicitly surfaced without crashing valuation, and non-owner daily refresh
  usage is accurately tracked.

## Boundaries

- **No automatic external API fetches on page load, routine edits, or
  scheduled background jobs:** Confirmed choice to protect `brapi.dev`'s
  1,000 req/month free quota and stay within Cloud Run Starter Tier's no-billing
  boundary ([DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md),
  [DEC-002](../decisions/DEC-002-free-market-data-providers.md)).
- **No fixed-income price APIs (for example Tesouro Direto) in Issue #3:**
  `Manual-value Assets` remain user-entered balances.
- **No `Caixa` / cash contribution simulation:** Tracked separately in Issue #4.
- **B3 custody position import is governed separately:** Handled in
  [FLOW-004](FLOW-004-import-b3-positions.md#main-flow),
  [RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md),
  and [DEC-003](../decisions/DEC-003-b3-position-xlsx-import.md) (quantities
  only; ignores B3 closing prices and consumes zero refresh quota).
- **No paid API tiers or Yahoo Finance scraping fallback in Issue #3:** Deferred
  until real-world testing of `brapi.dev`, `Finnhub`, and `Frankfurter`.

## Verification

| Path | Check |
|---|---|
| M | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`FLOW-003/M`) |
| A1 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`FLOW-003/A1`) |
| A2 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`FLOW-003/A2`) |
| A3 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`FLOW-003/A3`) |
| A4 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`FLOW-003/A4`) |
| A5 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`FLOW-003/A5`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #12](https://github.com/VictorGVC/sigma-storm-wallet/pull/12) |
