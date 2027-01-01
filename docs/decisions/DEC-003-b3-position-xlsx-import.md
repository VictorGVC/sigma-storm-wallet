# DEC-003 - Free B3 sync via user-uploaded Área do Investidor Position .xlsx report

## Decision

Implement Brazilian custody sync (**B3 Position Import**) via **user-uploaded B3
Área do Investidor Position Excel reports (`.xlsx`)**, parsed strictly
**in-memory** on the server using an open-source MIT/Apache TypeScript `.xlsx`
library (no raw file persistence, no broker/account/CPF storage, 5 MB max upload
size), covering exchange-listed ticker-quoted sheets (`Ações`, `Fundo de
Investimento`, `ETF`, `BDR`) plus lent owned shares on `Empréstimos`
(`Natureza = Doador`, summed with regular custody rows) for **quantities only**
while leaving market prices to [DEC-002](DEC-002-free-market-data-providers.md)
and `Manual-value Assets` (`Tesouro Direto`, `Renda Fixa`) manually managed.

## Context

- Issue #7 asked whether B3 portfolio data can be synced for free within the
  strict zero-billing and self-hosted replicability guardrails of
  [DEC-001](DEC-001-tech-stack-and-hosting.md).
- Automatic market quotes and FX rates are already solved separately by
  [DEC-002](DEC-002-free-market-data-providers.md) and
  [FLOW-003](../flows/FLOW-003-refresh-market-data-quotes-and-fx.md#main-flow);
  the remaining gap is keeping Brazilian custody quantities aligned with B3
  without tedious manual edits.
- `@VictorGVC` confirmed pivoting Issue #7 to a free B3 `.xlsx` Position import
  scoped to listed ticker-quoted assets with an explicit preview/confirmation
  step before saving.

## Alternatives considered

| Alternative | Why it was not chosen |
|---|---|
| Official B3 Área do Investidor APIs (`developers.b3.com.br`) | B3 explicitly restricts direct API access to B2B institutional/fintech clients (*"Não oferecemos acesso direto às APIs para pessoas físicas"*); requires corporate onboarding and commercial contracts, violating free personal use and self-hosted replicability ([DEC-001](DEC-001-tech-stack-and-hosting.md)). |
| Open Finance Brasil (Investments APIs) | Direct consumption requires Banco Central accreditation and mutual-TLS participation in the Open Finance directory; individual apps must rely on paid commercial aggregators (for example Pluggy or Belvo), violating the zero-billing guardrail. |
| Automated browser scraping of `investidor.b3.com.br` | Protected by Azure B2C login, MFA/CAPTCHA, and anti-bot controls; fragile, non-replicable, and contrary to B3 Terms of Service. |
| Auto-creating an `Importado B3` uncategorized bucket for new tickers | Rejected by `@VictorGVC`: moving/re-parenting assets across buckets is not implemented ([FLOW-001](../flows/FLOW-001-manage-portfolio-allocation-hierarchy.md)), and the user prefers being asked for the `Strategy Bucket` (and optional `Name` / `Meta %`) in a preview step so new assets land in the right place immediately. |
| Including Fixed Income (`Tesouro Direto` and `Renda Fixa` CDB/LCI/LCA) in v1 | Deferred by `@VictorGVC`: fixed-income entries lack standard exchange tickers and vary by issuer/maturity naming, so keeping them as `Manual-value Assets` keeps v1 matching deterministic and unambiguous. |

## Consequences

- **Benefits:** Strictly $0/month with zero third-party credentials or paid
  aggregators, 100% replicable for any self-hosted deployment, works inside
  Cloud Run Starter Tier's single-instance memory limits (`5 MB` file cap),
  preserves user privacy by never storing uploaded spreadsheets or PII (CPF,
  broker, account number), and cleanly separates custody quantities (#7) from
  live market prices (#3).
- **Costs and limits accepted:**
  - Requires the user to download the Position `.xlsx` from
    `investidor.b3.com.br` and upload it manually whenever they want to sync
    custody changes (no unattended background sync).
  - B3 can occasionally adjust `.xlsx` sheet names or Portuguese column headers;
    header normalization (case/accent-insensitive matching) and parser unit/E2E
    tests mitigate minor variations, though breaking B3 export changes require a
    parser update.
  - Fixed-income holdings (`Tesouro Direto`, `Renda Fixa`) remain manually
    updated until a future ticket addresses them.

## Related documents

- [DEC-001 - Tech stack, shared Firestore database, and no-cost Cloud Run hosting](DEC-001-tech-stack-and-hosting.md)
- [DEC-002 - Free market-data and FX provider stack behind MarketDataProvider](DEC-002-free-market-data-providers.md)
- [FLOW-004 - Import B3 positions from Position .xlsx report](../flows/FLOW-004-import-b3-positions.md)
- [RULE-006 - B3 Position .xlsx import matching, reconciliation, and privacy](../rules/RULE-006-b3-position-import-matching-and-reconciliation.md)

## Open questions

- None currently open. (Owner: @VictorGVC)

## Record details

| Field | Value |
|---|---|
| Owner | @VictorGVC |
| Last changed in | [PR #13](https://github.com/VictorGVC/sigma-storm-wallet/pull/13) |
