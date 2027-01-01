# Spec: #7 - B3 Position .xlsx Import

Stored as `docs/specs/7-b3-position-import.md`, committed with the build PR, and
linked from the ticket.
Investigation: [Issue #7](https://github.com/VictorGVC/sigma-storm-wallet/issues/7)

## Readiness evidence

- **Human scenario answers and impact conclusions:** All confirmed behavioral
  decisions and the impact check are recorded in
  [Issue #7](https://github.com/VictorGVC/sigma-storm-wallet/issues/7).
- **Rule/decision per-file approval and independent review:** `@VictorGVC`
  explicitly approved all 6 knowledge doc changes on
  `feat/7-b3-position-import` (commit `a64c6c8`):
  - [GLOSSARY.md](../../GLOSSARY.md)
  - [DEC-003 - Free B3 sync via user-uploaded Área do Investidor Position .xlsx report](../decisions/DEC-003-b3-position-xlsx-import.md)
  - [FLOW-004 - Import B3 positions from Position .xlsx report](../flows/FLOW-004-import-b3-positions.md)
  - [RULE-006 - B3 Position .xlsx import matching, reconciliation, and privacy](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)
  - [FLOW-001 - Manage portfolio allocation hierarchy](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md)
  - [FLOW-003 - Refresh market data quotes and FX rates](../flows/FLOW-003-refresh-market-data-quotes-and-fx.md)
  - Solo-maintainer mode per [docs/harness.md](../harness.md): external
    second-developer review is unavailable unless a collaborator is added.
- **Blocking behavioral/contract questions:** None open. Deliberate exclusions
  are confirmed (no official B3 B2B API, Open Finance aggregator, or portal
  scraping; no `Tesouro Direto` or `Renda Fixa` import in v1; no auto-created
  `Importado B3` uncategorized bucket; no B3 closing-price import, transaction
  history, `Preço Médio`, or tax/IR calculation; zero billing upgrades per
  [DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md)).
- **Confirmed scope/criteria, validation approach, and coverage gaps:** All 15
  new cases (`FLOW-004/M`, `FLOW-004/A1`–`A7`, `RULE-006/E1`–`E7`) are confirmed
  in Issue #7 and currently carry explicit `No linked check` gaps to be closed
  by tagged Playwright E2E tests in this PR (`npm run check:spec`,
  `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`,
  `npm run test:e2e`), plus a manual smoke check with a real B3 Área do
  Investidor Position `.xlsx` file.

## Confirmed seams (confirmed by @VictorGVC)

1. **Pure B3 Import Domain Seam (`src/domain/b3-import.ts` — new):**
   Pure TypeScript module (zero Next.js, Firebase, or `.xlsx` library imports)
   operating on raw parsed worksheet matrices (`{ sheetName: string; rows: unknown[][] }[]`).
   Normalizes B3 sheet names (`Ações`, `Fundo de Investimento`, `ETF`, `BDR`)
   and Portuguese headers case/accent-insensitively, sums duplicate ticker rows
   across brokers using total `Quantidade`, strips optional `.SA` suffixes,
   ignores `Total`/blank footer rows, closing prices (`Preço de Fechamento`),
   and non-listed sheets (`Tesouro Direto`, `Renda Fixa`, `Empréstimo de Ativos`,
   etc.), and rejects negative or non-finite quantities.
   Provides `buildB3ImportPreview(portfolio, workbook)` (pure, non-mutating
   classification into `matched`, `newTickers`, `absentBrlAssets`, `conflicts`,
   `brlBuckets`, and `ignoredSheets`) and `applyB3ImportPlan(portfolio, command, idFactory)`
   (re-validating all new-ticker and absent-`BRL`-asset decisions plus
   `RULE-001` invariants, preserving `Name`, `Meta %`, `Quotes`, and
   `Manual Overrides` on matched assets, cleaning up `quotes`/`apiQuotes` on
   deleted assets, and returning the updated `Portfolio` + `importSummary`).
   *Catches:* parsing normalization, multi-broker aggregation, footer/non-listed
   filtering, classification, conflict skipping, absent-asset gating, and atomic
   mutation invariants; *misses:* `.xlsx` binary decoding, multipart upload
   limits, and UI rendering.
2. **In-Memory `.xlsx` Workbook Reader Seam (`B3WorkbookReader` port in `src/application/ports.ts` + `ReadExcelFileWorkbookReader` in `src/adapters/b3/read-excel-file-workbook-reader.ts` — new; wired in `src/adapters/container.ts`):**
   Uses **`read-excel-file`** (MIT runtime dependency) to decode uploaded
   `.xlsx` bytes (`<= 5 MB`) strictly in memory into `{ sheetName, rows }[]`
   without writing to disk or persisting raw files/PII (CPF, broker
   `Instituição`, account `Conta`), and rejects corrupt/non-`.xlsx` files with a
   typed `INVALID_WORKBOOK` error (`HTTP 400`). Playwright tests use
   **`write-excel-file`** (MIT devDependency) to generate realistic multi-sheet
   `.xlsx` fixtures.
   *Catches:* real multi-sheet `.xlsx` binary decoding and corrupt/non-`.xlsx`
   rejection (`HTTP 400`); *misses:* unannounced future B3 portal header changes
   beyond our fixtures.
3. **Application Service Seam (`src/application/portfolio-service.ts` — changed):**
   Adds `previewB3Import(uid, file)` (loads current portfolio, enforces `5 MB`
   size cap and `.xlsx` extension check, decodes via `B3WorkbookReader`, runs
   `buildB3ImportPreview` with **0 writes**, **0 external API calls**, and **0
   refresh quota changes**) and `applyB3Import(uid, command, options)` (loads
   current portfolio, runs `applyB3ImportPlan` verifying every required
   new-ticker and absent-`BRL`-asset decision against live portfolio state,
   persists atomically via `PortfolioRepository`, and returns updated
   `PortfolioView` + `importSummary` with **0 external API calls** and **0
   refresh quota changes**).
   *Catches:* preview-vs-apply orchestration, stale-state validation, atomic
   persistence, and zero-external-call invariants; *misses:* HTTP auth headers
   and browser UI state.
4. **HTTP API Seam (`src/app/api/users/[uid]/portfolio/b3-import/preview/route.ts` and `src/app/api/users/[uid]/portfolio/b3-import/apply/route.ts` — new):**
   Both routes enforce `RULE-004` (`401` unauthenticated, `403`
   unapproved/unverified/cross-user including App Owner targeting another user).
   `preview` parses `multipart/form-data` (`file` field), enforces `.xlsx`
   extension and `<= 5 MB` cap (`HTTP 400`), and returns `200 { preview }`.
   `apply` validates JSON `{ updates, newAssets, absentDecisions }` (`HTTP 400`
   on missing or invalid choices) and returns
   `200 { portfolio, evaluation, refreshQuota, importSummary }`.
   *Catches:* `RULE-004` auth/isolation (`FLOW-004/A6`, `RULE-006/E7`), `5 MB` /
   corrupt file rejection (`FLOW-004/A5`, `RULE-006/E6`), and server-side
   decision enforcement; *misses:* client modal UX.
5. **UI Delivery & E2E Seam (`src/app/components/B3ImportModal.tsx` — new; `src/app/components/PortfolioWorkspace.tsx` — changed; `tests/e2e/b3-import.spec.ts` + `tests/e2e/helpers/b3-xlsx.ts` — new):**
   Adds an **"Import B3 positions"** button in `PortfolioWorkspace` opening
   `B3ImportModal`: file picker with privacy/scope note, interactive preview
   table (matched `BRL` updates `old Qty -> new Qty`, new-ticker `BRL`
   `Strategy Bucket` dropdown + editable `Name` + editable `Meta %` defaulting
   to `0%` or **Skip**, explicit notice when no `BRL` `Strategy Bucket` exists,
   flagged absent `BRL` ticker assets with explicit `BRL`-only reminder and
   required `Keep` / `Set Qty to 0` / `Delete asset` choices, non-`BRL`
   conflicts, and ignored sheets summary), and an import summary banner after
   Apply. Tagged Playwright E2E tests cover all **15 new cases**
   (`FLOW-004/M`, `FLOW-004/A1`–`A7`, `RULE-006/E1`–`E7`) while verifying `0`
   external market-data calls via `StubMarketDataProvider` and confirming no raw
   file or broker/account/CPF PII is stored in the saved portfolio.
   *Catches:* all 15 new cases end-to-end plus all 48 existing regression cases
   (`63/63`); *misses:* visual layout outside Chromium.

## Changes

Every confirmed case from [Issue #7](https://github.com/VictorGVC/sigma-storm-wallet/issues/7)
maps to a change below:

| # | Behavior change | Where in the code | Cases | Seam / level | Test |
|---|---|---|---|---|---|
| 1 | Pure B3 workbook parser & reconciliation domain: case/accent-insensitive listed-sheet matching (`Ações`, `Fundo de Investimento`, `ETF`, `BDR`), total `Quantidade` multi-broker summation, `.SA` stripping, `Total`/blank footer & non-listed sheet filtering, closing-price exclusion, negative/non-numeric rejection, preview classification (`matched`, `newTickers`, `absentBrlAssets`, `conflicts`, `ignoredSheets`), and atomic `applyB3ImportPlan` enforcing all new-ticker and absent-`BRL`-asset decisions and `RULE-001` invariants | `src/domain/b3-import.ts` | `FLOW-004/M`, `FLOW-004/A1`–`A5`, `FLOW-004/A7`, `RULE-006/E1`–`E6` | Domain seam exercised end-to-end (Playwright) | `tests/e2e/b3-import.spec.ts` |
| 2 | `B3WorkbookReader` port, in-memory `ReadExcelFileWorkbookReader` adapter (`read-excel-file`, MIT), container wiring, and `write-excel-file` (MIT devDependency) test fixture builder | `src/application/ports.ts`, `src/adapters/b3/read-excel-file-workbook-reader.ts`, `src/adapters/container.ts`, `package.json`, `tests/e2e/helpers/b3-xlsx.ts` | `FLOW-004/M`, `FLOW-004/A3`, `FLOW-004/A5`, `RULE-006/E1`, `RULE-006/E4`, `RULE-006/E6` | Workbook reader adapter seam (Playwright) | `tests/e2e/b3-import.spec.ts` |
| 3 | `PortfolioService` orchestration: non-mutating `previewB3Import(uid, file)` (`<= 5 MB`, `.xlsx` validation, zero writes/API calls/quota) and atomic `applyB3Import(uid, command, options)` (re-validation against live portfolio, Firestore save, updated valuation + `importSummary`) | `src/application/portfolio-service.ts` | `FLOW-004/M`, `FLOW-004/A1`–`A5`, `FLOW-004/A7`, `RULE-006/E1`–`E6` | Application + persistence seam (Playwright, `STORAGE_MODE=memory`) | `tests/e2e/b3-import.spec.ts` |
| 4 | Authenticated HTTP routes `POST /api/users/[uid]/portfolio/b3-import/preview` (multipart `file`, `<= 5 MB`) and `POST /api/users/[uid]/portfolio/b3-import/apply` (JSON decisions) enforcing `RULE-004` (`401`/`403`) and strict `HTTP 400` validation | `src/app/api/users/[uid]/portfolio/b3-import/preview/route.ts`, `src/app/api/users/[uid]/portfolio/b3-import/apply/route.ts` | `FLOW-004/M`, `FLOW-004/A1`–`A7`, `RULE-006/E1`–`E7` | HTTP/API seam (Playwright) | `tests/e2e/b3-import.spec.ts` |
| 5 | UI delivery: **"Import B3 positions"** trigger in `PortfolioWorkspace` and `B3ImportModal` (upload step, preview table with matched updates, new-ticker `BRL` `Strategy Bucket` + `Name` + `Meta %` or `Skip`, no-`BRL`-bucket guidance, flagged absent `BRL` ticker assets with explicit `BRL`-only reminder and `Keep` / `Set Qty to 0` / `Delete asset` controls, non-`BRL` conflicts, ignored sheets summary, and post-apply summary banner) | `src/app/components/B3ImportModal.tsx`, `src/app/components/PortfolioWorkspace.tsx` | `FLOW-004/M`, `FLOW-004/A1`–`A5`, `FLOW-004/A7`, `RULE-006/E1`–`E5` | UI delivery seam (Playwright) | `tests/e2e/b3-import.spec.ts` |
| 6 | Update `## Verification` tables in `FLOW-004` and `RULE-006` with verified Playwright test links once all tests pass | `docs/flows/FLOW-004-import-b3-positions.md`, `docs/rules/RULE-006-b3-position-import-matching-and-reconciliation.md` | All 15 new cases (`FLOW-004/M`, `FLOW-004/A1`–`A7`, `RULE-006/E1`–`E7`) | Spec-first validator | `node scripts/check-spec-first.mjs --mode=project --strict --report -` |

## No code change

- [DEC-001](../decisions/DEC-001-tech-stack-and-hosting.md) and [DEC-002](../decisions/DEC-002-free-market-data-providers.md): hold unchanged (strictly `$0` Cloud Run Starter Tier, zero new cloud services or billing, zero external API calls during import).
- [RULE-001](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md), [RULE-002](../rules/RULE-002-sibling-target-weight-balance.md), [RULE-003](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md), [RULE-004](../rules/RULE-004-approved-user-access-control.md), [RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md), and [FLOW-002](../flows/FLOW-002-manage-user-access-approval.md): hold unchanged (verified via existing 48 E2E tests).
- `firestore.rules`: no schema or collection change needed because imported positions update the existing user-scoped `users/{uid}/portfolios/default` document server-side via `firebase-admin` and no raw `.xlsx` files or PII are stored.
- Deliberate exclusions (B3 B2B API, Open Finance aggregators, portal scraping, `Tesouro Direto` / `Renda Fixa` import, auto-created `Importado B3` bucket, closing-price import, transaction history / `Preço Médio` / IR) intentionally have no code in Issue #7.

## Tasks

- [x] Move Issue #7 to `implement` (when `/build #7` is requested), install `read-excel-file` (dependency) and `write-excel-file` (devDependency), and create `tests/e2e/helpers/b3-xlsx.ts` for building realistic multi-sheet B3 `.xlsx` test fixtures (changes #2 prep).
- [x] Write failing Playwright E2E tests first in `tests/e2e/b3-import.spec.ts` covering all 15 confirmed cases (`FLOW-004/M`, `FLOW-004/A1`–`A7`, `RULE-006/E1`–`E7`) with exact `Given / When / Then` assertions, zero-external-API verification, and no-PII-persistence assertions (changes #1–#5).
- [x] Implement pure domain module `src/domain/b3-import.ts` covering sheet/header normalization, multi-broker aggregation, footer/non-listed filtering, preview classification, and atomic `applyB3ImportPlan` (changes #1).
- [x] Implement `B3WorkbookReader` port in `src/application/ports.ts`, `ReadExcelFileWorkbookReader` in `src/adapters/b3/read-excel-file-workbook-reader.ts`, and wire it in `src/adapters/container.ts` (changes #2).
- [x] Add `previewB3Import` and `applyB3Import` to `src/application/portfolio-service.ts`, and implement `POST /api/users/[uid]/portfolio/b3-import/preview` and `POST /api/users/[uid]/portfolio/b3-import/apply` enforcing `RULE-004` (`401`/`403`) and strict `HTTP 400` validation (changes #3, #4).
- [x] Implement `src/app/components/B3ImportModal.tsx` and wire **"Import B3 positions"** + summary banner in `src/app/components/PortfolioWorkspace.tsx` (changes #5).
- [x] Update `## Verification` links in `FLOW-004` and `RULE-006`; run `lint`, `format:check`, `typecheck`, `build`, `test:e2e`, and strict `check-spec-first.mjs`; open PR with test list and move Issue #7 to `validate` (changes #6).

**PRs:** **One PR for Issue #7** (confirmed by `@VictorGVC` alongside all 5 seams). Because `.github/workflows/spec-first.yml` runs `check-spec-first.mjs --mode=project --strict` on every PR, shipping the approved knowledge docs, spec, implementation, and all 15 tagged Playwright E2E tests together keeps CI green at `63/63`.

Preparing this spec does not authorize implementation, merging, deployment,
database migration, or infrastructure apply.

## Risks

- **B3 Portuguese header/sheet-name variations:** B3 exports can vary accents, casing, or spacing (for example `Acoes` vs `Ações`, `Fundo de Investimento` vs `Fundos de Investimento`, `ETF` vs `ETFs`, `BDR` vs `BDRs`, `Código de Negociação` vs `Codigo de Negociacao`). Mitigated by accent-stripping/lowercasing normalization in `src/domain/b3-import.ts` and flexible header matching.
- **Brazilian numeric formatting in `.xlsx` cells:** Quantities are usually numeric Excel cells, but could appear as formatted strings (`"1.000"`, `"10,5"`). Mitigated by a strict numeric parser handling both JS numbers and localized numeric strings while rejecting non-numeric text (`"abc"`) and negative values (`< 0`).
- **Stale preview vs. concurrent edits between Preview and Apply:** If a portfolio changes between Preview and Apply (for example, a bucket is deleted or another absent `BRL` asset is added), `applyB3ImportPlan` re-validates every submitted update, new-ticker target bucket, ticker uniqueness, and absent-`BRL`-asset coverage against the live saved `Portfolio`, returning `HTTP 400` rather than corrupting state.
- **Memory & upload safety on Cloud Run Starter Tier (1 max instance):** Enforcing a `5 MB` cap before decoding the `.xlsx` buffer prevents zip-bomb / memory exhaustion, and discarding buffers immediately after `buildB3ImportPreview` ensures no raw `.xlsx` bytes or PII persist anywhere.
- **Deleting an absent `BRL` asset must clean up quote entries:** When the user chooses `Delete asset` for an absent `BRL` ticker, `applyB3ImportPlan` must clean up both `marketData.quotes[ticker]` and `marketData.apiQuotes[ticker]` just like `deleteAsset` in `src/domain/portfolio.ts` so no orphaned quote entries linger.

## Contracts and state transitions

- **Recognized B3 listed & lent-share worksheets (accent/case-insensitive match):**
  - `Ações` / `Acoes`
  - `Fundo de Investimento` / `Fundos de Investimento` / `FII` / `FIIs`
  - `ETF` / `ETFs`
  - `BDR` / `BDRs`
  - `Empréstimos` / `Empréstimo` / `Empréstimo de Ativos` / `Ações Alugadas` (`Natureza = Doador` only, summed with custody rows; `Tomador` ignored)
  - All other worksheets (for example `Tesouro Direto`, `Renda Fixa`, `Opções`, `Garantias`) are ignored and reported by original sheet name in `ignoredSheets`.
- **Recognized column headers (accent/case-insensitive match):**
  - Ticker: `Código de Negociação` (required on standard listed sheets; optional on `Empréstimos`, where the ticker prefix is extracted from `Produto` when absent)
  - Quantity: `Quantidade` (total custody / lent quantity; required on recognized sheets)
  - Role (lending sheets): `Natureza` (only `Doador` rows included when present; `Tomador` ignored)
  - Product display name: `Produto` (default name for new tickers, and ticker source on `Empréstimos`)
  - Ignored columns: `Preço de Fechamento`, `Valor Atualizado`, `Instituição`, `Conta`, `CNPJ`, `ISIN`, `Escriturador`, `Quantidade Disponível`, `Quantidade Indisponível`, `Motivo` (never stored).
  - Footer/summary rows: rows where ticker cell is empty, `"-"` or matches `"total"` are skipped.
- **Preview endpoint contract (`POST /api/users/[uid]/portfolio/b3-import/preview`):**
  - Request: `multipart/form-data` with field `file` (`.xlsx`, `<= 5 * 1024 * 1024` bytes).
  - Error responses:
    - `401 { error, code: "UNAUTHENTICATED" }`
    - `403 { error, code: "ACCESS_DENIED" | "EMAIL_UNVERIFIED" | "FORBIDDEN" }`
    - `400 { error, code: "MISSING_FILE" | "INVALID_FILE_TYPE" | "FILE_TOO_LARGE" | "INVALID_WORKBOOK" | "NO_SUPPORTED_SHEETS" | "INVALID_QUANTITY" }`
  - Success response (`200`):
    ```ts
    export interface B3ImportPreview {
      matched: Array<{
        assetId: string;
        regionId: string;
        regionName: string;
        assetClassId: string;
        assetClassName: string;
        bucketId: string;
        bucketName: string;
        ticker: string;
        name: string;
        currentQuantity: number;
        importedQuantity: number;
        metaPercent: number;
        sourceSheets: string[];
      }>;
      newTickers: Array<{
        ticker: string;
        suggestedName: string;
        importedQuantity: number;
        sourceSheets: string[];
      }>;
      absentBrlAssets: Array<{
        assetId: string;
        regionId: string;
        regionName: string;
        assetClassId: string;
        assetClassName: string;
        bucketId: string;
        bucketName: string;
        ticker: string;
        name: string;
        currentQuantity: number;
        metaPercent: number;
      }>;
      conflicts: Array<{
        ticker: string;
        importedQuantity: number;
        existingRegionName: string;
        existingCurrency: string;
        reason: string;
      }>;
      brlBuckets: Array<{
        regionId: string;
        regionName: string;
        assetClassId: string;
        assetClassName: string;
        bucketId: string;
        bucketName: string;
        label: string; // e.g. "Brasil > Ações > Ações Dividendos"
      }>;
      parsedSheets: string[];
      ignoredSheets: string[];
    }
    ```
- **Apply endpoint contract (`POST /api/users/[uid]/portfolio/b3-import/apply`):**
  - Request JSON:
    ```ts
    export interface B3ImportApplyCommand {
      matchedUpdates: Array<{
        assetId: string;
        ticker: string;
        quantity: number;
      }>;
      newTickerDecisions: Array<
        | { ticker: string; action: "skip" }
        | {
            ticker: string;
            action: "add";
            regionId: string;
            assetClassId: string;
            bucketId: string;
            name: string;
            quantity: number;
            metaPercent: number;
          }
      >;
      absentAssetDecisions: Array<{
        assetId: string;
        action: "keep" | "zero" | "delete";
      }>;
    }
    ```
  - Server-side validation before atomic save:
    - Every `matchedUpdates` entry must reference an existing `BRL` `Ticker-quoted Asset` with finite `quantity >= 0`.
    - Every `newTickerDecisions` entry with `action: "add"` must reference an existing `Strategy Bucket` in a `BRL` Region, carry a unique ticker portfolio-wide (`RULE-001`), non-empty `name`, finite `quantity >= 0`, and `0 <= metaPercent <= 100` (and must not duplicate another `add` ticker in the same batch).
    - Every existing `BRL` `Ticker-quoted Asset` in the live portfolio with `Quantity > 0` that is **not** in `matchedUpdates` must have an explicit entry in `absentAssetDecisions` (`"keep" | "zero" | "delete"`); missing or invalid decisions fail with `HTTP 400` and zero mutations.
  - Success response (`200`): `{ portfolio, evaluation, refreshQuota, importSummary: { updatedCount, addedCount, skippedNewCount, keptAbsentCount, zeroedAbsentCount, deletedAbsentCount } }`.

## Operational constraints (NFRs)

- **Authorization & user isolation (`RULE-004`, `RULE-006/E7`):** Both preview and apply endpoints verify identity (`401`), approval (`403`), and `user.uid === targetUid` (`403`, including App Owner targeting another user) before reading uploads or mutating state.
- **Privacy & zero retention (`DEC-003`, `RULE-006/E6`):** Uploaded `.xlsx` bytes are decoded strictly in memory and discarded at request end; broker (`Instituição`), account (`Conta`), and CPF fields are never logged or stored in Firestore.
- **Payload size & safety (`RULE-006/E6`):** Hard `5 MB` (`5 * 1024 * 1024` bytes) maximum upload size on preview to protect Cloud Run Starter Tier's single-instance memory budget.
- **Zero external API calls & zero quota usage (`RULE-005`, `RULE-006/E1`):** Neither preview nor apply invokes `MarketDataProvider` or mutates `portfolio.marketData.refreshQuota`.
- **Determinism & parallel test isolation:** Playwright tests run offline with `fullyParallel: true`, `AUTH_MODE=test`, `STORAGE_MODE=memory`, `MARKET_DATA_MODE=stub`, and in-memory generated `.xlsx` fixtures.
