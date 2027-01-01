import type { AccessRequestRecord } from "@/domain/access-control";
import type { B3RawSheet } from "@/domain/b3-import";
import type {
  FxRefreshCandidate,
  MarketDataBatchResult,
  MarketDataProviderCapabilities,
  TickerRefreshCandidate,
} from "@/domain/market-data";
import type { DomainResult, Portfolio } from "@/domain/portfolio";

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

export interface MarketDataFetchRequest {
  uid: string;
  tickers: TickerRefreshCandidate[];
  fxPairs: FxRefreshCandidate[];
  now: Date;
}

export interface MarketDataProvider {
  getCapabilities(uid: string): MarketDataProviderCapabilities;
  fetchBatch(request: MarketDataFetchRequest): Promise<MarketDataBatchResult>;
}

export interface B3WorkbookReader {
  readWorkbook(buffer: Buffer): Promise<DomainResult<B3RawSheet[]>>;
}
