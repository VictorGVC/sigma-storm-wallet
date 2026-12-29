import type { ManualMarketData, Portfolio } from "@/domain/portfolio";

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export interface AuthVerifier {
  verifyRequest(request: Request): Promise<AuthenticatedUser | null>;
}

export interface PortfolioRepository {
  getByUserId(uid: string): Promise<Portfolio | null>;
  saveForUserId(uid: string, portfolio: Portfolio): Promise<void>;
  reset?(uid?: string): Promise<void>;
}

export interface MarketDataProvider {
  getMarketData(portfolio: Portfolio): Promise<ManualMarketData>;
}
