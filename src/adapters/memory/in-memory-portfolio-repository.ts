import type { PortfolioRepository } from "@/application/ports";
import type { Portfolio } from "@/domain/portfolio";

declare global {
  var __sigmaStormPortfolios: Map<string, Portfolio> | undefined;
}

function getStore(): Map<string, Portfolio> {
  if (!globalThis.__sigmaStormPortfolios) {
    globalThis.__sigmaStormPortfolios = new Map<string, Portfolio>();
  }
  return globalThis.__sigmaStormPortfolios;
}

export class InMemoryPortfolioRepository implements PortfolioRepository {
  async getByUserId(uid: string): Promise<Portfolio | null> {
    const found = getStore().get(uid);
    return found ? structuredClone(found) : null;
  }

  async saveForUserId(uid: string, portfolio: Portfolio): Promise<void> {
    getStore().set(uid, structuredClone(portfolio));
  }

  async reset(uid?: string): Promise<void> {
    const store = getStore();
    if (uid) {
      store.delete(uid);
    } else {
      store.clear();
    }
  }
}
