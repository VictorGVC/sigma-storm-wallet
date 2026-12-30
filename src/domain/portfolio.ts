import type { PortfolioMarketData } from "./market-data";

export interface TickerAsset {
  id: string;
  kind: "ticker";
  ticker: string;
  name: string;
  quantity: number;
  metaPercent: number;
}

export interface ManualAsset {
  id: string;
  kind: "manual";
  name: string;
  manualValue: number;
  metaPercent: number;
}

export type Asset = TickerAsset | ManualAsset;

export interface StrategyBucket {
  id: string;
  name: string;
  metaPercent: number;
  assets: Asset[];
}

export interface AssetClass {
  id: string;
  name: string;
  metaPercent: number;
  strategyBuckets: StrategyBucket[];
}

export interface Region {
  id: string;
  name: string;
  currency: string;
  metaPercent: number;
  assetClasses: AssetClass[];
}

export type ManualMarketData = PortfolioMarketData;

export interface Portfolio {
  baseCurrency: string;
  regions: Region[];
  marketData: PortfolioMarketData;
}

export type PortfolioAction =
  | { type: "setBaseCurrency"; baseCurrency: string }
  | { type: "applyStarterTemplate" }
  | { type: "createRegion"; name: string; currency: string; metaPercent: number }
  | { type: "updateRegion"; regionId: string; name: string; currency: string; metaPercent: number }
  | { type: "deleteRegion"; regionId: string }
  | { type: "createAssetClass"; regionId: string; name: string; metaPercent: number }
  | {
      type: "updateAssetClass";
      regionId: string;
      assetClassId: string;
      name: string;
      metaPercent: number;
    }
  | { type: "deleteAssetClass"; regionId: string; assetClassId: string }
  | {
      type: "createStrategyBucket";
      regionId: string;
      assetClassId: string;
      name: string;
      metaPercent: number;
    }
  | {
      type: "updateStrategyBucket";
      regionId: string;
      assetClassId: string;
      bucketId: string;
      name: string;
      metaPercent: number;
    }
  | { type: "deleteStrategyBucket"; regionId: string; assetClassId: string; bucketId: string }
  | {
      type: "createAsset";
      regionId: string;
      assetClassId: string;
      bucketId: string;
      kind: "ticker";
      ticker: string;
      name?: string;
      quantity: number;
      metaPercent: number;
      initialQuote?: number | null;
    }
  | {
      type: "createAsset";
      regionId: string;
      assetClassId: string;
      bucketId: string;
      kind: "manual";
      name: string;
      manualValue: number;
      metaPercent: number;
    }
  | {
      type: "updateAsset";
      regionId: string;
      assetClassId: string;
      bucketId: string;
      assetId: string;
      name: string;
      metaPercent: number;
      quantity?: number;
      manualValue?: number;
    }
  | {
      type: "deleteAsset";
      regionId: string;
      assetClassId: string;
      bucketId: string;
      assetId: string;
    }
  | { type: "setManualQuote"; ticker: string; quote: number | null }
  | { type: "setFxRate"; fromCurrency: string; toCurrency?: string; rate: number | null };

export interface DomainError {
  code: string;
  message: string;
  field?: string;
}

export type DomainResult<T> = { ok: true; value: T } | { ok: false; error: DomainError };

export function createEmptyPortfolio(baseCurrency = "BRL"): Portfolio {
  return {
    baseCurrency: normalizeCurrency(baseCurrency) ?? "BRL",
    regions: [],
    marketData: {
      quotes: {},
      fxRates: {},
      apiQuotes: {},
      apiFxRates: {},
    },
  };
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function normalizeTicker(ticker: string): string {
  return ticker.trim().toUpperCase();
}

export function normalizeCurrency(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

export function fxPairKey(fromCurrency: string, toCurrency: string): string {
  return `${fromCurrency.trim().toUpperCase()}:${toCurrency.trim().toUpperCase()}`;
}

export function countRegionAssets(region: Region): number {
  let count = 0;
  for (const assetClass of region.assetClasses) {
    for (const bucket of assetClass.strategyBuckets) {
      count += bucket.assets.length;
    }
  }
  return count;
}

export function countAssetClassDescendants(assetClass: AssetClass): number {
  let count = assetClass.strategyBuckets.length;
  for (const bucket of assetClass.strategyBuckets) {
    count += bucket.assets.length;
  }
  return count;
}

export function countRegionDescendants(region: Region): number {
  let count = region.assetClasses.length;
  for (const assetClass of region.assetClasses) {
    count += countAssetClassDescendants(assetClass);
  }
  return count;
}

function defaultIdFactory(): string {
  return globalThis.crypto.randomUUID();
}

function fail(code: string, message: string, field?: string): DomainResult<never> {
  return { ok: false, error: { code, message, field } };
}

function validateMetaPercent(value: unknown): DomainResult<number> {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
    return fail(
      "INVALID_META_PERCENT",
      "Meta % must be a number between 0 and 100.",
      "metaPercent",
    );
  }
  return { ok: true, value };
}

function validateNonNegative(
  value: unknown,
  code: string,
  label: string,
  field: string,
): DomainResult<number> {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return fail(code, `${label} must be a number greater than or equal to 0.`, field);
  }
  return { ok: true, value };
}

function validatePositive(
  value: unknown,
  code: string,
  label: string,
  field: string,
): DomainResult<number> {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return fail(code, `${label} must be a number greater than 0.`, field);
  }
  return { ok: true, value };
}

function validateNonEmptyName(name: unknown, label: string): DomainResult<string> {
  if (typeof name !== "string" || name.trim().length === 0) {
    return fail("INVALID_NAME", `${label} name is required.`, "name");
  }
  return { ok: true, value: name.trim() };
}

function findTickerAcrossPortfolio(
  portfolio: Portfolio,
  ticker: string,
  excludeAssetId?: string,
): Asset | undefined {
  const target = normalizeTicker(ticker);
  for (const region of portfolio.regions) {
    for (const assetClass of region.assetClasses) {
      for (const bucket of assetClass.strategyBuckets) {
        for (const asset of bucket.assets) {
          if (
            asset.kind === "ticker" &&
            asset.id !== excludeAssetId &&
            normalizeTicker(asset.ticker) === target
          ) {
            return asset;
          }
        }
      }
    }
  }
  return undefined;
}

function collectDeletedTickersFromBucket(bucket: StrategyBucket): string[] {
  return bucket.assets
    .filter((a): a is TickerAsset => a.kind === "ticker")
    .map((a) => normalizeTicker(a.ticker));
}

function removeQuotes(portfolio: Portfolio, tickers: string[]): void {
  for (const ticker of tickers) {
    const key = normalizeTicker(ticker);
    delete portfolio.marketData.quotes[key];
    if (portfolio.marketData.apiQuotes) {
      delete portfolio.marketData.apiQuotes[key];
    }
  }
}

export function applyPortfolioAction(
  current: Portfolio,
  action: PortfolioAction,
  idFactory: () => string = defaultIdFactory,
  starterTemplateBuilder?: (baseCurrency: string, ids: () => string) => Portfolio,
): DomainResult<Portfolio> {
  const next: Portfolio = structuredClone(current);

  switch (action.type) {
    case "setBaseCurrency": {
      const currency = normalizeCurrency(action.baseCurrency ?? "");
      if (!currency) {
        return fail(
          "INVALID_CURRENCY",
          "Base currency must be a 3-letter ISO code (e.g. BRL, USD).",
          "baseCurrency",
        );
      }
      next.baseCurrency = currency;
      return { ok: true, value: next };
    }

    case "applyStarterTemplate": {
      if (next.regions.length > 0) {
        return fail(
          "PORTFOLIO_NOT_EMPTY",
          "Starter template can only be applied to an empty portfolio.",
        );
      }
      if (!starterTemplateBuilder) {
        return fail("TEMPLATE_UNAVAILABLE", "Starter template builder is not configured.");
      }
      return { ok: true, value: starterTemplateBuilder(next.baseCurrency, idFactory) };
    }

    case "createRegion": {
      const nameRes = validateNonEmptyName(action.name, "Region");
      if (!nameRes.ok) return nameRes;
      const currency = normalizeCurrency(action.currency ?? "");
      if (!currency) {
        return fail(
          "INVALID_CURRENCY",
          "Region currency must be a 3-letter ISO code (e.g. BRL, USD).",
          "currency",
        );
      }
      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      const duplicate = next.regions.some(
        (r) => normalizeName(r.name) === normalizeName(nameRes.value),
      );
      if (duplicate) {
        return fail("DUPLICATE_SIBLING_NAME", `Region "${nameRes.value}" already exists.`, "name");
      }

      next.regions.push({
        id: idFactory(),
        name: nameRes.value,
        currency,
        metaPercent: metaRes.value,
        assetClasses: [],
      });
      return { ok: true, value: next };
    }

    case "updateRegion": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");

      const nameRes = validateNonEmptyName(action.name, "Region");
      if (!nameRes.ok) return nameRes;
      const currency = normalizeCurrency(action.currency ?? "");
      if (!currency) {
        return fail(
          "INVALID_CURRENCY",
          "Region currency must be a 3-letter ISO code (e.g. BRL, USD).",
          "currency",
        );
      }
      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      const duplicate = next.regions.some(
        (r) => r.id !== region.id && normalizeName(r.name) === normalizeName(nameRes.value),
      );
      if (duplicate) {
        return fail("DUPLICATE_SIBLING_NAME", `Region "${nameRes.value}" already exists.`, "name");
      }

      if (currency !== region.currency && countRegionAssets(region) > 0) {
        return fail(
          "REGION_CURRENCY_LOCKED",
          `Currency for "${region.name}" is locked because it contains assets.`,
          "currency",
        );
      }

      region.name = nameRes.value;
      region.currency = currency;
      region.metaPercent = metaRes.value;
      return { ok: true, value: next };
    }

    case "deleteRegion": {
      const idx = next.regions.findIndex((r) => r.id === action.regionId);
      if (idx === -1) return fail("REGION_NOT_FOUND", "Region not found.");
      const [removed] = next.regions.splice(idx, 1);
      const deletedTickers: string[] = [];
      for (const ac of removed.assetClasses) {
        for (const bucket of ac.strategyBuckets) {
          deletedTickers.push(...collectDeletedTickersFromBucket(bucket));
        }
      }
      removeQuotes(next, deletedTickers);
      return { ok: true, value: next };
    }

    case "createAssetClass": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");

      const nameRes = validateNonEmptyName(action.name, "Asset class");
      if (!nameRes.ok) return nameRes;
      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      const duplicate = region.assetClasses.some(
        (ac) => normalizeName(ac.name) === normalizeName(nameRes.value),
      );
      if (duplicate) {
        return fail(
          "DUPLICATE_SIBLING_NAME",
          `Asset class "${nameRes.value}" already exists under "${region.name}".`,
          "name",
        );
      }

      region.assetClasses.push({
        id: idFactory(),
        name: nameRes.value,
        metaPercent: metaRes.value,
        strategyBuckets: [],
      });
      return { ok: true, value: next };
    }

    case "updateAssetClass": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const assetClass = region.assetClasses.find((ac) => ac.id === action.assetClassId);
      if (!assetClass) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");

      const nameRes = validateNonEmptyName(action.name, "Asset class");
      if (!nameRes.ok) return nameRes;
      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      const duplicate = region.assetClasses.some(
        (ac) => ac.id !== assetClass.id && normalizeName(ac.name) === normalizeName(nameRes.value),
      );
      if (duplicate) {
        return fail(
          "DUPLICATE_SIBLING_NAME",
          `Asset class "${nameRes.value}" already exists under "${region.name}".`,
          "name",
        );
      }

      assetClass.name = nameRes.value;
      assetClass.metaPercent = metaRes.value;
      return { ok: true, value: next };
    }

    case "deleteAssetClass": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const idx = region.assetClasses.findIndex((ac) => ac.id === action.assetClassId);
      if (idx === -1) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");
      const [removed] = region.assetClasses.splice(idx, 1);
      const deletedTickers: string[] = [];
      for (const bucket of removed.strategyBuckets) {
        deletedTickers.push(...collectDeletedTickersFromBucket(bucket));
      }
      removeQuotes(next, deletedTickers);
      return { ok: true, value: next };
    }

    case "createStrategyBucket": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const assetClass = region.assetClasses.find((ac) => ac.id === action.assetClassId);
      if (!assetClass) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");

      const nameRes = validateNonEmptyName(action.name, "Strategy bucket");
      if (!nameRes.ok) return nameRes;
      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      const duplicate = assetClass.strategyBuckets.some(
        (sb) => normalizeName(sb.name) === normalizeName(nameRes.value),
      );
      if (duplicate) {
        return fail(
          "DUPLICATE_SIBLING_NAME",
          `Strategy bucket "${nameRes.value}" already exists under "${assetClass.name}".`,
          "name",
        );
      }

      assetClass.strategyBuckets.push({
        id: idFactory(),
        name: nameRes.value,
        metaPercent: metaRes.value,
        assets: [],
      });
      return { ok: true, value: next };
    }

    case "updateStrategyBucket": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const assetClass = region.assetClasses.find((ac) => ac.id === action.assetClassId);
      if (!assetClass) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");
      const bucket = assetClass.strategyBuckets.find((sb) => sb.id === action.bucketId);
      if (!bucket) return fail("STRATEGY_BUCKET_NOT_FOUND", "Strategy bucket not found.");

      const nameRes = validateNonEmptyName(action.name, "Strategy bucket");
      if (!nameRes.ok) return nameRes;
      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      const duplicate = assetClass.strategyBuckets.some(
        (sb) => sb.id !== bucket.id && normalizeName(sb.name) === normalizeName(nameRes.value),
      );
      if (duplicate) {
        return fail(
          "DUPLICATE_SIBLING_NAME",
          `Strategy bucket "${nameRes.value}" already exists under "${assetClass.name}".`,
          "name",
        );
      }

      bucket.name = nameRes.value;
      bucket.metaPercent = metaRes.value;
      return { ok: true, value: next };
    }

    case "deleteStrategyBucket": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const assetClass = region.assetClasses.find((ac) => ac.id === action.assetClassId);
      if (!assetClass) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");
      const idx = assetClass.strategyBuckets.findIndex((sb) => sb.id === action.bucketId);
      if (idx === -1) return fail("STRATEGY_BUCKET_NOT_FOUND", "Strategy bucket not found.");
      const [removed] = assetClass.strategyBuckets.splice(idx, 1);
      removeQuotes(next, collectDeletedTickersFromBucket(removed));
      return { ok: true, value: next };
    }

    case "createAsset": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const assetClass = region.assetClasses.find((ac) => ac.id === action.assetClassId);
      if (!assetClass) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");
      const bucket = assetClass.strategyBuckets.find((sb) => sb.id === action.bucketId);
      if (!bucket) return fail("STRATEGY_BUCKET_NOT_FOUND", "Strategy bucket not found.");

      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      if (action.kind === "ticker") {
        if (typeof action.ticker !== "string" || action.ticker.trim().length === 0) {
          return fail("INVALID_TICKER", "Ticker symbol is required.", "ticker");
        }
        const ticker = normalizeTicker(action.ticker);
        if (findTickerAcrossPortfolio(next, ticker)) {
          return fail(
            "DUPLICATE_TICKER",
            `Ticker "${ticker}" already exists in the portfolio.`,
            "ticker",
          );
        }

        const displayName =
          action.name && action.name.trim().length > 0 ? action.name.trim() : ticker;
        const dupName = bucket.assets.some(
          (a) => normalizeName(a.name) === normalizeName(displayName),
        );
        if (dupName) {
          return fail(
            "DUPLICATE_SIBLING_NAME",
            `Asset "${displayName}" already exists under "${bucket.name}".`,
            "name",
          );
        }

        const qtyRes = validateNonNegative(
          action.quantity,
          "INVALID_QUANTITY",
          "Quantity",
          "quantity",
        );
        if (!qtyRes.ok) return qtyRes;

        if (action.initialQuote !== undefined && action.initialQuote !== null) {
          const quoteRes = validateNonNegative(
            action.initialQuote,
            "INVALID_QUOTE",
            "Quote",
            "initialQuote",
          );
          if (!quoteRes.ok) return quoteRes;
          next.marketData.quotes[ticker] = quoteRes.value;
        }

        bucket.assets.push({
          id: idFactory(),
          kind: "ticker",
          ticker,
          name: displayName,
          quantity: qtyRes.value,
          metaPercent: metaRes.value,
        });
        return { ok: true, value: next };
      }

      if (action.kind === "manual") {
        const nameRes = validateNonEmptyName(action.name, "Asset");
        if (!nameRes.ok) return nameRes;
        const dupName = bucket.assets.some(
          (a) => normalizeName(a.name) === normalizeName(nameRes.value),
        );
        if (dupName) {
          return fail(
            "DUPLICATE_SIBLING_NAME",
            `Asset "${nameRes.value}" already exists under "${bucket.name}".`,
            "name",
          );
        }
        const valueRes = validateNonNegative(
          action.manualValue,
          "INVALID_MANUAL_VALUE",
          "Manual value",
          "manualValue",
        );
        if (!valueRes.ok) return valueRes;

        bucket.assets.push({
          id: idFactory(),
          kind: "manual",
          name: nameRes.value,
          manualValue: valueRes.value,
          metaPercent: metaRes.value,
        });
        return { ok: true, value: next };
      }

      return fail("INVALID_ASSET_KIND", "Asset kind must be ticker or manual.", "kind");
    }

    case "updateAsset": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const assetClass = region.assetClasses.find((ac) => ac.id === action.assetClassId);
      if (!assetClass) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");
      const bucket = assetClass.strategyBuckets.find((sb) => sb.id === action.bucketId);
      if (!bucket) return fail("STRATEGY_BUCKET_NOT_FOUND", "Strategy bucket not found.");
      const asset = bucket.assets.find((a) => a.id === action.assetId);
      if (!asset) return fail("ASSET_NOT_FOUND", "Asset not found.");

      const nameRes = validateNonEmptyName(action.name, "Asset");
      if (!nameRes.ok) return nameRes;
      const metaRes = validateMetaPercent(action.metaPercent);
      if (!metaRes.ok) return metaRes;

      const dupName = bucket.assets.some(
        (a) => a.id !== asset.id && normalizeName(a.name) === normalizeName(nameRes.value),
      );
      if (dupName) {
        return fail(
          "DUPLICATE_SIBLING_NAME",
          `Asset "${nameRes.value}" already exists under "${bucket.name}".`,
          "name",
        );
      }

      if (asset.kind === "ticker") {
        const nextQty = action.quantity !== undefined ? action.quantity : asset.quantity;
        const qtyRes = validateNonNegative(nextQty, "INVALID_QUANTITY", "Quantity", "quantity");
        if (!qtyRes.ok) return qtyRes;
        asset.name = nameRes.value;
        asset.quantity = qtyRes.value;
        asset.metaPercent = metaRes.value;
        return { ok: true, value: next };
      }

      const nextValue = action.manualValue !== undefined ? action.manualValue : asset.manualValue;
      const valueRes = validateNonNegative(
        nextValue,
        "INVALID_MANUAL_VALUE",
        "Manual value",
        "manualValue",
      );
      if (!valueRes.ok) return valueRes;
      asset.name = nameRes.value;
      asset.manualValue = valueRes.value;
      asset.metaPercent = metaRes.value;
      return { ok: true, value: next };
    }

    case "deleteAsset": {
      const region = next.regions.find((r) => r.id === action.regionId);
      if (!region) return fail("REGION_NOT_FOUND", "Region not found.");
      const assetClass = region.assetClasses.find((ac) => ac.id === action.assetClassId);
      if (!assetClass) return fail("ASSET_CLASS_NOT_FOUND", "Asset class not found.");
      const bucket = assetClass.strategyBuckets.find((sb) => sb.id === action.bucketId);
      if (!bucket) return fail("STRATEGY_BUCKET_NOT_FOUND", "Strategy bucket not found.");
      const idx = bucket.assets.findIndex((a) => a.id === action.assetId);
      if (idx === -1) return fail("ASSET_NOT_FOUND", "Asset not found.");
      const [removed] = bucket.assets.splice(idx, 1);
      if (removed.kind === "ticker") {
        removeQuotes(next, [removed.ticker]);
      }
      return { ok: true, value: next };
    }

    case "setManualQuote": {
      if (typeof action.ticker !== "string" || action.ticker.trim().length === 0) {
        return fail("INVALID_TICKER", "Ticker symbol is required.", "ticker");
      }
      const ticker = normalizeTicker(action.ticker);
      if (action.quote === null) {
        delete next.marketData.quotes[ticker];
        return { ok: true, value: next };
      }
      const quoteRes = validateNonNegative(action.quote, "INVALID_QUOTE", "Quote", "quote");
      if (!quoteRes.ok) return quoteRes;
      next.marketData.quotes[ticker] = quoteRes.value;
      return { ok: true, value: next };
    }

    case "setFxRate": {
      const fromCurrency = normalizeCurrency(action.fromCurrency ?? "");
      const toCurrency = normalizeCurrency(action.toCurrency ?? next.baseCurrency);
      if (!fromCurrency || !toCurrency) {
        return fail(
          "INVALID_CURRENCY",
          "FX currencies must be 3-letter ISO codes.",
          "fromCurrency",
        );
      }
      const key = fxPairKey(fromCurrency, toCurrency);
      if (action.rate === null) {
        delete next.marketData.fxRates[key];
        return { ok: true, value: next };
      }
      const rateRes = validatePositive(action.rate, "INVALID_FX_RATE", "FX rate", "rate");
      if (!rateRes.ok) return rateRes;
      next.marketData.fxRates[key] = rateRes.value;
      return { ok: true, value: next };
    }
  }
}
