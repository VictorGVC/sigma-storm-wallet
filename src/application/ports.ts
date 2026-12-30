import type { AccessRequestRecord } from "@/domain/access-control";
import type { ManualMarketData, Portfolio } from "@/domain/portfolio";

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

export interface AuthVerifier {
  verifyRequest(request: Request): Promise<AuthenticatedUser | null>;
}

export interface PortfolioRepository {
  getByUserId(uid: string): Promise<Portfolio | null>;
  saveForUserId(uid: string, portfolio: Portfolio): Promise<void>;
  reset?(uid?: string): Promise<void>;
}

export interface AccessRequestRepository {
  getByEmail(normalizedEmail: string): Promise<AccessRequestRecord | null>;
  save(record: AccessRequestRecord): Promise<void>;
  listAll(): Promise<AccessRequestRecord[]>;
  reset?(normalizedEmail?: string): Promise<void>;
}

export interface MarketDataProvider {
  getMarketData(portfolio: Portfolio): Promise<ManualMarketData>;
}
