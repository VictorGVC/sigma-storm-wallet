import type { MarketDataFetchRequest, MarketDataProvider } from "@/application/ports";
import {
  isValidExternalPrice,
  type MarketDataBatchResult,
  type MarketDataProviderCapabilities,
  type ProviderOutcome,
} from "@/domain/market-data";

const REQUEST_TIMEOUT_MS = 8_000;

async function fetchBrapiQuote(symbol: string, token: string): Promise<ProviderOutcome> {
  try {
    const res = await fetch(`https://brapi.dev/api/quote/${encodeURIComponent(symbol)}`, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) {
      return { error: `brapi.dev returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as {
      results?: Array<{ regularMarketPrice?: unknown }>;
    };
    const price = body.results?.[0]?.regularMarketPrice;
    if (!isValidExternalPrice(price)) {
      return { error: "Invalid or non-positive quote returned by brapi.dev." };
    }
    return { value: price };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to reach brapi.dev.",
    };
  }
}

async function fetchFinnhubQuote(symbol: string, apiKey: string): Promise<ProviderOutcome> {
  try {
    const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}`;
    const res = await fetch(url, {
      headers: {
        "x-finnhub-token": apiKey,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) {
      return { error: `Finnhub returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { c?: unknown };
    if (!isValidExternalPrice(body.c)) {
      return { error: "Invalid or non-positive quote returned by Finnhub." };
    }
    return { value: body.c };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to reach Finnhub.",
    };
  }
}

async function fetchFrankfurterRate(
  fromCurrency: string,
  toCurrency: string,
): Promise<ProviderOutcome> {
  try {
    const url = `https://api.frankfurter.dev/v2/rate/${encodeURIComponent(fromCurrency.toLowerCase())}/${encodeURIComponent(toCurrency.toLowerCase())}`;
    const res = await fetch(url, {
      headers: {
        accept: "application/json",
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) {
      return { error: `Frankfurter returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { rate?: unknown };
    if (!isValidExternalPrice(body.rate)) {
      return { error: "Invalid or non-positive FX rate returned by Frankfurter." };
    }
    return { value: body.rate };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to reach Frankfurter.",
    };
  }
}

export class CompositeMarketDataProvider implements MarketDataProvider {
  private readonly brapiToken: string | null;
  private readonly finnhubApiKey: string | null;

  constructor(
    brapiToken: string | undefined = process.env.BRAPI_TOKEN,
    finnhubApiKey: string | undefined = process.env.FINNHUB_API_KEY,
  ) {
    this.brapiToken = brapiToken?.trim() ? brapiToken.trim() : null;
    this.finnhubApiKey = finnhubApiKey?.trim() ? finnhubApiKey.trim() : null;
  }

  getCapabilities(): MarketDataProviderCapabilities {
    return {
      brapi: Boolean(this.brapiToken),
      finnhub: Boolean(this.finnhubApiKey),
      frankfurter: true,
    };
  }

  async fetchBatch(request: MarketDataFetchRequest): Promise<MarketDataBatchResult> {
    const quotes: Record<string, ProviderOutcome> = {};
    const fxRates: Record<string, ProviderOutcome> = {};

    // brapi.dev free plan enforces concurrency 1, so BRL requests run strictly sequentially.
    const brapiTickers = request.tickers.filter((t) => t.provider === "brapi");
    const finnhubTickers = request.tickers.filter((t) => t.provider === "finnhub");

    const brapiPromise = (async () => {
      if (!this.brapiToken) {
        for (const item of brapiTickers) {
          quotes[item.ticker] = { error: "brapi.dev is not configured (BRAPI_TOKEN missing)." };
        }
        return;
      }
      for (const item of brapiTickers) {
        quotes[item.ticker] = await fetchBrapiQuote(item.querySymbol, this.brapiToken);
      }
    })();

    const finnhubPromise = (async () => {
      if (!this.finnhubApiKey) {
        for (const item of finnhubTickers) {
          quotes[item.ticker] = { error: "Finnhub is not configured (FINNHUB_API_KEY missing)." };
        }
        return;
      }
      for (const item of finnhubTickers) {
        quotes[item.ticker] = await fetchFinnhubQuote(item.querySymbol, this.finnhubApiKey);
      }
    })();

    const fxPromise = (async () => {
      for (const item of request.fxPairs) {
        fxRates[item.pair] = await fetchFrankfurterRate(item.fromCurrency, item.toCurrency);
      }
    })();

    await Promise.all([brapiPromise, finnhubPromise, fxPromise]);

    return { quotes, fxRates };
  }
}
