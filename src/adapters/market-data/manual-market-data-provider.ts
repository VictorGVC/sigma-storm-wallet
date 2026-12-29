import type { MarketDataProvider } from "@/application/ports";
import type { ManualMarketData, Portfolio } from "@/domain/portfolio";

export class ManualMarketDataProvider implements MarketDataProvider {
  async getMarketData(portfolio: Portfolio): Promise<ManualMarketData> {
    return structuredClone(portfolio.marketData);
  }
}
