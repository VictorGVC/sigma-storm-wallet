# DEC-002 - Free market-data and FX provider stack behind MarketDataProvider

## Decision

Back the `MarketDataProvider` port with **one official free external API per
market/concern**, invoked **only on explicit manual Market Data Refresh** and
persisted to Firestore with per-entry timestamps:

- **Brazilian equities (`BRL` Regions — B3 stocks, FIIs, B3 ETFs):**
  **`brapi.dev`** via environment variable `BRAPI_TOKEN` (stripping any
  optional `.SA` suffix; fetched sequentially to respect the free plan's
  1-concurrent-request limit).
- **US equities (`USD` Regions — US stocks, REITs, ETFs):** **`Finnhub`**
  (`/api/v1/quote`) via environment variable `FINNHUB_API_KEY`.
- **Foreign exchange rates (`FX Rates`, any foreign Region currency → Portfolio
  `Base Currency`):** **`Frankfurter`** (`https://api.frankfurter.dev/v2`,
  open-source, zero API key, 219 currencies).

Non-`BRL`/non-`USD` equity regions stay manual until real-world usage justifies
adding another provider, and non-owner `Approved Users` are capped at **2
refreshes per UTC day** (with the `App Owner` unlimited) to protect free quotas
while remaining strictly within the zero-billing guardrail of
[DEC-001](DEC-001-tech-stack-and-hosting.md).

## Context

- The source spreadsheet suffered cascading `#VALUE!` errors from fragile
  `IMPORTHTML` formulas ([spreadsheet-baseline.md](../research/spreadsheet-baseline.md)).
- [DEC-001](DEC-001-tech-stack-and-hosting.md) requires zero-cost Cloud Run
  Starter Tier hosting (no Cloud Scheduler, no Secret Manager, scale-to-zero
  single instance) and replicability via environment variables without credit
  cards or paid API subscriptions.
- No single official free API reliably covers both B3 (stocks + FIIs) and US
  equities at personal-portfolio volume without cloud-IP blocking or paid plans.
- `@VictorGVC` chose to start with one official free provider per region/concern
  (`brapi.dev`, `Finnhub`, `Frankfurter`) and evaluate real-world usage before
  adding extra fallback providers.

## Alternatives considered

| Alternative | Why it was not chosen |
|---|---|
| Single global API via Finnhub free tier alone | Finnhub's free tier covers US equities only; non-US tickers such as B3 `.SA` require a paid international market-data plan ($50+/month per market). |
| Single global API via Yahoo Finance (`v8/finance/chart`) | Unofficial endpoint with aggressive TLS/cloud-IP throttling (`HTTP 429` on shared GCP/Cloud Run egress IPs); deferred rather than relied on as primary or fallback until real usage shows a need. |
| Single global official API (EODHD, Marketstack, Alpha Vantage, Twelve Data) | Free tiers are too restrictive for a multi-asset BR/US portfolio (EODHD: 20 calls/day EOD only; Marketstack: 100 calls/month; Alpha Vantage: 25 calls/day with poor B3 FII coverage; Twelve Data: B3 requires a paid plan starting at $29/month). |
| `bolsai` for B3 quotes | Generous free daily cap (200 req/day) and strong FII coverage, but provides nightly end-of-day prices only; `brapi.dev` was preferred first for intraday (30-min) B3 quotes, with manual-only refreshes keeping usage inside 1,000 req/month. |
| `AwesomeAPI` for intraday FX | Offers intraday `USDBRL`, but imposes a monthly cap (10,000 req/month free) and potential key management; `Frankfurter` requires zero API keys, has no monthly quota, covers 219 currencies, and central-bank reference rates are sufficient for portfolio allocation. |
| Automatic page-load TTL refresh or scheduled background cron | Cloud Run Starter Tier has no free Cloud Scheduler, and automatic refreshes on every visit could exhaust `brapi.dev`'s 1,000 req/month free cap; explicit manual refresh with a 2/UTC-day limit for non-owners keeps quota predictable. |

## Consequences

- **Benefits:** Strictly $0/month with zero credit cards, zero unofficial web
  scraping, clean hexagonal separation behind `MarketDataProvider` (easy to swap
  or add regional providers later), deterministic stubbing in Playwright E2E
  tests, and full self-hosted replicability via optional `BRAPI_TOKEN` and
  `FINNHUB_API_KEY` environment variables.
- **Costs and limits accepted:**
  - `brapi.dev` free tier allows **1,000 requests/month**, 1 ticker per request,
    and **1 concurrent request** (requiring sequential `BRL` fetches so
    refreshes take a few seconds for larger B3 portfolios and can exhaust quota
    if refreshed excessively).
  - `Finnhub` free tier allows **60 calls/minute** (30 calls/sec cap) and is
    licensed for **personal use only** (aligned with private approved-user
    access under [RULE-004](../rules/RULE-004-approved-user-access-control.md),
    not commercial redistribution).
  - `Frankfurter` publishes central-bank reference FX rates once or a few times
    per business day rather than tick-by-tick intraday FX.
  - Because Cloud Run Starter Tier has no Secret Manager, `BRAPI_TOKEN` and
    `FINNHUB_API_KEY` are configured as Cloud Run environment variables (and
    `.env.local` locally).
  - Ticker-quoted Assets in Regions whose currency is neither `BRL` nor `USD`
    (for example `EUR`) have no automatic equity provider yet and rely on manual
    quotes until a provider is added.

## Related documents

- [DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting](DEC-001-tech-stack-and-hosting.md)
- [RULE-005 - Market data refresh, override precedence, and daily quota](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)
- [FLOW-003 - Refresh market data quotes and FX rates](../flows/FLOW-003-refresh-market-data-quotes-and-fx.md)
- [FLOW-001 - Manage portfolio allocation hierarchy](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md)

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #11](https://github.com/VictorGVC/sigma-storm-wallet/pull/11) |
