# RULE-002 - Sibling target weight balance

> **All 4 hierarchy levels carry a local `Target Weight (Meta %)` relative to their immediate parent (`0%` to `100%`, decimals allowed); edits always save even when sibling weights do not sum to `100%`, and any parent with one or more children whose sibling `Meta %` sum differs from `100%` displays an explicit unbalanced-allocation warning.**

## Why

Allowing unbalanced saves lets the portfolio owner add, edit, or delete
Regions, Asset Classes, Strategy Buckets, and Assets smoothly without getting
blocked mid-reorganization, while the explicit warning keeps incomplete or
over-allocated target splits immediately visible before relying on them.

## Where it applies

- [FLOW-001 - Manage portfolio allocation hierarchy, steps 3, 4, and 5](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md#main-flow):
  recalculates sibling `Meta %` totals and warning state whenever children are
  created, updated, or deleted under a parent.

## Examples

| ID | Given | When | Then |
|---|---|---|---|
| E1 | Portfolio has Region `Brasil` (`Meta % 75`) and Region `EUA` (`Meta % 25`) | User saves both Regions | Saved values persist with sibling sum `100%` and no unbalanced-allocation warning |
| E2 | Portfolio has Region `Brasil` (`Meta % 60`) | User adds Region `EUA` with `Meta % 25` | Both Regions save with sibling sum `85%`, and the Portfolio displays an explicit unbalanced warning (`15%` remaining to reach `100%`) |
| E3 | Strategy Bucket `Ações Dividendos` has `ITUB4` (`Meta % 60`) | User adds `BBAS3` with `Meta % 50` | Both Assets save with sibling sum `110%`, and `Ações Dividendos` displays an explicit unbalanced warning (`10%` over `100%`) |
| E4 | Asset Class `REITs` has 0 Strategy Buckets | User views `REITs` | No unbalanced-allocation warning is shown for `REITs` because it has no children |

## Verification

| Example | Check |
|---|---|
| E1 | [target-weights.spec.ts](../../tests/e2e/target-weights.spec.ts) (`RULE-002/E1`) |
| E2 | [target-weights.spec.ts](../../tests/e2e/target-weights.spec.ts) (`RULE-002/E2`) |
| E3 | [target-weights.spec.ts](../../tests/e2e/target-weights.spec.ts) (`RULE-002/E3`) |
| E4 | [target-weights.spec.ts](../../tests/e2e/target-weights.spec.ts) (`RULE-002/E4`) |

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #5](https://github.com/VictorGVC/sigma-storm-wallet/pull/5) |
