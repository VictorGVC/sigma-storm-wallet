# RULE-003 - Multi-currency valuation and local allocation

> **Ticker-quoted Assets are valued as `Quantity * Quote` and Manual-value Assets as their user-entered value in their Region's currency; foreign Regions consolidate into the Portfolio's Base Currency via their `FX Rate`; every node computes only its local `Actual Allocation (Atual %)` relative to its immediate parent (defaulting to `0%` when the parent total is `0`); missing quotes or FX rates never crash or produce `NaN`, and are isolated as an explicit incomplete state while unaffected local-currency totals and local `Atual %` remain readable.**

## Why

Showing only local `Atual %` vs. local `Meta %` keeps each level focused on
its own immediate split, and isolating missing quotes or FX rates prevents the
cascading `#VALUE!` / `NaN` failures observed in the source spreadsheet from
hiding valid local-currency positions.

## Where it applies

- [FLOW-001 - Manage portfolio allocation hierarchy, step 6](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md#main-flow):
  computes Asset, Strategy Bucket, Asset Class, Region, and consolidated
  Portfolio values, local `Atual %` percentages, and incomplete-valuation flags.

## Examples

| ID | Given | When | Then |
|---|---|---|---|
| E1 | Base Currency `BRL`, `FX Rate USDBRL = 5.00`; `Brasil` (`BRL`) has `ITUB4` (`Qty 100`, `Quote 30.00 BRL`) and `BBAS3` (`Qty 50`, `Quote 20.00 BRL`) in `Ações Dividendos`; `EUA` (`USD`) has `VOO` (`Qty 2`, `Quote 600.00 USD`) in `ETFs Base` | Portfolio valuation runs | `Ações Dividendos` totals `4000.00 BRL` (`ITUB4` local `Atual % = 75%`, `BBAS3 = 25%`); `ETFs Base` totals `1200.00 USD` (`VOO = 100%`, `6000.00 BRL` converted); Portfolio total is `10000.00 BRL` (`Brasil` local `Atual % = 40%`, `EUA = 60%`) |
| E2 | Region `Brasil` (`BRL`), Strategy Bucket `Pós-Fixado` has ticker-quoted `LFTB11` (`Qty 10`, `Quote 100.00 BRL`) and manual-value `Tesouro Selic` (`Manual Value 3000.00 BRL`) | Portfolio valuation runs | `Pós-Fixado` totals `4000.00 BRL`; `LFTB11` local `Atual % = 25%` and `Tesouro Selic` local `Atual % = 75%` |
| E3 | `Brasil` (`BRL`) totals `4000.00 BRL`; `EUA` (`USD`) has `VOO` (`Qty 2`, `Quote 600.00 USD`) in `ETFs Base`; `FX Rate USDBRL` is missing | Portfolio valuation runs | No `NaN` or crash occurs; `EUA` local total (`1200.00 USD`), `VOO` local `Atual %` (`100%`), and `Brasil` local total (`4000.00 BRL`) remain readable; consolidated Portfolio total in `BRL` and Region-level `Atual %` are flagged as incomplete |
| E4 | `Brasil` (`BRL`) has `ITUB4` (`Qty 100`, quote missing) and `BBAS3` (`Qty 50`, `Quote 20.00 BRL`) in `Ações Dividendos`; `EUA` (`USD`) has `VOO` (`Qty 2`, `Quote 600.00 USD`) with `USDBRL = 5.00` | Portfolio valuation runs | No `NaN` or crash occurs; `ITUB4`, `Ações Dividendos`, `Brasil`, and the consolidated Portfolio total are flagged as incomplete (missing quote for `ITUB4`), while `BBAS3` (`1000.00 BRL`) and `EUA` (`1200.00 USD` / `6000.00 BRL`) remain readable |
| E5 | Strategy Bucket `Ações Dividendos` (`BRL`) has `WEGE3` (`Qty 0`, `Quote 50.00 BRL`) and `TAEE11` (`Qty 0`, `Quote 35.00 BRL`) | Portfolio valuation runs | Bucket total is `0.00 BRL`, and both `WEGE3` and `TAEE11` display local `Atual % = 0%` with no `NaN` |

## Verification

| Example | Check |
|---|---|
| E1 | [valuation.spec.ts](../../tests/e2e/valuation.spec.ts) (`RULE-003/E1`) |
| E2 | [valuation.spec.ts](../../tests/e2e/valuation.spec.ts) (`RULE-003/E2`) |
| E3 | [valuation.spec.ts](../../tests/e2e/valuation.spec.ts) (`RULE-003/E3`) |
| E4 | [valuation.spec.ts](../../tests/e2e/valuation.spec.ts) (`RULE-003/E4`) |
| E5 | [valuation.spec.ts](../../tests/e2e/valuation.spec.ts) (`RULE-003/E5`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #5](https://github.com/VictorGVC/sigma-storm-wallet/pull/5) |
