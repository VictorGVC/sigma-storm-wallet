import type { Portfolio } from "./portfolio";

export type MarketDataProviderId = "brapi" | "finnhub" | "frankfurter";
export type QuoteSource = "manual" | "api";

export const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000;
export const NON_OWNER_DAILY_REFRESH_LIMIT = 2;

export interface ApiMarketEntry {
  value: number;
  fetchedAt: string;
  provider: MarketDataProviderId;
}

export interface DailyRefreshQuotaState {
  utcDate: string;
  count: number;
}

export interface PortfolioMarketData {
  quotes: Record<string, number>;
  fxRates: Record<string, number>;
  apiQuotes?: Record<string, ApiMarketEntry>;
  apiFxRates?: Record<string, ApiMarketEntry>;
  refreshQuota?: DailyRefreshQuotaState;
}

export interface RefreshQuotaView {
  utcDate: string;
  limit: number | null;
  used: number;
  remaining: number | null;
  unlimited: boolean;
}

export interface ResolvedMarketValue {
  value: number | null;
  source: QuoteSource | null;
  fetchedAt: string | null;
  provider: MarketDataProviderId | null;
  stale: boolean;
  hasApiFallback: boolean;
}

export interface MarketDataProviderCapabilities {
  brapi: boolean;
  finnhub: boolean;
  frankfurter: boolean;
}

export interface TickerRefreshCandidate {
  ticker: string;
  querySymbol: string;
  currency: string;
  provider: "brapi" | "finnhub";
}

export interface FxRefreshCandidate {
  pair: string;
  fromCurrency: string;
  toCurrency: string;
  provider: "frankfurter";
}

export interface SkippedRefreshItem {
  kind: "ticker" | "fx";
  symbol: string;
  reason: "unsupported_currency" | "provider_unconfigured";
  message: string;
}

export interface FailedRefreshItem {
  kind: "ticker" | "fx";
  symbol: string;
  provider: MarketDataProviderId;
  reason: string;
}

export interface MarketDataRefreshPlan {
  tickers: TickerRefreshCandidate[];
  fxPairs: FxRefreshCandidate[];
  skipped: SkippedRefreshItem[];
  hasEligibleCalls: boolean;
}

export interface ProviderOutcome {
  value?: number;
  error?: string;
}

export interface MarketDataBatchResult {
  quotes: Record<string, ProviderOutcome>;
  fxRates: Record<string, ProviderOutcome>;
}

export interface MarketDataRefreshSummary {
  updatedTickers: string[];
  updatedFxPairs: string[];
  failed: FailedRefreshItem[];
  skipped: SkippedRefreshItem[];
  consumedQuota: boolean;
}

export function toUtcDateString(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function isValidExternalPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isStaleTimestamp(fetchedAt: string | null | undefined, now: Date): boolean {
  if (!fetchedAt) return false;
  const parsed = Date.parse(fetchedAt);
  if (!Number.isFinite(parsed)) return false;
  return now.getTime() - parsed > STALE_THRESHOLD_MS;
}

export function normalizeB3QuerySymbol(ticker: string): string {
  const normalized = ticker.trim().toUpperCase();
  if (normalized.length > 3 && normalized.endsWith(".SA")) {
    return normalized.slice(0, -3);
  }
  return normalized;
}

function hasManualQuote(marketData: PortfolioMarketData, ticker: string): boolean {
  const raw = marketData.quotes?.[ticker];
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0;
}

function hasManualFx(marketData: PortfolioMarketData, pair: string): boolean {
  const raw = marketData.fxRates?.[pair];
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0;
}

export function resolveQuoteEntry(
  marketData: PortfolioMarketData,
  ticker: string,
  now: Date = new Date(),
): ResolvedMarketValue {
  const key = ticker.trim().toUpperCase();
  const apiEntry = marketData.apiQuotes?.[key];
  const hasApiFallback = Boolean(apiEntry && isValidExternalPrice(apiEntry.value));

  if (hasManualQuote(marketData, key)) {
    return {
      value: marketData.quotes[key],
      source: "manual",
      fetchedAt: null,
      provider: null,
      stale: false,
      hasApiFallback,
    };
  }

  if (apiEntry && isValidExternalPrice(apiEntry.value)) {
    return {
      value: apiEntry.value,
      source: "api",
      fetchedAt: apiEntry.fetchedAt,
      provider: apiEntry.provider,
      stale: isStaleTimestamp(apiEntry.fetchedAt, now),
      hasApiFallback: true,
    };
  }

  return {
    value: null,
    source: null,
    fetchedAt: null,
    provider: null,
    stale: false,
    hasApiFallback: false,
  };
}

export function resolveFxEntry(
  marketData: PortfolioMarketData,
  pair: string,
  now: Date = new Date(),
): ResolvedMarketValue {
  const apiEntry = marketData.apiFxRates?.[pair];
  const hasApiFallback = Boolean(apiEntry && isValidExternalPrice(apiEntry.value));

  if (hasManualFx(marketData, pair)) {
    return {
      value: marketData.fxRates[pair],
      source: "manual",
      fetchedAt: null,
      provider: null,
      stale: false,
      hasApiFallback,
    };
  }

  if (apiEntry && isValidExternalPrice(apiEntry.value)) {
    return {
      value: apiEntry.value,
      source: "api",
      fetchedAt: apiEntry.fetchedAt,
      provider: apiEntry.provider,
      stale: isStaleTimestamp(apiEntry.fetchedAt, now),
      hasApiFallback: true,
    };
  }

  return {
    value: null,
    source: null,
    fetchedAt: null,
    provider: null,
    stale: false,
    hasApiFallback: false,
  };
}

export function getRefreshQuotaView(
  marketData: PortfolioMarketData,
  isOwner: boolean,
  now: Date = new Date(),
): RefreshQuotaView {
  const utcDate = toUtcDateString(now);
  const used = marketData.refreshQuota?.utcDate === utcDate ? marketData.refreshQuota.count : 0;

  if (isOwner) {
    return {
      utcDate,
      limit: null,
      used,
      remaining: null,
      unlimited: true,
    };
  }

  const remaining = Math.max(0, NON_OWNER_DAILY_REFRESH_LIMIT - used);
  return {
    utcDate,
    limit: NON_OWNER_DAILY_REFRESH_LIMIT,
    used,
    remaining,
    unlimited: false,
  };
}

export function planMarketDataRefresh(
  portfolio: Portfolio,
  capabilities: MarketDataProviderCapabilities,
): MarketDataRefreshPlan {
  const baseCurrency = portfolio.baseCurrency.trim().toUpperCase();
  const tickers: TickerRefreshCandidate[] = [];
  const fxPairs: FxRefreshCandidate[] = [];
  const skipped: SkippedRefreshItem[] = [];
  const seenTickers = new Set<string>();
  const seenFxPairs = new Set<string>();

  for (const region of portfolio.regions) {
    const currency = region.currency.trim().toUpperCase();

    if (currency !== baseCurrency) {
      const pair = `${currency}:${baseCurrency}`;
      if (!seenFxPairs.has(pair)) {
        seenFxPairs.add(pair);
        if (!hasManualFx(portfolio.marketData, pair)) {
          if (!capabilities.frankfurter) {
            skipped.push({
              kind: "fx",
              symbol: pair,
              reason: "provider_unconfigured",
              message: "Frankfurter FX provider is not available.",
            });
          } else {
            fxPairs.push({
              pair,
              fromCurrency: currency,
              toCurrency: baseCurrency,
              provider: "frankfurter",
            });
          }
        }
      }
    }

    for (const assetClass of region.assetClasses) {
      for (const bucket of assetClass.strategyBuckets) {
        for (const asset of bucket.assets) {
          if (asset.kind !== "ticker") continue;

          const ticker = asset.ticker.trim().toUpperCase();
          if (seenTickers.has(ticker)) continue;
          seenTickers.add(ticker);

          if (hasManualQuote(portfolio.marketData, ticker)) continue;

          if (currency === "BRL") {
            if (!capabilities.brapi) {
              skipped.push({
                kind: "ticker",
                symbol: ticker,
                reason: "provider_unconfigured",
                message: "brapi.dev is not configured (BRAPI_TOKEN missing).",
              });
            } else {
              tickers.push({
                ticker,
                querySymbol: normalizeB3QuerySymbol(ticker),
                currency,
                provider: "brapi",
              });
            }
          } else if (currency === "USD") {
            if (!capabilities.finnhub) {
              skipped.push({
                kind: "ticker",
                symbol: ticker,
                reason: "provider_unconfigured",
                message: "Finnhub is not configured (FINNHUB_API_KEY missing).",
              });
            } else {
              tickers.push({
                ticker,
                querySymbol: ticker,
                currency,
                provider: "finnhub",
              });
            }
          } else {
            skipped.push({
              kind: "ticker",
              symbol: ticker,
              reason: "unsupported_currency",
              message: `No automatic quote provider configured for ${currency}.`,
            });
          }
        }
      }
    }
  }

  return {
    tickers,
    fxPairs,
    skipped,
    hasEligibleCalls: tickers.length > 0 || fxPairs.length > 0,
  };
}

export function applyRefreshResults(
  current: Portfolio,
  plan: MarketDataRefreshPlan,
  batchResult: MarketDataBatchResult,
  options: { isOwner: boolean; now: Date; consumedQuota: boolean },
): { portfolio: Portfolio; summary: MarketDataRefreshSummary } {
  const next = structuredClone(current);
  const apiQuotes: Record<string, ApiMarketEntry> = { ...(next.marketData.apiQuotes ?? {}) };
  const apiFxRates: Record<string, ApiMarketEntry> = { ...(next.marketData.apiFxRates ?? {}) };
  const nowIso = options.now.toISOString();

  if (!options.isOwner && options.consumedQuota) {
    const utcDate = toUtcDateString(options.now);
    const prevCount =
      next.marketData.refreshQuota?.utcDate === utcDate ? next.marketData.refreshQuota.count : 0;
    next.marketData.refreshQuota = { utcDate, count: prevCount + 1 };
  }

  const updatedTickers: string[] = [];
  const updatedFxPairs: string[] = [];
  const failed: FailedRefreshItem[] = [];

  for (const candidate of plan.tickers) {
    if (hasManualQuote(next.marketData, candidate.ticker)) continue;
    const outcome = batchResult.quotes[candidate.ticker];
    if (!outcome || outcome.error) {
      failed.push({
        kind: "ticker",
        symbol: candidate.ticker,
        provider: candidate.provider,
        reason: outcome?.error ?? "No quote returned.",
      });
      continue;
    }
    if (!isValidExternalPrice(outcome.value)) {
      failed.push({
        kind: "ticker",
        symbol: candidate.ticker,
        provider: candidate.provider,
        reason: "Invalid or non-positive quote returned by provider.",
      });
      continue;
    }
    apiQuotes[candidate.ticker] = {
      value: outcome.value,
      fetchedAt: nowIso,
      provider: candidate.provider,
    };
    updatedTickers.push(candidate.ticker);
  }

  for (const candidate of plan.fxPairs) {
    if (hasManualFx(next.marketData, candidate.pair)) continue;
    const outcome = batchResult.fxRates[candidate.pair];
    if (!outcome || outcome.error) {
      failed.push({
        kind: "fx",
        symbol: candidate.pair,
        provider: candidate.provider,
        reason: outcome?.error ?? "No FX rate returned.",
      });
      continue;
    }
    if (!isValidExternalPrice(outcome.value)) {
      failed.push({
        kind: "fx",
        symbol: candidate.pair,
        provider: candidate.provider,
        reason: "Invalid or non-positive FX rate returned by provider.",
      });
      continue;
    }
    apiFxRates[candidate.pair] = {
      value: outcome.value,
      fetchedAt: nowIso,
      provider: candidate.provider,
    };
    updatedFxPairs.push(candidate.pair);
  }

  next.marketData.apiQuotes = apiQuotes;
  next.marketData.apiFxRates = apiFxRates;

  return {
    portfolio: next,
    summary: {
      updatedTickers,
      updatedFxPairs,
      failed,
      skipped: plan.skipped,
      consumedQuota: options.consumedQuota,
    },
  };
}
