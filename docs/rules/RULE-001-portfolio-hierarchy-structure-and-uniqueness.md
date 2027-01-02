# RULE-001 - Portfolio hierarchy structure, uniqueness, and numeric bounds

> **Every portfolio uses the fixed 4-level semantic hierarchy `Region -> Asset Class -> Strategy Bucket -> Asset` with all 4 levels user-managed; currency is defined per Region and locked once the Region contains at least one Asset; Assets support ticker-quoted (`Quantity * Quote`) and manual-value pricing; display names may repeat at any level (no sibling name uniqueness restriction), while tickers must be unique (case-insensitive) across the entire portfolio; inputs must satisfy `Quantity >= 0`, `Quote >= 0`, `Manual Value >= 0`, `FX Rate > 0`, and `0% <= Meta % <= 100%` (decimals allowed).**

## Why

A fixed 4-level semantic hierarchy mirrors the personal multi-asset allocation
structure without hardcoding specific regions, classes, or buckets. Enforcing
uniqueness strictly by portfolio-wide ticker (rather than display name) prevents
split positions while allowing multiple share classes of the same company (for
example, `ITUB3` and `ITUB4` both named `Itaú`) or identically named nodes at
any level without artificial naming conflicts; locking a Region's currency once
assets exist prevents silent currency mismatches, and numeric bounds block
nonsensical negative or zero FX values before valuation runs.

## Where it applies

- [FLOW-001 - Manage portfolio allocation hierarchy, steps 3 and 4](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md#main-flow):
  validates creation and editing of Regions, Asset Classes, Strategy Buckets,
  Assets, currencies, target weights, and manual quote/FX entries.
- [FLOW-001 - Manage portfolio allocation hierarchy, alternative A4](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md#alternative-paths):
  blocks changing a Region's currency while it still contains at least one
  Asset.

## Examples

| ID | Given | When | Then |
|---|---|---|---|
| E1 | Empty portfolio with Base Currency `BRL` | User creates Region `Brasil` (`BRL`), Asset Class `Renda e Ações`, Strategy Bucket `Mix`, ticker-quoted Asset `ITUB4` (`Quantity 100`, `Meta % 60`), and manual-value Asset `Tesouro Selic` (`Manual Value 2000.00 BRL`, `Meta % 40`) | All 4 levels and both Asset pricing modes are saved and returned under `Brasil` (`BRL`) |
| E2 | Region `Brasil` has Asset Class `Ações` with Strategy Bucket `Dividendos` containing ticker-quoted Asset `ITUB4` named `Itaú` | User creates another sibling Asset Class `ações` under `Brasil` and adds ticker-quoted Asset `ITUB3` also named `Itaú` inside `Dividendos` | Both save without a name-conflict error because display names may repeat at any level and uniqueness is enforced strictly by ticker |
| E3 | Ticker-quoted Asset `ITUB4` exists in Strategy Bucket `Ações Dividendos` | User tries to add ticker-quoted Asset `itub4` in Strategy Bucket `Ações Valorização` (same or different Region) | Creation is rejected because tickers must be unique portfolio-wide (case-insensitive) |
| E4 | Region `Brasil` (`BRL`) contains Asset `ITUB4`, and Region `Europa` (`EUR`) contains 0 Assets | User tries to change `Brasil` currency to `USD`, then changes `Europa` currency to `USD` | Changing `Brasil` currency is rejected and remains `BRL`; changing `Europa` currency to `USD` succeeds |
| E5 | Strategy Buckets `Ações Dividendos` (`BRL`) and `ETFs Base` (`USD`) exist | User creates `WEGE3` with `Quantity 0` and `Meta % 10`, and `VOO` with `Quantity 0.5` and `Meta % 50` | Both Assets are saved (zero quantity for planned assets and decimal quantities for fractional shares are accepted) |
| E6 | Existing valid portfolio with `FX Rate USDBRL = 5.00` and Asset `ITUB4` (`Quantity 100`, `Quote 30.00`, `Meta % 60`) | User submits any of `Quantity = -1`, `Quote = -5`, `Manual Value = -100`, `FX Rate = 0`, `Meta % = -1`, or `Meta % = 101` | Each invalid update is rejected with a validation error and previously saved values remain unchanged |

## Verification

| Example | Check |
|---|---|
| E1 | [hierarchy-rules.spec.ts](../../tests/e2e/hierarchy-rules.spec.ts) (`RULE-001/E1`) |
| E2 | [hierarchy-rules.spec.ts](../../tests/e2e/hierarchy-rules.spec.ts) (`RULE-001/E2`) |
| E3 | [hierarchy-rules.spec.ts](../../tests/e2e/hierarchy-rules.spec.ts) (`RULE-001/E3`) |
| E4 | [hierarchy-rules.spec.ts](../../tests/e2e/hierarchy-rules.spec.ts) (`RULE-001/E4`) |
| E5 | [hierarchy-rules.spec.ts](../../tests/e2e/hierarchy-rules.spec.ts) (`RULE-001/E5`) |
| E6 | [hierarchy-rules.spec.ts](../../tests/e2e/hierarchy-rules.spec.ts) (`RULE-001/E6`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #14](https://github.com/VictorGVC/sigma-storm-wallet/pull/14) |
