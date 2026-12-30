import {
  resolveFxEntry,
  resolveQuoteEntry,
  type MarketDataProviderId,
  type PortfolioMarketData,
  type QuoteSource,
} from "./market-data";
import { fxPairKey, normalizeTicker, type Portfolio } from "./portfolio";

export interface WeightBalance {
  status: "empty" | "balanced" | "under" | "over";
  sumPercent: number;
  differencePercent: number;
}

export interface AssetEvaluation {
  id: string;
  currency: string;
  unitQuote: number | null;
  quoteSource: QuoteSource | null;
  quoteFetchedAt: string | null;
  quoteProvider: MarketDataProviderId | null;
  quoteStale: boolean;
  hasApiQuoteFallback: boolean;
  localValue: number | null;
  atualPercent: number | null;
  incomplete: boolean;
  missingTickers: string[];
}

export interface StrategyBucketEvaluation {
  id: string;
  currency: string;
  localTotal: number | null;
  baseTotal: number | null;
  atualPercent: number | null;
  weightBalance: WeightBalance;
  incomplete: boolean;
  missingTickers: string[];
  assets: Record<string, AssetEvaluation>;
}

export interface AssetClassEvaluation {
  id: string;
  currency: string;
  localTotal: number | null;
  baseTotal: number | null;
  atualPercent: number | null;
  weightBalance: WeightBalance;
  incomplete: boolean;
  missingTickers: string[];
  strategyBuckets: Record<string, StrategyBucketEvaluation>;
}

export interface RegionEvaluation {
  id: string;
  currency: string;
  localTotal: number | null;
  baseTotal: number | null;
  fxPair: string | null;
  fxRate: number | null;
  fxSource: QuoteSource | null;
  fxFetchedAt: string | null;
  fxProvider: MarketDataProviderId | null;
  fxStale: boolean;
  hasApiFxFallback: boolean;
  fxMissing: boolean;
  atualPercent: number | null;
  weightBalance: WeightBalance;
  incomplete: boolean;
  missingTickers: string[];
  assetClasses: Record<string, AssetClassEvaluation>;
}

export interface PortfolioEvaluation {
  baseCurrency: string;
  totalBase: number | null;
  incomplete: boolean;
  missingTickers: string[];
  missingFxPairs: string[];
  requiredFxPairs: Array<{
    pair: string;
    fromCurrency: string;
    toCurrency: string;
    rate: number | null;
    source: QuoteSource | null;
    fetchedAt: string | null;
    provider: MarketDataProviderId | null;
    stale: boolean;
    hasApiFallback: boolean;
  }>;
  weightBalance: WeightBalance;
  regions: Record<string, RegionEvaluation>;
}

const WEIGHT_SCALE = 10_000;
const HUNDRED_SCALED = 100 * WEIGHT_SCALE;

function roundPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function uniqueSorted(items: string[]): string[] {
  return [...new Set(items)].sort();
}

export function evaluateWeightBalance(
  items: ReadonlyArray<{ metaPercent: number }>,
): WeightBalance {
  if (items.length === 0) {
    return { status: "empty", sumPercent: 0, differencePercent: 0 };
  }

  let scaledSum = 0;
  for (const item of items) {
    const safe = Number.isFinite(item.metaPercent) ? item.metaPercent : 0;
    scaledSum += Math.round(safe * WEIGHT_SCALE);
  }

  const sumPercent = scaledSum / WEIGHT_SCALE;
  if (scaledSum === HUNDRED_SCALED) {
    return { status: "balanced", sumPercent: 100, differencePercent: 0 };
  }
  if (scaledSum < HUNDRED_SCALED) {
    return {
      status: "under",
      sumPercent,
      differencePercent: (HUNDRED_SCALED - scaledSum) / WEIGHT_SCALE,
    };
  }
  return {
    status: "over",
    sumPercent,
    differencePercent: (scaledSum - HUNDRED_SCALED) / WEIGHT_SCALE,
  };
}

function computeLocalPercent(value: number | null, parentTotal: number | null): number | null {
  if (value === null || parentTotal === null) return null;
  if (parentTotal === 0) return 0;
  return roundPercent((value / parentTotal) * 100);
}

export function evaluatePortfolio(
  portfolio: Portfolio,
  marketData: PortfolioMarketData = portfolio.marketData,
  now: Date = new Date(),
): PortfolioEvaluation {
  const baseCurrency = portfolio.baseCurrency.toUpperCase();
  const regionsEval: Record<string, RegionEvaluation> = {};
  const allMissingTickers: string[] = [];
  const allMissingFxPairs: string[] = [];
  const fxPairsMap = new Map<
    string,
    {
      pair: string;
      fromCurrency: string;
      toCurrency: string;
      rate: number | null;
      source: QuoteSource | null;
      fetchedAt: string | null;
      provider: MarketDataProviderId | null;
      stale: boolean;
      hasApiFallback: boolean;
    }
  >();

  let canComputePortfolioTotal = true;
  let runningPortfolioBase = 0;

  for (const region of portfolio.regions) {
    const currency = region.currency.toUpperCase();
    const isForeign = currency !== baseCurrency;
    const fxPair = isForeign ? fxPairKey(currency, baseCurrency) : null;
    const resolvedFx = fxPair ? resolveFxEntry(marketData, fxPair, now) : null;
    const hasValidFx = !isForeign || (resolvedFx !== null && resolvedFx.value !== null);
    const fxRate = hasValidFx ? (isForeign ? resolvedFx!.value : 1) : null;
    const fxMissing = isForeign && !hasValidFx;

    if (fxPair && resolvedFx && !fxPairsMap.has(fxPair)) {
      fxPairsMap.set(fxPair, {
        pair: fxPair,
        fromCurrency: currency,
        toCurrency: baseCurrency,
        rate: fxRate,
        source: resolvedFx.source,
        fetchedAt: resolvedFx.fetchedAt,
        provider: resolvedFx.provider,
        stale: resolvedFx.stale,
        hasApiFallback: resolvedFx.hasApiFallback,
      });
    }
    if (fxMissing && fxPair) {
      allMissingFxPairs.push(fxPair);
    }

    const assetClassesEval: Record<string, AssetClassEvaluation> = {};
    const regionMissingTickers: string[] = [];
    let regionLocalSum = 0;
    let regionLocalComplete = true;

    for (const assetClass of region.assetClasses) {
      const bucketsEval: Record<string, StrategyBucketEvaluation> = {};
      const acMissingTickers: string[] = [];
      let acLocalSum = 0;
      let acLocalComplete = true;

      for (const bucket of assetClass.strategyBuckets) {
        const assetsEval: Record<string, AssetEvaluation> = {};
        const bucketMissingTickers: string[] = [];
        let bucketLocalSum = 0;
        let bucketLocalComplete = true;

        for (const asset of bucket.assets) {
          if (asset.kind === "manual") {
            const val = Number.isFinite(asset.manualValue) ? asset.manualValue : 0;
            assetsEval[asset.id] = {
              id: asset.id,
              currency,
              unitQuote: null,
              quoteSource: null,
              quoteFetchedAt: null,
              quoteProvider: null,
              quoteStale: false,
              hasApiQuoteFallback: false,
              localValue: val,
              atualPercent: null,
              incomplete: false,
              missingTickers: [],
            };
            bucketLocalSum += val;
          } else {
            const ticker = normalizeTicker(asset.ticker);
            const resolvedQuote = resolveQuoteEntry(marketData, ticker, now);
            if (resolvedQuote.value === null) {
              bucketMissingTickers.push(ticker);
              bucketLocalComplete = false;
              assetsEval[asset.id] = {
                id: asset.id,
                currency,
                unitQuote: null,
                quoteSource: null,
                quoteFetchedAt: null,
                quoteProvider: null,
                quoteStale: false,
                hasApiQuoteFallback: resolvedQuote.hasApiFallback,
                localValue: null,
                atualPercent: null,
                incomplete: true,
                missingTickers: [ticker],
              };
            } else {
              const val = asset.quantity * resolvedQuote.value;
              assetsEval[asset.id] = {
                id: asset.id,
                currency,
                unitQuote: resolvedQuote.value,
                quoteSource: resolvedQuote.source,
                quoteFetchedAt: resolvedQuote.fetchedAt,
                quoteProvider: resolvedQuote.provider,
                quoteStale: resolvedQuote.stale,
                hasApiQuoteFallback: resolvedQuote.hasApiFallback,
                localValue: val,
                atualPercent: null,
                incomplete: false,
                missingTickers: [],
              };
              bucketLocalSum += val;
            }
          }
        }

        const bucketLocalTotal = bucketLocalComplete ? bucketLocalSum : null;
        for (const asset of bucket.assets) {
          assetsEval[asset.id].atualPercent = computeLocalPercent(
            assetsEval[asset.id].localValue,
            bucketLocalTotal,
          );
        }

        const uniqueBucketMissing = uniqueSorted(bucketMissingTickers);
        if (!bucketLocalComplete) {
          acLocalComplete = false;
          acMissingTickers.push(...uniqueBucketMissing);
        } else {
          acLocalSum += bucketLocalSum;
        }

        const bucketBaseTotal =
          bucketLocalTotal !== null && fxRate !== null ? bucketLocalTotal * fxRate : null;

        bucketsEval[bucket.id] = {
          id: bucket.id,
          currency,
          localTotal: bucketLocalTotal,
          baseTotal: bucketBaseTotal,
          atualPercent: null,
          weightBalance: evaluateWeightBalance(bucket.assets),
          incomplete: !bucketLocalComplete,
          missingTickers: uniqueBucketMissing,
          assets: assetsEval,
        };
      }

      const acLocalTotal = acLocalComplete ? acLocalSum : null;
      for (const bucket of assetClass.strategyBuckets) {
        bucketsEval[bucket.id].atualPercent = computeLocalPercent(
          bucketsEval[bucket.id].localTotal,
          acLocalTotal,
        );
      }

      const uniqueAcMissing = uniqueSorted(acMissingTickers);
      if (!acLocalComplete) {
        regionLocalComplete = false;
        regionMissingTickers.push(...uniqueAcMissing);
      } else {
        regionLocalSum += acLocalSum;
      }

      const acBaseTotal = acLocalTotal !== null && fxRate !== null ? acLocalTotal * fxRate : null;

      assetClassesEval[assetClass.id] = {
        id: assetClass.id,
        currency,
        localTotal: acLocalTotal,
        baseTotal: acBaseTotal,
        atualPercent: null,
        weightBalance: evaluateWeightBalance(assetClass.strategyBuckets),
        incomplete: !acLocalComplete,
        missingTickers: uniqueAcMissing,
        strategyBuckets: bucketsEval,
      };
    }

    const regionLocalTotal = regionLocalComplete ? regionLocalSum : null;
    for (const assetClass of region.assetClasses) {
      assetClassesEval[assetClass.id].atualPercent = computeLocalPercent(
        assetClassesEval[assetClass.id].localTotal,
        regionLocalTotal,
      );
    }

    const uniqueRegionMissing = uniqueSorted(regionMissingTickers);
    if (uniqueRegionMissing.length > 0) {
      allMissingTickers.push(...uniqueRegionMissing);
    }

    const regionBaseTotal =
      regionLocalTotal !== null && fxRate !== null ? regionLocalTotal * fxRate : null;
    const regionIncomplete = !regionLocalComplete || fxMissing;

    if (regionBaseTotal === null) {
      canComputePortfolioTotal = false;
    } else {
      runningPortfolioBase += regionBaseTotal;
    }

    regionsEval[region.id] = {
      id: region.id,
      currency,
      localTotal: regionLocalTotal,
      baseTotal: regionBaseTotal,
      fxPair,
      fxRate,
      fxSource: resolvedFx?.source ?? null,
      fxFetchedAt: resolvedFx?.fetchedAt ?? null,
      fxProvider: resolvedFx?.provider ?? null,
      fxStale: resolvedFx?.stale ?? false,
      hasApiFxFallback: resolvedFx?.hasApiFallback ?? false,
      fxMissing,
      atualPercent: null,
      weightBalance: evaluateWeightBalance(region.assetClasses),
      incomplete: regionIncomplete,
      missingTickers: uniqueRegionMissing,
      assetClasses: assetClassesEval,
    };
  }

  const totalBase = canComputePortfolioTotal ? runningPortfolioBase : null;
  for (const region of portfolio.regions) {
    regionsEval[region.id].atualPercent = computeLocalPercent(
      regionsEval[region.id].baseTotal,
      totalBase,
    );
  }

  return {
    baseCurrency,
    totalBase,
    incomplete: !canComputePortfolioTotal,
    missingTickers: uniqueSorted(allMissingTickers),
    missingFxPairs: uniqueSorted(allMissingFxPairs),
    requiredFxPairs: [...fxPairsMap.values()],
    weightBalance: evaluateWeightBalance(portfolio.regions),
    regions: regionsEval,
  };
}
