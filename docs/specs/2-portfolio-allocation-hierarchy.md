# Spec: #2 - Dynamic portfolio allocation hierarchy across all asset types

Stored as `docs/specs/2-portfolio-allocation-hierarchy.md`, committed with the
build PR, and linked from the ticket.
Investigation: [Issue #2](https://github.com/VictorGVC/sigma-storm-wallet/issues/2)

## Readiness evidence

- **Human scenario answers and impact conclusions:** All 17 behavioral and
  capture decisions (Q1–Q17) and the impact check are recorded in
  [Issue #2](https://github.com/VictorGVC/sigma-storm-wallet/issues/2).
- **Rule/decision per-file approval and independent review:** `@VictorGVC`
  explicitly approved all 5 drafted records on `feat/issue-2-portfolio-hierarchy`
  (commit `eb7f013`):
  - [GLOSSARY.md](../../GLOSSARY.md)
  - [FLOW-001 - Manage portfolio allocation hierarchy](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md)
  - [RULE-001 - Portfolio hierarchy structure, uniqueness, and numeric bounds](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md)
  - [RULE-002 - Sibling target weight balance](../rules/RULE-002-sibling-target-weight-balance.md)
  - [RULE-003 - Multi-currency valuation and local allocation](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md)
  - Solo-maintainer mode per [docs/harness.md](../harness.md): external
    second-developer review is unavailable unless a collaborator is added.
- **Blocking behavioral/contract questions:** None open. Four deliberate
  exclusions are confirmed (`Caixa` tracked in
  [Issue #4](https://github.com/VictorGVC/sigma-storm-wallet/issues/4), live
  external market-data / FX API in #3, moving/re-parenting existing nodes, and
  rebalance/rounding rules).
- **Confirmed scope/criteria, validation approach, and coverage gaps:** All 21
  cases (`FLOW-001/M`, `FLOW-001/A1`–`A5`, `RULE-001/E1`–`E6`,
  `RULE-002/E1`–`E4`, `RULE-003/E1`–`E5`) are confirmed in Issue #2 and
  currently carry `No linked check` gaps to be closed by tagged Playwright E2E
  tests in this PR (`npm run check:spec --strict`, `npm run lint`,
  `npm run format:check`, `npm run typecheck`, `npm run build`,
  `npm run test:e2e`).

## Confirmed seams (confirmed by @VictorGVC)

1. **HTTP/UI delivery seam (`src/app/` + Playwright `tests/e2e/`):** Exercises
   browser interactions, forms, confirmation dialogs, and Next.js App Router API
   routes (`/api/users/[uid]/portfolio`, `/api/users/[uid]/portfolio/actions`).
   *Catches* real UI, routing, rendering, auth-wall, and HTTP-status regressions
   (`401`/`403`/`400`); *misses* live Google OAuth popup mechanics and live
   Firestore network behavior.
2. **Pure domain seam (`src/domain/portfolio.ts`, `src/domain/valuation.ts`,
   `src/domain/starter-template.ts`):** Pure TypeScript invariants, sibling
   `Meta %` balance warnings, and multi-currency local valuation exercised
   through the app seam (zero Next.js, Firebase, or network imports).
   *Catches* math, uniqueness, currency-lock, and missing-quote/FX isolation
   bugs in one place; *misses* persistence serialization and auth transport.
3. **Persistence seam (`PortfolioRepository` port ->
   `FirestorePortfolioRepository` prod adapter / `InMemoryPortfolioRepository`
   test adapter when `STORAGE_MODE=memory`):** User-scoped portfolio storage
   (`users/{uid}/portfolios/default`).
   *Catches* read, write, delete, cascade, and per-user isolation flows
   deterministically with zero cloud cost in CI; *misses* Firestore security-rule
   syntax and live Firestore quota/latency edge cases (to be audited when
   deploying live Firestore).
4. **Authentication seam (`AuthVerifier` port -> `FirebaseAuthVerifier` prod
   adapter / `TestAuthVerifier` test adapter when `AUTH_MODE=test`):** Resolves
   the authenticated `uid` on every request and disables test auth outside
   `AUTH_MODE=test`.
   *Catches* login wall (`FLOW-001/A1`), authenticated CRUD (`FLOW-001/M`), and
   cross-user denial (`FLOW-001/A5`) without real Google credentials; *misses*
   live Firebase Google Sign-In popup and token refresh behavior.
5. **Market data seam (`MarketDataProvider` port -> `ManualMarketDataProvider`
   in Issue #2):** Supplies unit quotes and foreign `FX Rate` values from
   user-entered portfolio entries.
   *Catches* valuation, missing-quote, and missing-FX isolation (`RULE-003`)
   deterministically and keeps Issue #3's free external API plug-in cleanly
   decoupled; *misses* external HTTP rate limits and provider outages (owned by
   #3).

## Changes

Every confirmed case from [Issue #2](https://github.com/VictorGVC/sigma-storm-wallet/issues/2)
maps to a change below:

| # | Behavior change | Where in the code | Cases | Seam / level | Test |
|---|---|---|---|---|---|
| 1 | Auth gate (Google Sign-In wall) and per-user ownership enforcement (`401`/`403`) | `src/application/ports.ts`, `src/adapters/auth/*`, `src/app/api/users/[uid]/portfolio/**`, `src/app/page.tsx` | `FLOW-001/A1`, `FLOW-001/A5` | End-to-end (Playwright, `AUTH_MODE=test`) | `tests/e2e/auth-and-isolation.spec.ts` |
| 2 | Empty initial portfolio and optional editable BR/EUA starter template (0 positions, excluding `Caixa`) | `src/domain/starter-template.ts`, `src/application/portfolio-service.ts`, `src/app/components/PortfolioWorkspace.tsx` | `FLOW-001/M`, `FLOW-001/A2` | End-to-end (Playwright) | `tests/e2e/portfolio-hierarchy.spec.ts` |
| 3 | 4-level hierarchy CRUD (`Region -> Asset Class -> Strategy Bucket -> Asset`), ticker-quoted and manual-value modes, sibling name uniqueness, portfolio-wide ticker uniqueness, Region currency lock, and numeric bounds | `src/domain/portfolio.ts`, `src/app/api/users/[uid]/portfolio/actions/route.ts`, `src/app/components/**` | `FLOW-001/M`, `FLOW-001/A4`, `RULE-001/E1`, `RULE-001/E2`, `RULE-001/E3`, `RULE-001/E4`, `RULE-001/E5`, `RULE-001/E6` | End-to-end (Playwright) | `tests/e2e/hierarchy-rules.spec.ts` |
| 4 | Explicit confirmation and cascade deletion of non-empty Regions, Asset Classes, and Strategy Buckets | `src/domain/portfolio.ts`, `src/app/components/DeleteConfirmDialog.tsx` | `FLOW-001/A3` | End-to-end (Playwright) | `tests/e2e/portfolio-hierarchy.spec.ts` |
| 5 | Free saving of local `Meta %` (`0%`–`100%`) and explicit unbalanced-allocation warning (under, over, balanced, empty) | `src/domain/valuation.ts`, `src/app/components/HierarchyTree.tsx` | `RULE-002/E1`, `RULE-002/E2`, `RULE-002/E3`, `RULE-002/E4` | End-to-end (Playwright) | `tests/e2e/target-weights.spec.ts` |
| 6 | Multi-currency consolidation into Base Currency, manual quote & FX entry (`MarketDataProvider`), local `Atual %` (`0%` on `0` parent value), and missing quote/FX incomplete-state isolation without `NaN` | `src/domain/valuation.ts`, `src/adapters/market-data/manual-market-data-provider.ts`, `src/app/components/**` | `FLOW-001/M`, `RULE-003/E1`, `RULE-003/E2`, `RULE-003/E3`, `RULE-003/E4`, `RULE-003/E5` | End-to-end (Playwright) | `tests/e2e/valuation.spec.ts` |
| 7 | Test harness and CI wiring (`playwright.config.ts` `webServer.env` setting `AUTH_MODE=test`, `NEXT_PUBLIC_AUTH_MODE=test`, `STORAGE_MODE=memory`; test-only reset route `/api/test/reset` gated on `STORAGE_MODE=memory`) | `playwright.config.ts`, `src/adapters/memory/*`, `src/app/api/test/reset/route.ts` | All 21 cases | End-to-end test harness | Playwright suite setup |
| 8 | Update `## Verification` tables in `FLOW-001` and `RULE-001`..`RULE-003` with verified test file links once tests pass | `docs/flows/FLOW-001-manage-portfolio-allocation-hierarchy.md`, `docs/rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md`, `docs/rules/RULE-002-sibling-target-weight-balance.md`, `docs/rules/RULE-003-multi-currency-valuation-and-local-allocation.md` | All 21 cases | Spec-first validator | `npm run check:spec` (`--strict`) |

## No code change

- [DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting](../decisions/DEC-001-tech-stack-and-hosting.md): holds unchanged.
- [docs/research/spreadsheet-baseline.md](../research/spreadsheet-baseline.md): remains an unverified research archive; only confirmed behavior in `FLOW-001` and `RULE-001`–`RULE-003` is implemented.
- Deliberate exclusions (`Caixa` tracked in
  [Issue #4](https://github.com/VictorGVC/sigma-storm-wallet/issues/4), live
  external market-data / FX API in #3, moving/re-parenting existing nodes, and
  rebalance/rounding rules) intentionally have no code in Issue #2.

## Tasks

- [ ] Install dependencies (`npm ci`), read relevant Next.js 16 local guides in `node_modules/next/dist/docs/` per `AGENTS.md`, and configure `playwright.config.ts` `webServer.env` for deterministic test seams (changes #7).
- [ ] Write failing Playwright E2E tests first covering all 21 tagged cases (`@FLOW-001/M`, `@FLOW-001/A1`–`A5`, `@RULE-001/E1`–`E6`, `@RULE-002/E1`–`E4`, `@RULE-003/E1`–`E5`) (changes #1–#6).
- [ ] Implement pure domain modules in `src/domain/` (`portfolio.ts`, `valuation.ts`, `starter-template.ts`) with zero Next.js, Firebase, or network imports (changes #2–#6).
- [ ] Implement application ports, use cases, `ManualMarketDataProvider`, `InMemoryPortfolioRepository` + `TestAuthVerifier` (test-mode gated), and `FirestorePortfolioRepository` + `FirebaseAuthVerifier` adapters wired via env vars (changes #1, #6, #7).
- [ ] Implement Next.js App Router API routes (`/api/users/[uid]/portfolio`, `/api/users/[uid]/portfolio/actions`, test-only `/api/test/reset`) and portfolio workspace UI components (changes #1–#6).
- [ ] Run full `test-run` (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`, `npm run test:e2e`, `npm run check:spec`) and update `## Verification` links in `FLOW-001` and `RULE-001`–`RULE-003` (changes #8).

**PRs:** **One PR for Issue #2** (recommended for `--strict` CI compliance; awaiting `@VictorGVC` go-ahead). All 5 seams above are confirmed by `@VictorGVC`. Because `.github/workflows/spec-first.yml` runs `check-spec-first.mjs --mode=project --strict` on every push and PR, all 21 confirmed cases in the approved knowledge docs must ship with passing tagged Playwright E2E tests in the same PR.

Implementation starts once `@VictorGVC` confirms the 1-PR strategy and gives the go-ahead. Merging, deployment, database migration, and infrastructure apply remain separately gated on explicit human approval.

## Risks

- **Floating-point precision on `Meta %` sums** (for example `33.33 + 33.33 + 33.34` or `0.1 + 0.2`): mitigate by normalizing weights to integer basis points or fixed-precision decimal tolerance (`1e-6` / 4-decimal rounding) in `src/domain/valuation.ts`.
- **Accidental exposure of test-auth or reset endpoints in production:** hard-guard on server environment checks (`AUTH_MODE === "test"` and `STORAGE_MODE === "memory"`), return `404` otherwise, and never enable them in `.env.example` or Cloud Run config.
- **Next.js 16 async route APIs** (`params`, `cookies()`): read the installed guides under `node_modules/next/dist/docs/` right after `npm ci` before writing route handlers.
- **Live Firestore / Firebase Auth provisioning not yet applied:** `FirestorePortfolioRepository` and `FirebaseAuthVerifier` will be wired cleanly via environment variables without creating paid or live cloud resources; live provisioning, Firestore security rules audit/deploy, and Cloud Run deployment remain gated on explicit `@VictorGVC` approval.

## Contracts and state transitions

- **REST endpoints:**
  - `GET /api/users/[uid]/portfolio` -> returns the authenticated user's portfolio document together with derived valuation and `Meta %` balance warnings (`200`), `401` if unauthenticated, `403` if caller `uid !== [uid]`.
  - `POST /api/users/[uid]/portfolio/actions` -> applies a discriminated `PortfolioAction` command (`setBaseCurrency`, `applyStarterTemplate`, `createRegion`, `updateRegion`, `deleteRegion`, `createAssetClass`, `updateAssetClass`, `deleteAssetClass`, `createStrategyBucket`, `updateStrategyBucket`, `deleteStrategyBucket`, `createAsset`, `updateAsset`, `deleteAsset`, `setManualQuote`, `setFxRate`); returns updated portfolio + valuation (`200`), structured validation error `{ error, code, field? }` (`400`) without mutating saved state, `401` if unauthenticated, or `403` if caller `uid !== [uid]`.
  - `POST /api/test/reset` (test-only) -> clears in-memory state when `STORAGE_MODE === "memory"`; returns `404` in all other modes.
- **State invariants:**
  - Hierarchy depth is strictly `Region -> Asset Class -> Strategy Bucket -> Asset`.
  - `Region` currency transitions are permitted only while the Region contains `0` Assets; otherwise rejected (`400`).
  - Delete actions on non-empty Regions, Asset Classes, or Strategy Buckets require explicit confirmation in the UI (`FLOW-001/A3`) and cascade-delete all descendants atomically in persistence.
  - Missing quotes or missing foreign `FX Rate` values produce explicit `{ status: "incomplete", reason }` flags and never emit `NaN` or `Infinity`.

## Operational constraints (NFRs)

- **Authorization:** Every portfolio read and write verifies the caller identity and checks caller `uid === [uid]` (`401` unauthenticated, `403` cross-user access), verified by `FLOW-001/A1` and `FLOW-001/A5`.
- **Zero cloud cost / Starter Tier compliance (`DEC-001`):** Local and CI test runs operate fully offline via in-memory/test seams; no billing account, paid API, or live GCP resource creation is triggered.
- **Determinism & isolation:** Playwright E2E tests reset per-run state via `/api/test/reset` under `STORAGE_MODE=memory` and use deterministic manual quotes/FX rates with zero external network calls.
