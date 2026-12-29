import type { Portfolio } from "./portfolio";

/**
 * Editable starter template modeled after docs/research/spreadsheet-baseline.md,
 * initialized with zero positions and excluding Caixa (tracked separately in Issue #4).
 */
export function buildStarterTemplatePortfolio(
  baseCurrency = "BRL",
  idFactory: () => string = () => globalThis.crypto.randomUUID(),
): Portfolio {
  return {
    baseCurrency,
    marketData: {
      quotes: {},
      fxRates: {},
    },
    regions: [
      {
        id: idFactory(),
        name: "Brasil",
        currency: "BRL",
        metaPercent: 75,
        assetClasses: [
          {
            id: idFactory(),
            name: "Ações",
            metaPercent: 50,
            strategyBuckets: [
              { id: idFactory(), name: "Ações Dividendos", metaPercent: 85, assets: [] },
              { id: idFactory(), name: "Ações Valorização", metaPercent: 15, assets: [] },
            ],
          },
          {
            id: idFactory(),
            name: "Fundos Imobiliários",
            metaPercent: 50,
            strategyBuckets: [
              { id: idFactory(), name: "FII Shopping", metaPercent: 20, assets: [] },
              { id: idFactory(), name: "FII Logístico", metaPercent: 25, assets: [] },
              { id: idFactory(), name: "FII Híbrido", metaPercent: 30, assets: [] },
              { id: idFactory(), name: "FII Papel", metaPercent: 25, assets: [] },
            ],
          },
          {
            id: idFactory(),
            name: "Renda Fixa",
            metaPercent: 0,
            strategyBuckets: [],
          },
        ],
      },
      {
        id: idFactory(),
        name: "EUA",
        currency: "USD",
        metaPercent: 25,
        assetClasses: [
          {
            id: idFactory(),
            name: "Ações",
            metaPercent: 35,
            strategyBuckets: [
              { id: idFactory(), name: "Ações EUA Qualidade", metaPercent: 60, assets: [] },
              { id: idFactory(), name: "Ações EUA Dividendos", metaPercent: 40, assets: [] },
              { id: idFactory(), name: "Ações EUA Valorização", metaPercent: 0, assets: [] },
            ],
          },
          {
            id: idFactory(),
            name: "REITs",
            metaPercent: 0,
            strategyBuckets: [
              { id: idFactory(), name: "REITs Qualidade", metaPercent: 0, assets: [] },
              { id: idFactory(), name: "REITs Dividendos", metaPercent: 0, assets: [] },
              { id: idFactory(), name: "REITs Valorização", metaPercent: 0, assets: [] },
            ],
          },
          {
            id: idFactory(),
            name: "ETFs",
            metaPercent: 65,
            strategyBuckets: [
              { id: idFactory(), name: "ETFs Base", metaPercent: 80, assets: [] },
              { id: idFactory(), name: "ETFs Dividendos", metaPercent: 20, assets: [] },
              { id: idFactory(), name: "ETFs Renda Fixa", metaPercent: 0, assets: [] },
              { id: idFactory(), name: "ETFs Temáticos", metaPercent: 0, assets: [] },
            ],
          },
        ],
      },
    ],
  };
}
