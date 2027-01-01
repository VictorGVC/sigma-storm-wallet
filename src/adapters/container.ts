import { AccessControlService } from "@/application/access-control-service";
import type {
  AccessRequestRepository,
  AuthVerifier,
  B3WorkbookReader,
  MarketDataProvider,
  PortfolioRepository,
} from "@/application/ports";
import { PortfolioService } from "@/application/portfolio-service";
import { resolveConfiguredOwnerEmail } from "@/domain/access-control";
import { FirebaseAuthVerifier } from "./auth/firebase-auth-verifier";
import { TEST_OWNER_EMAIL_HEADER, TestAuthVerifier } from "./auth/test-auth-verifier";
import { ReadExcelFileWorkbookReader } from "./b3/read-excel-file-workbook-reader";
import { FirestoreAccessRequestRepository } from "./firestore/firestore-access-request-repository";
import { FirestorePortfolioRepository } from "./firestore/firestore-portfolio-repository";
import { CompositeMarketDataProvider } from "./market-data/composite-market-data-provider";
import { StubMarketDataProvider } from "./market-data/stub-market-data-provider";
import { InMemoryAccessRequestRepository } from "./memory/in-memory-access-request-repository";
import { InMemoryPortfolioRepository } from "./memory/in-memory-portfolio-repository";

export const TEST_NOW_HEADER = "x-test-now";

export function isTestAuthEnabled(): boolean {
  return process.env.AUTH_MODE === "test";
}

export function isMemoryStorageEnabled(): boolean {
  return process.env.STORAGE_MODE === "memory";
}

export function isStubMarketDataEnabled(): boolean {
  return process.env.MARKET_DATA_MODE === "stub";
}

export function getAuthVerifier(): AuthVerifier {
  return isTestAuthEnabled() ? new TestAuthVerifier() : new FirebaseAuthVerifier();
}

export function getPortfolioRepository(): PortfolioRepository {
  return isMemoryStorageEnabled()
    ? new InMemoryPortfolioRepository()
    : new FirestorePortfolioRepository();
}

export function getAccessRequestRepository(): AccessRequestRepository {
  return isMemoryStorageEnabled()
    ? new InMemoryAccessRequestRepository()
    : new FirestoreAccessRequestRepository();
}

export function getAccessControlService(): AccessControlService {
  return new AccessControlService(getAccessRequestRepository());
}

export function resolveOwnerEmailForRequest(request: Request): string | null {
  if (isTestAuthEnabled() && request.headers.has(TEST_OWNER_EMAIL_HEADER)) {
    return resolveConfiguredOwnerEmail(request.headers.get(TEST_OWNER_EMAIL_HEADER));
  }
  return resolveConfiguredOwnerEmail(process.env.APP_OWNER_EMAIL);
}

export function resolveNowForRequest(request: Request): Date {
  if (isTestAuthEnabled()) {
    const raw = request.headers.get(TEST_NOW_HEADER)?.trim();
    if (raw) {
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed)) {
        return new Date(parsed);
      }
    }
  }
  return new Date();
}

export function getStubMarketDataProvider(): StubMarketDataProvider {
  return new StubMarketDataProvider();
}

export function getMarketDataProvider(): MarketDataProvider {
  return isStubMarketDataEnabled()
    ? new StubMarketDataProvider()
    : new CompositeMarketDataProvider();
}

export function getB3WorkbookReader(): B3WorkbookReader {
  return new ReadExcelFileWorkbookReader();
}

export function getPortfolioService(): PortfolioService {
  return new PortfolioService(
    getPortfolioRepository(),
    getMarketDataProvider(),
    getB3WorkbookReader(),
  );
}
