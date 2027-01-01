# RULE-006 - B3 Position .xlsx import matching, reconciliation, and privacy

> **B3 Position Import accepts only authenticated user-scoped requests (`RULE-004`) with a valid `.xlsx` workbook `<= 5 MB` parsed strictly in memory (never persisting the raw file, broker `Instituição`, account `Conta`, or CPF). Only exchange-listed B3 sheets (`Ações`, `Fundo de Investimento`, `ETF`, `BDR`) and lent-share sheets (`Empréstimos` / `Ações Alugadas`, counting `Natureza = Doador` owned shares only and ignoring `Tomador` borrowed rows, extracting the ticker from `Produto` when `Código de Negociação` is absent) are parsed using total `Quantidade` (summing duplicate ticker rows across brokers, loan contracts, and sheets, normalizing tickers case-insensitively and stripping `.SA`, ignoring `Total`/blank footer rows and non-listed sheets, and rejecting negative or non-finite quantities); B3 closing prices (`Preço de Fechamento`) are always ignored, zero external market-data APIs are called, and zero `Market Data Refresh` quota is consumed (`RULE-005`). Importing is strictly two-step (preview without mutation, then atomic apply): matched `BRL` `Ticker-quoted Assets` update `Quantity` in place preserving `Name`, `Meta %`, `Quotes`, and `Manual Overrides`; new B3 tickers never auto-create a bucket and require either a user-selected `BRL` `Strategy Bucket` (with editable `Name` and `Meta %` in `0%..100%`, default `0%`) or explicit `Skip`; tickers already present in a non-`BRL` Region are flagged as conflicts and skipped (`RULE-001`); and existing `BRL` `Ticker-quoted Assets` with `Quantity > 0` absent from the file must be flagged (explicitly noting this applies only to `BRL` ticker assets) and require explicit user confirmation (`Keep`, `Set Qty to 0`, or `Delete asset`) before apply, while `Quantity == 0` planned assets, `Manual-value Assets`, and non-`BRL` Regions remain untouched.**

## Why

B3 does not offer free personal APIs and Open Finance requires regulated B2B
accreditation ([DEC-003](../decisions/DEC-003-b3-position-xlsx-import.md)), so
in-memory `.xlsx` Position import is the cleanest zero-cost, self-hostable path.
Summing total `Quantidade` across brokers and `Empréstimos` (`Doador`) loan
contracts keeps custody counts accurate when shares are split across brokers or
lent out (since B3 moves lent shares out of `Ações` into `Empréstimos`);
ignoring `Tomador` rows prevents borrowed short positions from inflating owned
allocation; ignoring B3 closing prices preserves the clean separation with
`Market Data Refresh` ([RULE-005](RULE-005-market-data-refresh-precedence-and-quota.md));
requiring explicit bucket placement for new tickers avoids orphaned uncategorized
buckets; flagging absent `BRL` ticker assets prevents silent loss on filtered
exports while still catching sold positions; and discarding the raw workbook
protects sensitive CPF/broker data.

## Where it applies

- [FLOW-004 - Import B3 positions from Position .xlsx report, steps 1 to 5](../flows/FLOW-004-import-b3-positions.md#main-flow):
  governs in-memory `.xlsx` parsing, ticker matching/aggregation across listed
  and `Empréstimos` (`Doador`) sheets, preview classification, explicit user
  confirmation for new and absent `BRL` ticker assets, and atomic persistence.
- [FLOW-004 - Import B3 positions from Position .xlsx report, alternatives A1 to A7](../flows/FLOW-004-import-b3-positions.md#alternative-paths):
  governs new-ticker bucket assignment/skip, absent `BRL` asset confirmation
  (`Keep` / `Set Qty to 0` / `Delete asset`), multi-broker aggregation and
  ignored non-listed sheets, non-`BRL` ticker conflict skipping, file/size/data
  validation errors, access-control rejection, and missing `BRL` bucket states.

## Examples

| ID | Given | When | Then |
|---|---|---|---|
| E1 | Approved User's Portfolio has `BRL` Region `Brasil` with `ITUB4` (`Qty 50`, `Name "Itaú"`, `Meta % 60`, `Manual Override 31.50`) and `Manual-value Asset` `Tesouro Selic` (`5000.00 BRL`); uploaded B3 `.xlsx` `Ações` sheet has `ITUB4` at Broker A (`Quantidade 60`, `Preço de Fechamento 39.90`) and `itub4.sa` at Broker B (`Quantidade 40`, `Preço de Fechamento 39.90`) plus a `Total` row | User previews and applies the B3 import | Preview shows `ITUB4` matched (`50 -> 100`) and saves nothing until Apply; after Apply, `ITUB4` has `Qty 100`, `Name "Itaú"`, `Meta % 60`, and `Manual Override 31.50` untouched (`39.90` ignored); `Tesouro Selic` stays `5000.00 BRL`; `0` external API calls and `0` refresh quota slots are used |
| E2 | Portfolio has `BRL` Region `Brasil` with Strategy Bucket `FIIs Tijolo`; uploaded B3 `.xlsx` `Fundo de Investimento` sheet has new tickers `HGLG11` (`Qty 12`, `Produto "HGLG11 - CSHG LOGISTICA"`) and `XPML11` (`Qty 8`) | User attempts Apply with `HGLG11` marked `add` but no `Strategy Bucket` selected (or `Meta % = 105`), then assigns `HGLG11` to `FIIs Tijolo` (`Meta % 20`, `Name "CSHG Logística"`) and marks `XPML11` as `Skip`, and applies | Invalid Apply is rejected (`HTTP 400`) with zero changes; valid Apply adds `HGLG11` to `FIIs Tijolo` (`Qty 12`, `Meta % 20`, `Name "CSHG Logística"`, no quote imported), skips `XPML11`, and creates no uncategorized bucket |
| E3 | Portfolio has `BRL` Region `Brasil` with `ITUB4` (`Qty 100`), `PETR4` (`Qty 50`, `Meta % 20`), `BBAS3` (`Qty 30`, `Meta % 20`), `VALE3` (`Qty 20`, `Meta % 10`), planned `WEGE3` (`Qty 0`), and `Manual-value Asset` `CDB Banco X` (`10000.00 BRL`), plus `USD` Region `EUA` with `VOO` (`Qty 2`); B3 `.xlsx` contains only `ITUB4` (`Qty 100`) | Preview runs; user tries Apply without choices for `PETR4`/`BBAS3`/`VALE3`, then submits `PETR4 = keep`, `BBAS3 = zero`, `VALE3 = delete` | Only `PETR4`, `BBAS3`, and `VALE3` are flagged as absent `BRL` ticker assets (`WEGE3`, `CDB Banco X`, and `VOO` are never flagged); Apply without all 3 explicit decisions fails with `HTTP 400`; Apply with decisions leaves `PETR4` at `Qty 50`, sets `BBAS3` to `Qty 0` (preserving `Meta % 20`), deletes `VALE3`, and leaves `WEGE3`, `CDB Banco X`, and `VOO` untouched |
| E4 | Uploaded B3 `.xlsx` contains sheets `Ações` (`ITUB4`, `Qty 10`), `ETF` (`IVVB11`, `Qty 5`), `Tesouro Direto` (`Tesouro Selic 2029`, `Valor Atualizado 5200.00`), `Renda Fixa` (`CDB 100% CDI`, `Valor Atualizado 10000.00`), and `Opções` | User previews the B3 import | Only `Ações` and `ETF` are parsed into import items; `Tesouro Direto`, `Renda Fixa`, and `Opções` are ignored and listed in the preview's ignored-sheets summary without touching `Manual-value Assets` |
| E5 | Portfolio has `USD` Region `EUA` containing `AAPL34` (`Qty 5`) and `BRL` Region `Brasil` containing `ITUB4` (`Qty 10`); B3 `.xlsx` `BDR` sheet has `AAPL34` (`Qty 20`) and `Ações` sheet has `ITUB4` (`Qty 15`) | User previews and applies the B3 import | `AAPL34` is flagged as a non-`BRL` ticker conflict and skipped without creation or update so `EUA`'s `AAPL34` stays `Qty 5` untouched (`RULE-001`), while `ITUB4` updates to `Qty 15` |
| E6 | Approved User submits any of: (a) a `.csv`/`.txt` or corrupt `.xlsx` file, (b) a file larger than `5 MB`, (c) a valid `.xlsx` with no recognized B3 listed sheets/headers, or (d) an `Ações` row with `Quantidade = -5` or `"abc"` | User uploads the file to the B3 preview endpoint | Each invalid upload is rejected with `HTTP 400` and an actionable error; saved portfolio data is untouched and no raw file or broker/account/CPF data is stored |
| E7 | Unauthenticated visitor, unapproved user `bob@example.com`, Approved User `carol@example.com`, and App Owner `owner@example.com` | Unauthenticated caller, `bob`, or `owner` (targeting `carol`'s `uid`) calls the B3 import preview or apply endpoint for `carol` | Unauthenticated request returns `HTTP 401`; `bob` and `owner` targeting `carol` return `HTTP 403`; `carol`'s portfolio remains untouched (`RULE-004`) |
| E8 | Portfolio has `BRL` Region `Brasil` with `ITUB4` (`Qty 50`) and `BBAS3` (`Qty 10`); uploaded B3 `.xlsx` has `Acoes` (`ITUB4`, `Qty 40`) and `Empréstimos` (no `Código de Negociação` column) containing two `Doador` rows for `ITUB4 - ITAU UNIBANCO` (`Qty 35` and `Qty 25`), one `Doador` row for `BBAS3 - BANCO DO BRASIL` (`Qty 30`), one `Doador` row for new ticker `TAEE11 - TAESA` (`Qty 15`), one `Tomador` row for `PETR4 - PETROBRAS` (`Qty 50`), and a trailing summary row with empty `Produto` | User previews and applies the B3 import (assigning `TAEE11` to a `BRL` bucket) | `Empréstimos` is parsed alongside `Acoes`; `ITUB4` sums to `100` (`40 + 35 + 25`); `BBAS3` updates to `30` (not flagged as absent); `TAEE11` appears as a new ticker with `Qty 15` and suggested name `TAESA`; `Tomador` row `PETR4` and trailing blank-`Produto` summary row are ignored |

## Verification

| Example | Check |
|---|---|
| E1 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E1`) |
| E2 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E2`) |
| E3 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E3`) |
| E4 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E4`) |
| E5 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E5`) |
| E6 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E6`) |
| E7 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E7`) |
| E8 | [b3-import.spec.ts](../../tests/e2e/b3-import.spec.ts) (`RULE-006/E8`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #13](https://github.com/VictorGVC/sigma-storm-wallet/pull/13) |
