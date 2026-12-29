import type { AuthVerifier, MarketDataProvider, PortfolioRepository } from "@/application/ports";
import { PortfolioService } from "@/application/portfolio-service";
import { FirebaseAuthVerifier } from "./auth/firebase-auth-verifier";
import { TestAuthVerifier } from "./auth/test-auth-verifier";
import { FirestorePortfolioRepository } from "./firestore/firestore-portfolio-repository";
import { ManualMarketDataProvider } from "./market-data/manual-market-data-provider";
import { InMemoryPortfolioRepository } from "./memory/in-memory-portfolio-repository";

export function isTestAuthEnabled(): boolean {
  return process.env.AUTH_MODE === "test";
}

export function isMemoryStorageEnabled(): boolean {
  return process.env.STORAGE_MODE === "memory";
}

export function getAuthVerifier(): AuthVerifier {
  return isTestAuthEnabled() ? new TestAuthVerifier() : new FirebaseAuthVerifier();
}

export function getPortfolioRepository(): PortfolioRepository {
  return isMemoryStorageEnabled()
    ? new InMemoryPortfolioRepository()
    : new FirestorePortfolioRepository();
}

export function getMarketDataProvider(): MarketDataProvider {
  return new ManualMarketDataProvider();
}

export function getPortfolioService(): PortfolioService {
  return new PortfolioService(getPortfolioRepository(), getMarketDataProvider());
}
