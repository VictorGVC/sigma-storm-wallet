# RULE-005 - Market data refresh, override precedence, and daily quota

> **External market-data and FX APIs are called only on an explicit user-triggered `Market Data Refresh` (never on portfolio load or routine hierarchy edits) by an authenticated `Approved User` or `App Owner` on their own `Portfolio` (`RULE-004`). Eligible `BRL` Ticker-quoted Assets route to `brapi.dev` (stripping any `.SA` suffix, sequentially), `USD` Ticker-quoted Assets route to `Finnhub`, and foreign Region `FX Rates` route to `Frankfurter`; `Manual-value Assets` are untouched, and non-`BRL`/`USD` tickers or unconfigured providers are skipped without crashing. `Manual Overrides` take precedence over API updates until explicitly cleared. Fetched values persist in the user's `Portfolio` with a `fetchedAt` timestamp and display a `Stale` indicator when older than 24 hours. Invalid or non-positive provider responses (`<= 0` or non-finite) and provider errors never overwrite valid last-known quotes and leave never-fetched items `Incomplete` (`RULE-003`) with an explicit failure summary. Non-owner `Approved Users` are limited to 2 refreshes per UTC day (the `App Owner` is unlimited), consuming 1 slot on every refresh attempt that invokes at least one external provider (even if all external calls fail) and 0 slots when nothing is eligible to fetch, rejecting excess requests with `HTTP 429` and zero external API calls.**

## Why

Explicit manual refresh paired with a 2-refresh-per-UTC-day cap for non-owner
users protects the free-tier monthly quota (`brapi.dev`: 1,000 requests/month,
1 concurrent request) and prevents retry storms while keeping hosting and data
strictly at $0 ([DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md),
[DEC-002](../decisions/DEC-002-free-market-data-providers.md)). Preserving
`Manual Overrides` avoids silently clobbering user corrections, rejecting
non-positive API prices guards against Finnhub's `c: 0` unknown-ticker payload,
and preserving last-known quotes with explicit staleness and failure summaries
prevents cascading valuation outages.

## Where it applies

- [FLOW-003 - Refresh market data quotes and FX rates, steps 1 to 5](../flows/FLOW-003-refresh-market-data-quotes-and-fx.md#main-flow):
  governs manual refresh execution, currency-based provider routing, Firestore
  persistence, `fetchedAt` timestamps, `Stale` (> 24 hours) indicators, and
  non-owner daily quota enforcement.
- [FLOW-003 - Refresh market data quotes and FX rates, alternatives A1 to A5](../flows/FLOW-003-refresh-market-data-quotes-and-fx.md#alternative-paths):
  governs `Manual Override` precedence and clearing, partial/total provider
  failure fallback, `HTTP 429` quota rejection, zero-slot no-op refreshes, and
  unsupported-currency or missing-key handling.
- [FLOW-001 - Manage portfolio allocation hierarchy, step 6](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md#main-flow):
  ensures portfolio loads and routine hierarchy edits read persisted API quotes
  and `Manual Overrides` without invoking external APIs, and ensures manual
  quote/FX edits record or clear `Manual Overrides`.

## Examples

| ID | Given | When | Then |
|---|---|---|---|
| E1 | Approved User's Portfolio has Base Currency `BRL`, Region `Brasil` (`BRL`) with `ITUB4` (`Qty 100`, no quote) and `Manual-value Asset` `Tesouro Selic` (`3000.00 BRL`), and Region `EUA` (`USD`) with `VOO` (`Qty 2`, no quote); providers return `ITUB4 = 34.50` (`brapi.dev`), `VOO = 610.00` (`Finnhub`), and `USD:BRL = 5.50` (`Frankfurter`) | User triggers `Market Data Refresh` | `brapi.dev`, `Finnhub`, and `Frankfurter` are called once per eligible symbol/pair; quotes (`ITUB4 = 34.50`, `VOO = 610.00`) and `USD:BRL = 5.50` persist with source `api` and a `fetchedAt` timestamp; `Tesouro Selic` remains `3000.00 BRL` untouched; valuation recalculates totals (`13,160.00 BRL`) and local `Atual %` without errors |
| E2 | Approved User's Portfolio has persisted API quote `ITUB4 = 34.50` with `fetchedAt` 30 hours ago and `VOO = 610.00` with `fetchedAt` 2 hours ago | User loads the portfolio (`GET /api/users/{uid}/portfolio`) and renames Region `Brasil` (`POST /api/users/{uid}/portfolio/actions`) | Zero external API calls are made; both persisted quotes remain in place; `ITUB4` displays a `Stale` indicator (> 24h old) alongside its timestamp, while `VOO` does not |
| E3 | Approved User's Portfolio has `ITUB4` with a `Manual Override` of `31.50` (and previous API quote `34.50`), `USD:BRL` with a `Manual Override` of `5.25`, and `VOO` without an override (`Finnhub` returns `620.00`) | User triggers `Market Data Refresh`, then clears the `Manual Override` on `ITUB4` and triggers `Market Data Refresh` again (`brapi.dev` returns `36.00`) | First refresh skips `ITUB4` and `USD:BRL` (preserving `31.50` and `5.25` marked `Manual`) while updating `VOO` to `620.00`; clearing `ITUB4`'s override restores its persisted API quote (`34.50`, or `Incomplete` if none exists) and removes the `Manual` lock; the second refresh updates `ITUB4` to `36.00` |
| E4 | Portfolio has `ITUB4` (`BRL`, no prior quote), `UNKNOWN99` (`BRL`, no prior quote), and `VOO` (`USD`, last-known API quote `600.00` fetched 30 hours ago); during refresh `brapi.dev` returns `35.00` for `ITUB4` and `404` for `UNKNOWN99`, while `Finnhub` returns `c: 0` (invalid/not found) for `VOO` | User triggers `Market Data Refresh` | `ITUB4` updates to `35.00`; `VOO` rejects `0` and preserves last-known `600.00` with its 30-hour-old timestamp and `Stale` indicator (never `0` or `NaN`); `UNKNOWN99` remains missing (`Incomplete` per `RULE-003`); an explicit failure summary lists `UNKNOWN99` and `VOO` |
| E5 | Portfolio has Base Currency `BRL`, Region `Europa` (`EUR`) containing Ticker-quoted Asset `ASML` (no manual override), and `Frankfurter` returns `EUR:BRL = 6.10` (or separately, `BRAPI_TOKEN` is unset for a `BRL` ticker) | User triggers `Market Data Refresh` | `EUR:BRL` updates to `6.10` via `Frankfurter`; `ASML` (unsupported equity currency `EUR`) or unconfigured-provider tickers are skipped without crashing, retain any existing quote or stay `Incomplete`, and are reported in the refresh notice |
| E6 | Non-owner Approved User `carol@example.com` has eligible ticker `ITUB4` (`0 / 2` refreshes used on UTC day `2026-12-30`), and App Owner `owner@example.com` also has `ITUB4` | Carol triggers refresh when all items are manual overrides (no eligible items); then triggers refresh #1 (provider fails for all symbols); then triggers refresh #2 (succeeds); then triggers refresh #3 on the same UTC day; separately, App Owner triggers 3 refreshes on the same UTC day | No-eligible refresh consumes `0` slots (`0 / 2` used) and makes `0` external calls; refresh #1 consumes slot 1 (`1 / 2`) even though external calls failed; refresh #2 consumes slot 2 (`2 / 2`); refresh #3 returns `HTTP 429` (`REFRESH_LIMIT_REACHED`), makes `0` external calls, and preserves saved values; next UTC day resets Carol's counter to `0 / 2`; App Owner succeeds on all 3+ refreshes on the same UTC day |
| E7 | Unauthenticated visitor, unapproved user `bob@example.com`, Approved User `carol@example.com`, and App Owner `owner@example.com` | Unauthenticated caller, `bob`, or `owner` (targeting `carol`'s `uid`) calls `POST /api/users/{carolUid}/portfolio/refresh-market-data` | Unauthenticated call returns `HTTP 401`; `bob` and `owner` targeting `carol`'s portfolio receive `HTTP 403`; zero external API calls are made and `carol`'s portfolio and quota remain untouched |

## Verification

| Example | Check |
|---|---|
| E1 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`RULE-005/E1`) |
| E2 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`RULE-005/E2`) |
| E3 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`RULE-005/E3`) |
| E4 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`RULE-005/E4`) |
| E5 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`RULE-005/E5`) |
| E6 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`RULE-005/E6`) |
| E7 | [market-data-refresh.spec.ts](../../tests/e2e/market-data-refresh.spec.ts) (`RULE-005/E7`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #11](https://github.com/VictorGVC/sigma-storm-wallet/pull/11) |
