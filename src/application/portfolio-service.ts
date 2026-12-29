import {
  applyPortfolioAction,
  createEmptyPortfolio,
  type DomainError,
  type Portfolio,
  type PortfolioAction,
} from "@/domain/portfolio";
import { buildStarterTemplatePortfolio } from "@/domain/starter-template";
import { evaluatePortfolio, type PortfolioEvaluation } from "@/domain/valuation";
import type { MarketDataProvider, PortfolioRepository } from "./ports";

export interface PortfolioView {
  portfolio: Portfolio;
  evaluation: PortfolioEvaluation;
}

export type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: DomainError };

export class PortfolioService {
  constructor(
    private readonly repository: PortfolioRepository,
    private readonly marketDataProvider: MarketDataProvider,
  ) {}

  async getPortfolioView(uid: string): Promise<PortfolioView> {
    const existing = await this.repository.getByUserId(uid);
    const portfolio = existing ?? createEmptyPortfolio("BRL");
    const marketData = await this.marketDataProvider.getMarketData(portfolio);
    const evaluation = evaluatePortfolio(portfolio, marketData);
    return { portfolio, evaluation };
  }

  async applyAction(uid: string, action: PortfolioAction): Promise<ServiceResult<PortfolioView>> {
    const existing = await this.repository.getByUserId(uid);
    const current = existing ?? createEmptyPortfolio("BRL");
    const result = applyPortfolioAction(current, action, undefined, buildStarterTemplatePortfolio);
    if (!result.ok) {
      return result;
    }
    await this.repository.saveForUserId(uid, result.value);
    const marketData = await this.marketDataProvider.getMarketData(result.value);
    const evaluation = evaluatePortfolio(result.value, marketData);
    return {
      ok: true,
      value: { portfolio: result.value, evaluation },
    };
  }
}
