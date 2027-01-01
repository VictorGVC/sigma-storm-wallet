# FLOW-004 - Import B3 positions from Position .xlsx report

## Goal

An Approved User (or the App Owner) uploads a free B3 Área do Investidor
Position `.xlsx` report, reviews a parsed preview of matched `BRL` ticker
quantity updates, assigns hierarchy placement for any new B3 tickers, confirms
what to do with existing `BRL` ticker assets absent from the file, and
atomically applies the confirmed changes to their `Portfolio`.

## Actors

- Approved User (authenticated portfolio owner, including the App Owner)
- Authentication and access-control boundary
  ([RULE-004](../rules/RULE-004-approved-user-access-control.md))
- In-memory B3 `.xlsx` parser boundary
  ([DEC-003](../decisions/DEC-003-b3-position-xlsx-import.md))

## Preconditions

- The caller is an authenticated `Approved User` (or `App Owner`) accessing
  their own `Portfolio`
  ([RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)).
- The user has downloaded a Position `.xlsx` report from the B3 Área do
  Investidor (`investidor.b3.com.br`).

## Main flow

Cite the main path as a whole as `FLOW-004/M`.

1. From the portfolio workspace
   ([FLOW-001 - Manage portfolio allocation hierarchy](FLOW-001-manage-portfolio-allocation-hierarchy.md#main-flow)),
   the Approved User opens **Import B3 positions** and uploads a B3 Position
   `.xlsx` file (`<= 5 MB`) to the preview endpoint without mutating saved
   portfolio data.
2. The server verifies authentication and user-scoped portfolio access
   ([RULE-004 - Approved-user access control and owner approval](../rules/RULE-004-approved-user-access-control.md)),
   parses only recognized exchange-listed sheets (`Ações`,
   `Fundo de Investimento`, `ETF`, `BDR`) and lent-share sheets (`Empréstimos`,
   `Natureza = Doador` only, extracting the ticker from `Produto` when
   `Código de Negociação` is absent) in memory using total `Quantidade`
   (summing duplicate ticker rows across brokers, loan contracts, and sheets,
   normalizing tickers case-insensitively and stripping any `.SA` suffix,
   ignoring `Tomador` borrowed rows, `Total`/blank footer rows, non-listed
   sheets, and closing prices), and discards the raw file and
   broker/account/CPF metadata without persisting them
   ([RULE-006 - B3 Position .xlsx import matching, reconciliation, and privacy](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md),
   [DEC-003](../decisions/DEC-003-b3-position-xlsx-import.md)).
3. The server compares the parsed B3 tickers against the user's `Portfolio` and
   returns a structured preview containing:
   - **Matched `BRL` tickers:** existing `BRL` `Ticker-quoted Assets` with
     `current Quantity -> imported B3 Quantity` (preserving `Name`, `Meta %`,
     `Quotes`, and `Manual Overrides`).
   - **New tickers:** B3 tickers not yet in the portfolio, requiring the user
     to either provide missing hierarchy data (`BRL` `Strategy Bucket`, editable
     `Meta %` defaulting to `0%`, and editable `Name` defaulting from B3
     `Produto`/ticker) or choose **Skip**.
   - **Absent `BRL` ticker assets:** existing `BRL` `Ticker-quoted Assets` with
     `Quantity > 0` not present in the uploaded file, flagged with an explicit
     reminder that this check applies only to `BRL` ticker-quoted assets and
     requiring an explicit confirmation per asset (`Keep`, `Set Qty to 0`, or
     `Delete asset`).
   - **Conflicts & ignored summary:** any B3 ticker that already exists in a
     non-`BRL` Region (flagged and skipped per
     [RULE-001](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md))
     and any ignored non-listed sheets (`Tesouro Direto`, `Renda Fixa`, etc.).
4. The user reviews the preview, resolves every new ticker (assigning a `BRL`
   `Strategy Bucket` + `Meta %` + `Name`, or choosing **Skip**) and every
   flagged absent `BRL` ticker asset (`Keep`, `Set Qty to 0`, or `Delete asset`),
   and clicks **Apply import**.
5. The server re-validates authentication, user scope, and all domain
   invariants
   ([RULE-001](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md),
   [RULE-004](../rules/RULE-004-approved-user-access-control.md),
   [RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)),
   atomically saves the confirmed changes to the user's `Portfolio` without
   calling external market-data APIs or consuming `Market Data Refresh` quota
   ([RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md)),
   recomputes sibling target-weight warnings
   ([RULE-002](../rules/RULE-002-sibling-target-weight-balance.md)) and
   multi-currency valuation
   ([RULE-003](../rules/RULE-003-multi-currency-valuation-and-local-allocation.md)),
   and returns the updated portfolio view with an import summary.

## Alternative paths

| ID | Step | Given | When | Then |
|---|---|---|---|---|
| A1 | 3–4 | Portfolio has `BRL` Region `Brasil` with Strategy Bucket `Ações Dividendos` (`ITUB4` `Qty 50`, `Meta % 60`) and `FIIs Tijolo`; uploaded B3 `.xlsx` has `ITUB4` (`Qty 100`) and new tickers `HGLG11` (`Qty 12`) and `BOVA11` (`Qty 5`) | User assigns `HGLG11` to `FIIs Tijolo` with `Meta % 25` and Name `CSHG Logística`, chooses **Skip** for `BOVA11`, and clicks **Apply import** | `ITUB4` updates to `Qty 100` preserving `Meta % 60`; `HGLG11` is created in `FIIs Tijolo` with `Qty 12`, `Meta % 25`, Name `CSHG Logística`, and no imported quote; `BOVA11` is not added; no `Importado B3` bucket is auto-created ([RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)) |
| A2 | 3–4 | Portfolio has `BRL` Region `Brasil` with `ITUB4` (`Qty 100`), `PETR4` (`Qty 50`, `Meta % 20`), `BBAS3` (`Qty 30`, `Meta % 20`), `VALE3` (`Qty 20`, `Meta % 10`), planned `WEGE3` (`Qty 0`), and `Manual-value Asset` `Tesouro Selic` (`5000.00 BRL`), plus `USD` Region `EUA` with `VOO` (`Qty 2`); uploaded B3 `.xlsx` contains only `ITUB4` (`Qty 100`) | Preview loads; user first tries to apply without deciding for `PETR4`/`BBAS3`/`VALE3`, then selects `Keep` for `PETR4`, `Set Qty to 0` for `BBAS3`, and `Delete asset` for `VALE3`, and clicks **Apply import** | Only `PETR4`, `BBAS3`, and `VALE3` are flagged as absent `BRL` ticker assets (with a reminder that only `BRL` ticker assets are checked; `WEGE3`, `Tesouro Selic`, and `VOO` are not flagged and remain untouched); Apply is rejected until all 3 have explicit choices; after confirming, `PETR4` stays `Qty 50`, `BBAS3` becomes `Qty 0` keeping `Meta % 20`, and `VALE3` is removed ([RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)) |
| A3 | 2 | Uploaded B3 `.xlsx` contains two rows for `ITUB4` across different brokers (`Quantidade 60` and `Quantidade 40`, including unavailable/lent shares), a blank/`Total` footer row, `Preço de Fechamento 39.90`, and additional sheets `Tesouro Direto` and `Renda Fixa`; portfolio has `ITUB4` with `Manual Override 31.50` and `Manual-value Asset` `Tesouro Selic` (`5000.00 BRL`) | User previews and applies the import | `ITUB4` aggregates to `Qty 100`; `Total` footer and non-listed sheets (`Tesouro Direto`, `Renda Fixa`) are ignored and listed in the summary; `Tesouro Selic` stays `5000.00 BRL`; `ITUB4` keeps `Manual Override 31.50` (B3 closing price `39.90` ignored); zero external API calls and zero refresh quota slots are consumed ([RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md), [RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)) |
| A4 | 3 | Portfolio has `USD` Region `EUA` containing ticker `AAPL34` (`Qty 5`) and `BRL` Region `Brasil` containing `ITUB4` (`Qty 10`); uploaded B3 `.xlsx` has `BDR` row `AAPL34` (`Qty 20`) and `Ações` row `ITUB4` (`Qty 15`) | User previews and applies the import | `AAPL34` is flagged as a non-`BRL` ticker conflict and skipped so `EUA`'s `AAPL34` stays `Qty 5` untouched (`RULE-001` portfolio-wide ticker uniqueness), while `ITUB4` updates normally to `Qty 15` ([RULE-001](../rules/RULE-001-portfolio-hierarchy-structure-and-uniqueness.md), [RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)) |
| A5 | 2 | User uploads a non-`.xlsx` file, a corrupted `.xlsx`, a file larger than `5 MB`, a workbook with zero recognized listed B3 sheets/columns, or a row with a negative/non-numeric `Quantidade` | User submits the file to B3 import preview | Request is rejected with `HTTP 400` and a clear error message; zero portfolio changes are saved ([RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)) |
| A6 | 1–5 | Unauthenticated visitor, unapproved user `bob@example.com`, or App Owner targeting another Approved User `carol@example.com` | Caller invokes the B3 preview or apply endpoints for `carol`'s `uid` | Unauthenticated call returns `HTTP 401`; `bob` and App Owner targeting `carol`'s `uid` receive `HTTP 403`; zero portfolio mutations occur ([RULE-004](../rules/RULE-004-approved-user-access-control.md)) |
| A7 | 3–4 | Portfolio has no `BRL` Region or no `Strategy Bucket` inside any `BRL` Region, and the uploaded B3 `.xlsx` contains new ticker `ITUB4` (`Qty 100`) | User uploads the file to preview | Preview surfaces `ITUB4` as a new ticker with a clear notice that a `BRL` Region and `Strategy Bucket` must be created first (or the starter template applied) before adding new B3 tickers; user can only cancel or skip until a `BRL` bucket exists ([RULE-006](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)) |

## Outcome

- Confirmed matched `BRL` ticker quantities are updated in place, confirmed new
  B3 tickers are added into user-chosen `BRL` `Strategy Buckets` with user-set
  `Name` and `Meta %`, confirmed actions (`Keep`, `Set Qty to 0`, or
  `Delete asset`) are applied to flagged absent `BRL` ticker assets, `Quotes`,
  `Manual Overrides`, `Manual-value Assets`, and non-`BRL` Regions remain
  untouched, and no raw `.xlsx` file or broker/account/CPF PII is persisted.

## Boundaries

- **Exchange-listed and lent-share B3 sheets only in v1:** `Ações`,
  `Fundo de Investimento` (FIIs/FIAGROs/FI-Infra), `ETF`, `BDR`, and
  `Empréstimos` (`Natureza = Doador` lent owned shares, summed with custody
  rows; `Tomador` borrowed/short rows ignored). `Tesouro Direto` and
  `Renda Fixa` (CDB, LCI, LCA, CRI, CRA, Debêntures) stay manually managed as
  `Manual-value Assets`, and derivative/guarantee sheets (`Opções`,
  `Garantias`) are ignored.
- **Quantities only (no market prices):** B3 `Preço de Fechamento` is ignored;
  quotes remain governed by [FLOW-003](FLOW-003-refresh-market-data-quotes-and-fx.md#main-flow)
  and [RULE-005](../rules/RULE-005-market-data-refresh-precedence-and-quota.md).
- **No automated B3 API, Open Finance aggregator, or portal scraping:**
  Confirmed in [DEC-003](../decisions/DEC-003-b3-position-xlsx-import.md) to
  preserve `$0` hosting and self-hosted replicability.
- **No transaction history, average cost (`Preço Médio`), or tax/IR calculation:**
  Out of scope; B3 Position Import syncs current allocation quantities only.

## Verification

| Path | Check |
|---|---|
| M | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/M`) |
| A1 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/A1`) |
| A2 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/A2`) |
| A3 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/A3`) |
| A4 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/A4`) |
| A5 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/A5`) |
| A6 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/A6`) |
| A7 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`FLOW-004/A7`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #13](https://github.com/VictorGVC/sigma-storm-wallet/pull/13) |
