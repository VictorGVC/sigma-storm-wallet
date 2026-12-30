import type { MarketDataFetchRequest, MarketDataProvider } from "@/application/ports";
import type {
  MarketDataBatchResult,
  MarketDataProviderCapabilities,
  ProviderOutcome,
} from "@/domain/market-data";

export interface StubCallLogEntry {
  at: string;
  tickers: Array<{ ticker: string; querySymbol: string; currency: string; provider: string }>;
  fxPairs: Array<{ pair: string; fromCurrency: string; toCurrency: string; provider: string }>;
}

export interface StubMarketDataConfig {
  quotes?: Record<string, number | ProviderOutcome>;
  fxRates?: Record<string, number | ProviderOutcome>;
  capabilities?: Partial<MarketDataProviderCapabilities>;
}

interface StubUserState {
  quotes: Record<string, ProviderOutcome>;
  fxRates: Record<string, ProviderOutcome>;
  capabilities: MarketDataProviderCapabilities;
  calls: StubCallLogEntry[];
}

declare global {
  var __sigmaStormMarketDataStub: Map<string, StubUserState> | undefined;
}

function getStore(): Map<string, StubUserState> {
  if (!globalThis.__sigmaStormMarketDataStub) {
    globalThis.__sigmaStormMarketDataStub = new Map<string, StubUserState>();
  }
  return globalThis.__sigmaStormMarketDataStub;
}

function defaultState(): StubUserState {
  return {
    quotes: {},
    fxRates: {},
    capabilities: {
      brapi: true,
      finnhub: true,
      frankfurter: true,
    },
    calls: [],
  };
}

function getOrCreate(uid: string): StubUserState {
  const store = getStore();
  let existing = store.get(uid);
  if (!existing) {
    existing = defaultState();
    store.set(uid, existing);
  }
  return existing;
}

function toOutcome(raw: number | ProviderOutcome): ProviderOutcome {
  if (typeof raw === "number") {
    return { value: raw };
  }
  return raw;
}

export class StubMarketDataProvider implements MarketDataProvider {
  getCapabilities(uid: string): MarketDataProviderCapabilities {
    return structuredClone(getOrCreate(uid).capabilities);
  }

  async fetchBatch(request: MarketDataFetchRequest): Promise<MarketDataBatchResult> {
    const state = getOrCreate(request.uid);
    state.calls.push({
      at: request.now.toISOString(),
      tickers: request.tickers.map((t) => ({
        ticker: t.ticker,
        querySymbol: t.querySymbol,
        currency: t.currency,
        provider: t.provider,
      })),
      fxPairs: request.fxPairs.map((f) => ({
        pair: f.pair,
        fromCurrency: f.fromCurrency,
        toCurrency: f.toCurrency,
        provider: f.provider,
      })),
    });

    const quotes: Record<string, ProviderOutcome> = {};
    for (const item of request.tickers) {
      const outcome = state.quotes[item.ticker] ?? state.quotes[item.querySymbol];
      quotes[item.ticker] = outcome
        ? structuredClone(outcome)
        : { error: `No stub quote configured for ${item.ticker}.` };
    }

    const fxRates: Record<string, ProviderOutcome> = {};
    for (const item of request.fxPairs) {
      const outcome = state.fxRates[item.pair];
      fxRates[item.pair] = outcome
        ? structuredClone(outcome)
        : { error: `No stub FX rate configured for ${item.pair}.` };
    }

    return { quotes, fxRates };
  }

  configureForUser(uid: string, config: StubMarketDataConfig): void {
    const state = getOrCreate(uid);
    if (config.quotes) {
      for (const [symbol, value] of Object.entries(config.quotes)) {
        state.quotes[symbol.trim().toUpperCase()] = toOutcome(value);
      }
    }
    if (config.fxRates) {
      for (const [pair, value] of Object.entries(config.fxRates)) {
        state.fxRates[pair.trim().toUpperCase()] = toOutcome(value);
      }
    }
    if (config.capabilities) {
      state.capabilities = {
        ...state.capabilities,
        ...config.capabilities,
      };
    }
  }

  getCallLog(uid: string): StubCallLogEntry[] {
    return structuredClone(getOrCreate(uid).calls);
  }

  resetCalls(uid: string): void {
    const state = getStore().get(uid);
    if (state) {
      state.calls = [];
    }
  }

  reset(uid?: string): void {
    const store = getStore();
    if (uid) {
      store.delete(uid);
    } else {
      store.clear();
    }
  }
}
