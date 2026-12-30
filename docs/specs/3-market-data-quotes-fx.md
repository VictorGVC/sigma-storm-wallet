# Spec: #3 - Automatic asset price and FX quote updates via free external API

Stored as `docs/specs/3-market-data-quotes-fx.md`, committed with the build PR,
and linked from the ticket.
Investigation: [Issue #3](https://github.com/VictorGVC/sigma-storm-wallet/issues/3)

## Readiness evidence

- **Human scenario answers and impact conclusions:** All confirmed behavioral
  decisions and the impact check are recorded in
  [Issue #3](https://github.com/VictorGVC/sigma-storm-wallet/issues/3).
- **Rule/decision per-file approval and independent review:** `@VictorGVC`
  explicitly approved all 5 knowledge files on
  `feat/issue-3-market-data-quotes-fx` (commit `dbb6ab6`):
  - [GLOSSARY.md](../../GLOSSARY.md)
  - [DEC-002 - Free market-data and FX provider stack behind MarketDataProvider](../decisions/DEC-002-free-market-data-providers.md)
  - [RULE-005 - Market data refresh, override precedence, and daily quota](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)
  - [FLOW-003 - Refresh market data quotes and FX rates](../flows/FLOW-003-refresh-market-data-quotes-and-fx.md)
  - [FLOW-001 - Manage portfolio allocation hierarchy](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md)
  - Solo-maintainer mode per [docs/harness.md](../harness.md): external
    second-developer review is unavailable unless a collaborator is added.
- **Blocking behavioral/contract questions:** None open. Deliberate exclusions
  are confirmed (no automatic fetches on page load, routine edits, or scheduled
  cron; no Yahoo Finance fallback or non-`BRL`/`USD` equity providers yet; no
  fixed-income price APIs; no `Caixa`/contribution simulation (#4) or B3
  custody sync (#7); no paid APIs or billing upgrades per `DEC-001`).
- **Confirmed scope/criteria, validation approach, and coverage gaps:** All 13
  new cases (`FLOW-003/M`, `FLOW-003/A1`–`A5`, `RULE-005/E1`–`E7`) are confirmed
  in Issue #3 and currently carry explicit `No linked check` gaps to be closed
  by tagged Playwright E2E tests in this PR (`npm run check:spec`,
  `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`,
  `npm run test:e2e`), plus a manual smoke test with live free keys
  (`BRAPI_TOKEN`, `FINNHUB_API_KEY`) and `Frankfurter`.

## Confirmed seams (confirmed by @VictorGVC)

1. **Pure Market-Data Domain Seam (`src/domain/market-data.ts` — new; backward-compatible extensions to `src/domain/portfolio.ts` and `src/domain/valuation.ts`):**
   Keeps existing `portfolio.marketData.quotes` and `portfolio.marketData.fxRates`
   as active `Manual Overrides` (zero destructive migration for existing
   Firestore portfolios) and adds optional `apiQuotes`, `apiFxRates`
   (`{ value: number; fetchedAt: string; provider: "brapi" | "finnhub" | "frankfurter" }`),
   and `refreshQuota` (`{ utcDate: string; count: number }`). Provides pure
   TypeScript helpers (zero Next.js, Firebase, or network imports) for
   override-vs-API resolution, 24-hour `Stale` detection, currency routing
   (`BRL` → `brapi.dev` with optional `.SA` stripping, `USD` → `Finnhub`,
   foreign FX → `Frankfurter`, other equity currencies skipped), external
   non-positive/non-finite (`<= 0`) rejection, last-known preservation, and
   non-owner 2-refreshes-per-UTC-day quota accounting.
   *Catches* precedence, routing, staleness, UTC day rollover, backward
   compatibility, and quota invariants in one pure module; *misses* real HTTP
   wire payloads and Firestore serialization.
2. **External Provider Seam (`MarketDataProvider` port in `src/application/ports.ts` + `CompositeMarketDataProvider` & `StubMarketDataProvider` in `src/adapters/market-data/`):**
   Replaces the read-on-every-request `getMarketData(portfolio)` pattern with
   an explicit batch-refresh method `fetchRefreshBatch(request)` so portfolio
   loads and hierarchy edits never touch external networks.
   Production `CompositeMarketDataProvider` calls `brapi.dev` **sequentially**
   (concurrency 1, `BRAPI_TOKEN`), `Finnhub` (`/api/v1/quote`,
   `FINNHUB_API_KEY`), and `Frankfurter` (`https://api.frankfurter.dev/v2`,
   keyless) with per-request timeouts and graceful skipping when an optional
   key is unset.
   Test-mode `StubMarketDataProvider` (`MARKET_DATA_MODE=stub` in
   `playwright.config.ts`) stores per-`uid` stubbed quotes/FX/errors/unconfigured
   providers and records exact call counts so parallel Playwright tests verify
   zero external calls on loads, edits, no-eligible refreshes, `429`, and
   `401`/`403`.
   *Catches* currency routing, sequential B3 calls, unconfigured keys,
   partial/total failures, Finnhub `c: 0` responses, and zero-external-call
   invariants offline; *misses* live vendor schema drift or upstream outages
   (covered by manual live smoke testing).
3. **Application Service Seam (`src/application/portfolio-service.ts` — changed):**
   `getPortfolioView(uid, options)` and `applyAction(uid, action, options)`
   evaluate strictly from persisted portfolio data (zero external calls) and
   return enriched quote/FX metadata (`source`, `fetchedAt`, `provider`,
   `stale`) plus `refreshQuota`.
   New `refreshMarketData(uid, options)` plans eligible symbols/FX pairs;
   returns immediately with 0 external calls and 0 quota slots consumed if
   nothing is eligible; rejects non-owners at `used >= 2` for the UTC day with
   `HTTP 429` (`REFRESH_LIMIT_REACHED`) and 0 external calls; otherwise
   increments the non-owner daily counter (even if all external calls fail,
   preventing retry storms), executes `fetchRefreshBatch`, merges valid
   results while preserving `Manual Overrides` and last-known API values,
   persists the updated `Portfolio`, and returns the refreshed view plus
   `refreshSummary` (`updated`, `failed`, `skipped`).
   *Catches* full refresh orchestration, quota consumption vs. no-op exemption,
   override protection, and partial-failure persistence; *misses* HTTP
   authentication headers and browser UI rendering.
4. **HTTP API & Test-Control Seam (`src/app/api/users/[uid]/portfolio/refresh-market-data/route.ts` — new; updated portfolio routes; `src/app/api/test/market-data/route.ts` — new; `src/app/api/test/reset/route.ts` — updated):**
   `POST /api/users/[uid]/portfolio/refresh-market-data` enforces `RULE-004`
   (`401` unauthenticated, `403` unapproved/unverified/cross-user including the
   App Owner) and returns `200` or `429`.
   Under `MARKET_DATA_MODE=stub` only (otherwise `404`),
   `POST /api/test/market-data` configures per-`uid` stub responses and
   inspects/resets recorded external call counts.
   Under `AUTH_MODE=test` only (ignored in production), per-request
   `x-test-now` ISO timestamps allow parallel Playwright tests to test >24h
   `Stale` indicators and UTC day rollover without mutating global server time.
   *Catches* `RULE-004` auth/isolation (`RULE-005/E7`), `HTTP 429` contract
   (`RULE-005/E6`), and deterministic parallel clock-dependent tests; *misses*
   Cloud Run cold-start egress latency.
5. **UI Delivery Seam (`src/app/components/PortfolioWorkspace.tsx`, `src/app/components/HierarchyTree.tsx` — changed; `tests/e2e/market-data-refresh.spec.ts` — new):**
   Adds a **"Refresh quotes"** button, daily quota indicator
   (`X / 2 refreshes left today` for non-owners; `Unlimited` for App Owner),
   and refresh status/warning banner (updated count, failed items, skipped
   unsupported/unconfigured items) to `PortfolioWorkspace`.
   Displays `Manual` / `API` source badge, last-updated timestamp, and `Stale`
   (>24h) badge on each ticker quote and FX pair, keeps quote/FX inputs synced
   after refresh, and ensures clearing a `Manual Override` reverts to any
   persisted API value (or `Incomplete`).
   *Catches* all 13 new cases end-to-end plus all 35 existing regression cases
   (`48/48`); *misses* visual layout outside Chromium.

## Changes

Every confirmed case from [Issue #3](https://github.com/VictorGVC/sigma-storm-wallet/issues/3)
maps to a change below:

| # | Behavior change | Where in the code | Cases | Seam / level | Test |
|---|---|---|---|---|---|
| 1 | Pure market-data domain model & invariants: backward-compatible `Portfolio.marketData` (`apiQuotes`, `apiFxRates`, `refreshQuota`), override precedence (`Manual` > `API` > missing), 24h `Stale` computation, currency routing (`.SA` stripping), external `<= 0` rejection, last-known preservation, UTC-day 2-refresh non-owner quota, and cascade-delete cleanup of `apiQuotes` | `src/domain/market-data.ts`, `src/domain/portfolio.ts`, `src/domain/valuation.ts` | `FLOW-003/M`, `FLOW-003/A1`–`A5`, `RULE-005/E1`–`E6` | Domain seam exercised end-to-end (Playwright) | `tests/e2e/market-data-refresh.spec.ts` |
| 2 | `MarketDataProvider` batch-refresh port, `CompositeMarketDataProvider` (`brapi.dev` sequential, `Finnhub`, `Frankfurter`), `StubMarketDataProvider` with per-`uid` fixtures & call counters, and container wiring (`MARKET_DATA_MODE=stub`) | `src/application/ports.ts`, `src/adapters/market-data/composite-market-data-provider.ts`, `src/adapters/market-data/stub-market-data-provider.ts`, `src/adapters/container.ts`, `.env.example`, `playwright.config.ts` | `FLOW-003/M`, `FLOW-003/A2`, `FLOW-003/A5`, `RULE-005/E1`, `RULE-005/E2`, `RULE-005/E4`, `RULE-005/E5` | External provider seam (Playwright, `MARKET_DATA_MODE=stub`) | `tests/e2e/market-data-refresh.spec.ts` |
| 3 | `PortfolioService` read-from-persisted-data evaluation (`getPortfolioView`, `applyAction`) and `refreshMarketData` orchestration (eligibility check, 0-slot no-op, UTC quota enforcement & retry-storm slot consumption, safe merge, Firestore persistence) | `src/application/portfolio-service.ts` | `FLOW-003/M`, `FLOW-003/A1`–`A5`, `RULE-005/E1`–`E6` | Application + persistence seam (Playwright, `STORAGE_MODE=memory`) | `tests/e2e/market-data-refresh.spec.ts` |
| 4 | Authenticated `POST /api/users/[uid]/portfolio/refresh-market-data` route enforcing `RULE-004` (`401`/`403`) and `HTTP 429`, updated portfolio `GET`/`POST` routes passing `isOwner` & test clock (`x-test-now`), and test-only `POST /api/test/market-data` + `reset` integration | `src/app/api/users/[uid]/portfolio/refresh-market-data/route.ts`, `src/app/api/users/[uid]/portfolio/route.ts`, `src/app/api/users/[uid]/portfolio/actions/route.ts`, `src/app/api/test/market-data/route.ts`, `src/app/api/test/reset/route.ts` | `FLOW-003/M`, `FLOW-003/A3`, `FLOW-003/A4`, `RULE-005/E2`, `RULE-005/E6`, `RULE-005/E7` | HTTP/API seam (Playwright) | `tests/e2e/market-data-refresh.spec.ts` |
| 5 | UI controls & indicators: "Refresh quotes" button, remaining daily quota badge, refresh feedback/warning banner, per-quote & per-FX `Manual`/`API` source badges, timestamps, `Stale` (>24h) badge, synced quote/FX inputs, and clear-override reversion | `src/app/components/PortfolioWorkspace.tsx`, `src/app/components/HierarchyTree.tsx` | `FLOW-003/M`, `FLOW-003/A1`–`A5`, `RULE-005/E1`–`E6` | UI delivery seam (Playwright) | `tests/e2e/market-data-refresh.spec.ts` |
| 6 | Update `## Verification` tables in `FLOW-003` and `RULE-005` with verified Playwright test links once all tests pass | `docs/flows/FLOW-003-refresh-market-data-quotes-and-fx.md`, `docs/rules/RULE-005-market-data-refresh-precedence-and-quota.md` | All 13 new cases (`FLOW-003/M`, `FLOW-003/A1`–`A5`, `RULE-005/E1`–`E7`) | Spec-first validator | `node scripts/check-spec-first.mjs --mode=project --strict --report -` |

## No code change

- [DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting](../decisions/DEC-001-tech-stack-and-hosting.md): holds unchanged (zero billing; no Cloud Scheduler or Secret Manager added).
- [RULE-001](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md), [RULE-002](../rules/RULE-002-sibling-target-weight-balance.md), [RULE-003](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md), [RULE-004](../rules/RULE-004-approved-user-access-control.md), and [FLOW-002](../flows/FLOW-002-manage-user-access-approval.md): hold unchanged (verified via existing 35 E2E tests).
- `firestore.rules`: no schema/collection change needed because API quotes, FX rates, and daily refresh quota live inside the existing user-scoped `users/{uid}/portfolios/default` document accessed server-side via `firebase-admin`.
- Deliberate exclusions (page-load auto-refresh, cron jobs, Yahoo Finance fallback, fixed-income price APIs, `Caixa`, B3 custody sync, paid tiers) intentionally have no code in Issue #3.

## Tasks

- [ ] Move Issue #3 to `implement` (when `/build #3` is requested), configure `MARKET_DATA_MODE=stub` in `playwright.config.ts`, document `BRAPI_TOKEN` and `FINNHUB_API_KEY` in `.env.example`, and add E2E helpers for market-data stubbing and `x-test-now` clock control (changes #2, #4 prep).
- [ ] Write failing Playwright E2E tests first in `tests/e2e/market-data-refresh.spec.ts` covering all 13 confirmed cases (`FLOW-003/M`, `FLOW-003/A1`–`A5`, `RULE-005/E1`–`E7`) with exact `Given / When / Then` assertions (changes #1–#5).
- [ ] Implement pure domain module `src/domain/market-data.ts` and backward-compatible extensions to `src/domain/portfolio.ts` and `src/domain/valuation.ts` (changes #1).
- [ ] Implement `MarketDataProvider` port, `CompositeMarketDataProvider` (`brapi.dev` sequential, `Finnhub`, `Frankfurter`), `StubMarketDataProvider`, and DI container wiring; remove obsolete `ManualMarketDataProvider` if unused (changes #2).
- [ ] Update `PortfolioService` with read-only persisted evaluation and `refreshMarketData` orchestration, add `POST /api/users/[uid]/portfolio/refresh-market-data`, update portfolio routes, and add test-only `POST /api/test/market-data` + `reset` cleanup (changes #3, #4).
- [ ] Implement UI controls and badges in `PortfolioWorkspace.tsx` and `HierarchyTree.tsx` (changes #5).
- [ ] Update `## Verification` links in `FLOW-003` and `RULE-005`; run `lint`, `format:check`, `typecheck`, `build`, `test:e2e`, and strict `check-spec-first.mjs`; open PR with test list and move Issue #3 to `validate` (changes #6).

**PRs:** **One PR for Issue #3** (confirmed by `@VictorGVC` alongside all 5 seams). Because `.github/workflows/spec-first.yml` runs `check-spec-first.mjs --mode=project --strict` on every PR, shipping all 13 new cases together with passing tagged Playwright E2E tests keeps CI green at 48/48.

Preparing this spec does not authorize implementation, merging, deployment,
database migration, or infrastructure apply.

## Risks

- **`brapi.dev` free-tier concurrency (`1` simultaneous request) and monthly cap (`1,000 req/month`):** `CompositeMarketDataProvider` must execute `BRL` requests strictly sequentially (`for ... of`, never `Promise.all`) so refreshing multiple B3 tickers does not trigger `HTTP 429`. Manual-only refresh + 2/UTC-day non-owner cap protects the monthly budget.
- **Finnhub unknown-ticker `HTTP 200` with `c: 0`:** Handled in both adapter and pure domain (`isValidExternalPrice(v) => typeof v === "number" && Number.isFinite(v) && v > 0`), ensuring unknown tickers never overwrite valid last-known quotes with `0`.
- **Backward compatibility with existing Firestore portfolios:** Existing saved portfolios lack `apiQuotes`, `apiFxRates`, and `refreshQuota`. Domain readers must default missing fields cleanly (`?? {}` / `undefined`) so existing users' saved manual quotes/FX continue working seamlessly as `Manual Overrides`.
- **Parallel Playwright test interference (`fullyParallel: true`):** `StubMarketDataProvider` keys stub fixtures and call counters strictly by `uid` (never global shared state), and `x-test-now` is read per request only when `AUTH_MODE=test` (never mutating global `Date` or `process.env`).
- **Clearing a `Manual Override` vs. existing E2E tests:** In existing tests (`FLOW-001`, `RULE-003`), no API quote exists, so clearing a manual quote still results in `Incomplete` — preserving 100% compatibility with all 35 existing tests. When an API quote *does* exist, clearing the manual override reverts to the persisted API quote as required by `RULE-005/E3`.
- **Unconfigured `BRAPI_TOKEN` or `FINNHUB_API_KEY` in production or local dev:** Never crash startup or refresh; skip the unconfigured market with an explicit item notice while still refreshing configured markets and keyless `Frankfurter` FX.

## Contracts and state transitions

- **Persisted `Portfolio.marketData` shape (backward-compatible inside `users/{uid}/portfolios/default`):**
  ```ts
  export type MarketDataProviderId = "brapi" | "finnhub" | "frankfurter";

  export interface ApiMarketEntry {
    value: number;
    fetchedAt: string; // ISO-8601 UTC timestamp
    provider: MarketDataProviderId;
  }

  export interface DailyRefreshQuotaState {
    utcDate: string; // "YYYY-MM-DD" in UTC
    count: number;
  }

  export interface PortfolioMarketData {
    quotes: Record<string, number>;       // Active Manual Overrides (existing field)
    fxRates: Record<string, number>;      // Active Manual Overrides (existing field)
    apiQuotes?: Record<string, ApiMarketEntry>;
    apiFxRates?: Record<string, ApiMarketEntry>;
    refreshQuota?: DailyRefreshQuotaState;
  }
  ```
- **Effective quote / FX resolution (`Manual Override` > `API` > missing):**
  - If `quotes[ticker]` is a valid finite number `>= 0` → `source: "manual"`, `stale: false`, `fetchedAt: null`.
  - Else if `apiQuotes[ticker]` has finite `value > 0` → `source: "api"`, `fetchedAt`, `provider`, `stale: nowMs - Date.parse(fetchedAt) > 24 * 60 * 60 * 1000`.
  - Else → `unitQuote: null`, `source: null`, `incomplete: true` (`RULE-003`).
  - Same precedence for `fxRates[pair]` (`> 0`) vs. `apiFxRates[pair]` (`> 0`).
  - Deleting an asset/bucket/class/region cleans up both `quotes[ticker]` and `apiQuotes[ticker]`.
- **External provider HTTP contracts (`CompositeMarketDataProvider`):**
  - `brapi.dev` (`BRL` tickers, sequential, `.SA` stripped): `GET https://brapi.dev/api/quote/{SYMBOL}` with header `Authorization: Bearer ${BRAPI_TOKEN}`; reads `results[0].regularMarketPrice` (must be finite `> 0`).
  - `Finnhub` (`USD` tickers): `GET https://finnhub.io/api/v1/quote?symbol={SYMBOL}` with header `X-Finnhub-Token: ${FINNHUB_API_KEY}`; reads `c` (must be finite `> 0`).
  - `Frankfurter` (foreign FX pairs `from -> to`): `GET https://api.frankfurter.dev/v2/rate/{from}/{to}` (no API key); reads `rate` (must be finite `> 0`).
- **REST endpoints:**
  - `GET /api/users/[uid]/portfolio` → `200 { portfolio, evaluation, refreshQuota }` (0 external calls; `401`/`403` per `RULE-004`).
  - `POST /api/users/[uid]/portfolio/actions` → `200 { portfolio, evaluation, refreshQuota }` (0 external calls; `400`/`401`/`403`).
  - `POST /api/users/[uid]/portfolio/refresh-market-data` →
    - `401 { error, code: "UNAUTHENTICATED" }` (0 external calls)
    - `403 { error, code: "ACCESS_DENIED" | "EMAIL_UNVERIFIED" | "FORBIDDEN" }` (0 external calls)
    - `429 { error, code: "REFRESH_LIMIT_REACHED", refreshQuota }` (non-owner `used >= 2` on current UTC date; 0 external calls)
    - `200 { portfolio, evaluation, refreshQuota, refreshSummary: { updatedTickers, updatedFxPairs, failed, skipped, consumedQuota } }`
  - `POST /api/test/market-data` (only when `MARKET_DATA_MODE=stub`, else `404`) → configure per-`uid` stub responses or read recorded external call counts.

## Operational constraints (NFRs)

- **Authorization & user isolation (`RULE-004`, `RULE-005/E7`):** Refresh endpoint enforces verified identity (`401`), approval (`403`), and strict `user.uid === targetUid` ownership (`403`, including App Owner targeting another user) before checking quota or invoking any provider.
- **External API resilience & timeouts:** Every outbound HTTP call uses an explicit `AbortSignal.timeout(8_000)` and per-symbol error isolation so one slow or failing provider never crashes the refresh or blocks other providers.
- **Zero-cost & Cloud Run Starter Tier compliance (`DEC-001`, `DEC-002`):** Zero paid plans, zero Cloud Scheduler, zero Secret Manager; all CI/E2E runs execute 100% offline via `MARKET_DATA_MODE=stub` and `STORAGE_MODE=memory`.
- **Determinism & parallel test isolation:** Playwright runs with `fullyParallel: true`, `AUTH_MODE=test`, `STORAGE_MODE=memory`, `MARKET_DATA_MODE=stub`, per-`uid` stubs, and per-request `x-test-now` headers.
