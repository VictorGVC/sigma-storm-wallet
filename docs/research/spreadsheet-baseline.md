# Spreadsheet Baseline (Unverified Hypotheses)

> **Status: UNVERIFIED OBSERVATIONS — DO NOT TREAT AS CONFIRMED RULES OR FLOWS.**
> Every term, formula, weight, and calculation below was observed in the source Google Spreadsheet (`1INRLGlbaUpKxzFIykm7g0lY3MsJ0SUypUK7hZI9XyXY`) during `startup`. Before implementing any business rule or domain logic, each item must be confirmed with `@VictorGVC` through `investigate` and `capture` into `GLOSSARY.md`, `docs/flows/`, and `docs/rules/`.

## 1. Workbook Structure (17 Tabs)

1. **`Distribuição`** — Summary dashboard aggregating BR (BRL) and US (USD) positions across a 3-level allocation hierarchy.
2. **16 Strategy Bucket Tabs** (each currently capped at 20 rows `B4:K23`):
   - **BR — Ações:** `Ações BR Dividendos`, `Ações BR Valorização`
   - **BR — Fundos Imobiliários (FIIs):** `FII Shopping`, `FII Logistico`, `FII Híbrido`, `FII Papel`
   - **EUA — Ações:** `Ações EUA Qualidade`, `Ações EUA Dividendos`, `Ações EUA Valorização`
   - **EUA — REITs:** `REITs Qualidade`, `REITs Dividendos`, `REITs Valorização`
   - **EUA — ETFs:** `ETFs Base`, `ETFs Dividendos`, `ETFs Renda Fixa`, `ETFs Temáticos`

## 2. Observed Hierarchy & Target Weights (`Distribuição`)

*(All percentages below are snapshots from the workbook and may need to be user-editable in the app — open question for `investigate`.)*

- **Level 1 — Macro / Currency Split:**
  - `Patrimônio R$` = `Ativos BR` (75% target) + `Caixa BR` (0% target)
  - `Patrimônio US$` = `Ativos EUA` (25% target) + `Caixa EUA` (0% target)
  - `Patrimônio Total` (BRL) = `Patrimônio R$ + (Patrimônio US$ * Cotação Dólar)`
- **Level 2 — Asset Classes:**
  - **Ativos BR:** `Ações` (50%), `Fundos Imobiliários` (50%), `Renda Fixa` (0%)
  - **Ativos EUA:** `Ações` (35%), `REITs` (`0.00001` placeholder), `ETFs` (65%)
- **Level 3 — Strategy Buckets:**
  - BR Ações: Dividendos (85%), Valorização (15%)
  - BR FIIs: Shopping (20%), Logistico (25%), Híbrido (30%), Papel (25%)
  - EUA Ações: Qualidade (60%), Dividendos (40%), Valorização (0%)
  - EUA REITs: Qualidade (0%), Dividendos (0%), Valorização (0%)
  - EUA ETFs: Base (80%), Dividendos (20%), Renda Fixa (0%), Temáticos (0%)

## 3. Observed Formulas & Mechanics

- **Asset valuation:** `Posição = Cotação * Quantidade` (US sheets also convert `R$ Posição = US$ Posição * Cotação Dólar`).
- **Actual % vs. Target Value:** Each bucket compares current value against its cascading target slice of `Patrimônio Total` (e.g., `Total * Region% * Class% * Bucket%`), and each ticker compares its position against that target bucket slice (`(Meta% - Atual%) * TargetBucketValue`).
- **Action status (`Situação`):** Observed formula `IF(Atual% > Meta%, "Aguardar", "Aportar")`.
- **Rebalance delta (`Aporte` / `Alocação`):** Difference between target value and current value (`TargetValue - CurrentValue`), plus `Quantidade a Alocar = Alocação / Cotação` (BR shares vs. fractional US shares — rounding rules unconfirmed!).
- **External data dependencies & observed failures:**
  - `Distribuição!G29` used `IMPORTHTML("https://www.melhorcambio.com/dolar-hoje", ...)` which returned `#VALUE!` and cascaded `#VALUE!` into `Patrimônio Total` and all `Atual %` / `Aporte` cells.
  - US tabs used `GOOGLEFINANCE("USDBRL")` and `GOOGLEFINANCE(ticker)`; BR tabs used `GOOGLEFINANCE(ticker)`.

## 4. Candidate Open Questions for `investigate`

1. Should users be able to customize regions, asset classes, strategy buckets, and target percentages freely, or start from a fixed template? (Owner: `@VictorGVC`)
2. How should `Situação` (`Aguardar` vs. `Aportar`) handle exact equality or small drift thresholds, and should `Aportar` support simulating a specific new cash contribution (`Aporte`) without selling overweight assets? (Owner: `@VictorGVC`)
3. How should `Quantidade a Alocar` round for BR whole shares (`floor`/`round`) vs. US fractional shares? (Owner: `@VictorGVC`)
4. Should `Caixa BR` / `Caixa EUA` and `Renda Fixa` support manual balances / fixed-income positions without ticker quotes? (Owner: `@VictorGVC`)
5. Which market-data provider(s) and manual-override fallback rules should supply B3, US, and `USDBRL` quotes? (Owner: `@VictorGVC`)
