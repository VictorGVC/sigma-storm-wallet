# Glossary

Canonical domain terms for **sigma-storm-wallet**. Terms are confirmed by
`@VictorGVC` during `investigate` and `capture`.

- **Portfolio** (`Carteira`): A single Approved User's complete collection of
  regions, asset classes, strategy buckets, assets, and quote/FX entries
  (API-fetched and manual overrides).
  _Relates to_: Approved User, Base Currency, Region, Market Data Refresh.
- **App Owner**: The administrator identified by the configured
  `APP_OWNER_EMAIL` environment variable who is always authorized to access
  their own Portfolio and manage user access approvals.
  _Relates to_: Approved User, Access Request.
- **Approved User**: A signed-in Google account whose verified email matches
  either the App Owner or an `approved` Access Request, granting access to their
  own Portfolio.
  _Relates to_: App Owner, Portfolio, Access Request.
- **Access Request**: A per-email access-control record tracking whether a
  signed-in or pre-approved user's access status is `pending`, `approved`,
  `rejected`, or `revoked`.
  _Relates to_: App Owner, Approved User.
- **Base Currency**: The single currency into which a Portfolio consolidates all
  Region totals for cross-region valuation (default `BRL`).
  _Relates to_: Portfolio, Region, FX Rate.
- **Region**: The top-level hierarchy group inside a Portfolio (for example,
  `Brasil` or `EUA`) that defines the Currency inherited by every descendant
  level beneath it.
  _Relates to_: Portfolio, Asset Class, Base Currency, FX Rate.
- **Asset Class**: The second-level hierarchy group inside a Region (for
  example, `Ações`, `Fundos Imobiliários`, `Renda Fixa`, `REITs`, or `ETFs`).
  _Relates to_: Region, Strategy Bucket.
- **Strategy Bucket**: The third-level hierarchy group inside an Asset Class
  (for example, `Ações Dividendos` or `ETFs Base`) that holds individual Assets.
  _Relates to_: Asset Class, Asset.
- **Asset**: A fourth-level leaf holding inside a Strategy Bucket, valued in its
  Region's currency as either a **Ticker-quoted Asset** (`Quantity * Quote`,
  such as a stock, FII, REIT, or ETF) or a **Manual-value Asset** (a
  user-entered balance, such as `Tesouro Selic` or `CDB`).
  _Relates to_: Strategy Bucket, Quote, Target Weight, Actual Allocation.
- **Target Weight** (`Meta %`): The desired percentage share (`0%` to `100%`)
  assigned to a Region, Asset Class, Strategy Bucket, or Asset relative to its
  immediate parent.
  _Relates to_: Actual Allocation, Region, Asset Class, Strategy Bucket, Asset.
- **Actual Allocation** (`Atual %`): The current percentage share of a Region,
  Asset Class, Strategy Bucket, or Asset relative to its immediate parent's
  total value (defaulting to `0%` when the parent total is `0`).
  _Relates to_: Target Weight, Portfolio, Region, Asset Class, Strategy Bucket,
  Asset.
- **Quote** (`Cotação`): The unit market price of a Ticker-quoted Asset in its
  Region's currency.
  _Relates to_: Asset, FX Rate, Manual Override, Market Data Refresh.
- **FX Rate**: The conversion factor from a foreign Region's currency into the
  Portfolio's Base Currency (for example, `USDBRL` converting `USD` into `BRL`).
  _Relates to_: Region, Base Currency, Portfolio, Manual Override, Market Data
  Refresh.
- **Manual Override** (`Sobrescrita Manual`): A user-entered `Quote` or
  `FX Rate` that takes precedence over external API updates during a Market Data
  Refresh until explicitly cleared by the user.
  _Relates to_: Quote, FX Rate, Market Data Refresh.
- **Market Data Refresh** (`Atualização de Cotações`): An explicit
  user-triggered operation that fetches fresh `Quotes` and `FX Rates` from
  configured free external providers and persists them to the user's Portfolio.
  _Relates to_: Portfolio, Quote, FX Rate, Manual Override.
- **B3 Position Import** (`Importação de Posição B3`): A user-initiated
  two-step preview-and-apply workflow that parses an uploaded B3 Área do
  Investidor Position Excel report (`.xlsx`) in memory to update or add
  exchange-listed `BRL` `Ticker-quoted Assets` and reconcile absent `BRL`
  ticker holdings without calling external APIs or persisting raw broker files.
  _Relates to_: Portfolio, Region, Strategy Bucket, Asset, Market Data Refresh.

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #12](https://github.com/VictorGVC/sigma-storm-wallet/pull/12) |
