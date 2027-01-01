import {
  normalizeCurrency,
  normalizeName,
  normalizeTicker,
  type AssetClass,
  type DomainResult,
  type Portfolio,
  type Region,
  type StrategyBucket,
  type TickerAsset,
} from "./portfolio";

export const B3_IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface B3RawSheet {
  sheetName: string;
  rows: unknown[][];
}

export interface B3ParsedHolding {
  ticker: string;
  suggestedName: string;
  quantity: number;
  sourceSheets: string[];
}

export interface B3MatchedPreviewItem {
  assetId: string;
  regionId: string;
  regionName: string;
  assetClassId: string;
  assetClassName: string;
  bucketId: string;
  bucketName: string;
  ticker: string;
  name: string;
  currentQuantity: number;
  importedQuantity: number;
  metaPercent: number;
  sourceSheets: string[];
}

export interface B3NewTickerPreviewItem {
  ticker: string;
  suggestedName: string;
  importedQuantity: number;
  sourceSheets: string[];
}

export interface B3AbsentBrlAssetPreviewItem {
  assetId: string;
  regionId: string;
  regionName: string;
  assetClassId: string;
  assetClassName: string;
  bucketId: string;
  bucketName: string;
  ticker: string;
  name: string;
  currentQuantity: number;
  metaPercent: number;
}

export interface B3ConflictPreviewItem {
  ticker: string;
  importedQuantity: number;
  existingRegionName: string;
  existingCurrency: string;
  reason: string;
}

export interface B3BrlBucketOption {
  regionId: string;
  regionName: string;
  assetClassId: string;
  assetClassName: string;
  bucketId: string;
  bucketName: string;
  label: string;
}

export interface B3ImportPreview {
  matched: B3MatchedPreviewItem[];
  newTickers: B3NewTickerPreviewItem[];
  absentBrlAssets: B3AbsentBrlAssetPreviewItem[];
  conflicts: B3ConflictPreviewItem[];
  brlBuckets: B3BrlBucketOption[];
  parsedSheets: string[];
  ignoredSheets: string[];
}

export interface B3MatchedUpdateInput {
  assetId: string;
  ticker: string;
  quantity: number;
}

export type B3NewTickerDecisionInput =
  | { ticker: string; action: "skip" }
  | {
      ticker: string;
      action: "add";
      regionId: string;
      assetClassId: string;
      bucketId: string;
      name: string;
      quantity: number;
      metaPercent: number;
    };

export interface B3AbsentAssetDecisionInput {
  assetId: string;
  action: "keep" | "zero" | "delete";
}

export interface B3ImportApplyCommand {
  matchedUpdates: B3MatchedUpdateInput[];
  newTickerDecisions: B3NewTickerDecisionInput[];
  absentAssetDecisions: B3AbsentAssetDecisionInput[];
}

export interface B3ImportSummary {
  updatedCount: number;
  addedCount: number;
  skippedNewCount: number;
  keptAbsentCount: number;
  zeroedAbsentCount: number;
  deletedAbsentCount: number;
}

const RECOGNIZED_LISTED_SHEETS = new Set([
  "acoes",
  "acao",
  "fundo de investimento",
  "fundos de investimento",
  "fii",
  "fiis",
  "etf",
  "etfs",
  "bdr",
  "bdrs",
]);

const RECOGNIZED_LENDING_SHEETS = new Set([
  "emprestimos",
  "emprestimo",
  "emprestimo de ativos",
  "emprestimos de ativos",
  "acoes alugadas",
]);

function fail(code: string, message: string, field?: string): DomainResult<never> {
  return { ok: false, error: { code, message, field } };
}

function defaultIdFactory(): string {
  return globalThis.crypto.randomUUID();
}

export function normalizeHeaderOrSheet(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function normalizeB3Ticker(raw: string): string {
  return raw.trim().toUpperCase().replace(/\.SA$/i, "");
}

function isCellEmpty(cell: unknown): boolean {
  if (cell === null || cell === undefined) return true;
  if (typeof cell === "string") return cell.trim() === "";
  return false;
}

export function parseB3Quantity(cell: unknown): number | null {
  if (typeof cell === "number") {
    return Number.isFinite(cell) && cell >= 0 ? cell : null;
  }
  if (typeof cell !== "string") {
    return null;
  }
  const trimmed = cell.trim();
  if (trimmed === "") return null;

  let normalized: string;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(trimmed)) {
    normalized = trimmed.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d+(,\d+)?$/.test(trimmed)) {
    normalized = trimmed.replace(",", ".");
  } else if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    normalized = trimmed;
  } else {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function extractTickerFromProduct(rawProduct: unknown): string {
  if (typeof rawProduct !== "string") return "";
  const trimmed = rawProduct.trim();
  if (!trimmed || trimmed === "-") return "";
  if (normalizeHeaderOrSheet(trimmed).startsWith("total")) return "";

  const prefixMatch = trimmed.match(/^([A-Za-z0-9.]+)\s*-\s*/);
  if (prefixMatch) {
    return normalizeB3Ticker(prefixMatch[1]);
  }
  if (/^[A-Za-z]{4}\d{1,2}(\.SA)?$/i.test(trimmed)) {
    return normalizeB3Ticker(trimmed);
  }
  return "";
}

function extractSuggestedName(rawProduct: unknown, ticker: string): string {
  if (typeof rawProduct !== "string") return ticker;
  const trimmed = rawProduct.trim();
  if (!trimmed) return ticker;

  const escapedTicker = ticker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefixPattern = new RegExp(`^${escapedTicker}\\s*-\\s*(.+)$`, "i");
  const match = trimmed.match(prefixPattern);
  if (match && match[1].trim().length > 0) {
    return match[1].trim();
  }
  return trimmed;
}

function findHeaderRow(
  rows: unknown[][],
  isLendingSheet: boolean,
): {
  headerIndex: number;
  tickerCol: number;
  qtyCol: number;
  productCol: number;
  naturezaCol: number;
} | null {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    let tickerCol = -1;
    let qtyCol = -1;
    let productCol = -1;
    let naturezaCol = -1;

    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (typeof cell !== "string") continue;
      const key = normalizeHeaderOrSheet(cell);
      if (key === "codigo de negociacao") {
        tickerCol = c;
      } else if (key === "quantidade") {
        qtyCol = c;
      } else if (key === "produto") {
        productCol = c;
      } else if (key === "natureza") {
        naturezaCol = c;
      }
    }

    if (isLendingSheet) {
      if (qtyCol !== -1 && (tickerCol !== -1 || productCol !== -1)) {
        return { headerIndex: i, tickerCol, qtyCol, productCol, naturezaCol };
      }
    } else if (tickerCol !== -1 && qtyCol !== -1) {
      return { headerIndex: i, tickerCol, qtyCol, productCol, naturezaCol };
    }
  }
  return null;
}

export function parseB3Workbook(sheets: B3RawSheet[]): DomainResult<{
  holdings: B3ParsedHolding[];
  parsedSheets: string[];
  ignoredSheets: string[];
}> {
  const parsedSheets: string[] = [];
  const ignoredSheets: string[] = [];
  const byTicker = new Map<string, B3ParsedHolding>();

  for (const sheet of sheets) {
    const normalizedSheet = normalizeHeaderOrSheet(sheet.sheetName);
    const isListedSheet = RECOGNIZED_LISTED_SHEETS.has(normalizedSheet);
    const isLendingSheet = RECOGNIZED_LENDING_SHEETS.has(normalizedSheet);
    if (!isListedSheet && !isLendingSheet) {
      ignoredSheets.push(sheet.sheetName);
      continue;
    }

    const header = findHeaderRow(sheet.rows, isLendingSheet);
    if (!header) {
      ignoredSheets.push(sheet.sheetName);
      continue;
    }

    parsedSheets.push(sheet.sheetName);

    for (let r = header.headerIndex + 1; r < sheet.rows.length; r++) {
      const row = sheet.rows[r];
      if (!Array.isArray(row) || row.every(isCellEmpty)) {
        continue;
      }

      if (isLendingSheet && header.naturezaCol !== -1) {
        const rawNatureza = row[header.naturezaCol];
        if (typeof rawNatureza === "string" && rawNatureza.trim() !== "") {
          if (normalizeHeaderOrSheet(rawNatureza) !== "doador") {
            continue;
          }
        }
      }

      const rawProductCell = header.productCol !== -1 ? row[header.productCol] : undefined;
      let ticker = "";

      if (header.tickerCol !== -1) {
        const rawTickerCell = row[header.tickerCol];
        const rawTickerStr = typeof rawTickerCell === "string" ? rawTickerCell.trim() : "";
        const normTickerRaw = rawTickerStr ? normalizeHeaderOrSheet(rawTickerStr) : "";

        if (rawTickerStr === "" || rawTickerStr === "-" || normTickerRaw.startsWith("total")) {
          continue;
        }
        ticker = normalizeB3Ticker(rawTickerStr);
      } else {
        ticker = extractTickerFromProduct(rawProductCell);
      }

      if (!ticker) {
        continue;
      }

      const qty = parseB3Quantity(row[header.qtyCol]);
      if (qty === null) {
        return fail(
          "INVALID_QUANTITY",
          `Invalid quantity for ticker "${ticker}" on sheet "${sheet.sheetName}" (row ${r + 1}). Expected a number >= 0.`,
          "file",
        );
      }

      const suggestedName = extractSuggestedName(rawProductCell, ticker);
      const existing = byTicker.get(ticker);
      if (existing) {
        existing.quantity = Math.round((existing.quantity + qty) * 1e8) / 1e8;
        if (existing.suggestedName === ticker && suggestedName !== ticker) {
          existing.suggestedName = suggestedName;
        }
        if (!existing.sourceSheets.includes(sheet.sheetName)) {
          existing.sourceSheets.push(sheet.sheetName);
        }
      } else {
        byTicker.set(ticker, {
          ticker,
          suggestedName,
          quantity: qty,
          sourceSheets: [sheet.sheetName],
        });
      }
    }
  }

  if (parsedSheets.length === 0) {
    return fail(
      "NO_SUPPORTED_SHEETS",
      'No recognized listed B3 sheets found. Expected sheets such as "Ações", "Fundo de Investimento", "ETF", "BDR", or "Empréstimos" with "Código de Negociação" (or "Produto" for Empréstimos) and "Quantidade" columns.',
      "file",
    );
  }

  return {
    ok: true,
    value: {
      holdings: Array.from(byTicker.values()),
      parsedSheets,
      ignoredSheets,
    },
  };
}

interface IndexedTickerAsset {
  region: Region;
  assetClass: AssetClass;
  bucket: StrategyBucket;
  asset: TickerAsset;
  isBrl: boolean;
}

function indexPortfolioTickers(portfolio: Portfolio): {
  byNormalizedB3Ticker: Map<string, IndexedTickerAsset>;
  byAssetId: Map<string, IndexedTickerAsset>;
  brlBuckets: B3BrlBucketOption[];
} {
  const byNormalizedB3Ticker = new Map<string, IndexedTickerAsset>();
  const byAssetId = new Map<string, IndexedTickerAsset>();
  const brlBuckets: B3BrlBucketOption[] = [];

  for (const region of portfolio.regions) {
    const isBrl = normalizeCurrency(region.currency) === "BRL";
    for (const assetClass of region.assetClasses) {
      for (const bucket of assetClass.strategyBuckets) {
        if (isBrl) {
          brlBuckets.push({
            regionId: region.id,
            regionName: region.name,
            assetClassId: assetClass.id,
            assetClassName: assetClass.name,
            bucketId: bucket.id,
            bucketName: bucket.name,
            label: `${region.name} > ${assetClass.name} > ${bucket.name}`,
          });
        }
        for (const asset of bucket.assets) {
          if (asset.kind === "ticker") {
            const entry: IndexedTickerAsset = { region, assetClass, bucket, asset, isBrl };
            byNormalizedB3Ticker.set(normalizeB3Ticker(asset.ticker), entry);
            byAssetId.set(asset.id, entry);
          }
        }
      }
    }
  }

  return { byNormalizedB3Ticker, byAssetId, brlBuckets };
}

export function buildB3ImportPreview(
  portfolio: Portfolio,
  sheets: B3RawSheet[],
): DomainResult<B3ImportPreview> {
  const parsed = parseB3Workbook(sheets);
  if (!parsed.ok) return parsed;

  const { byNormalizedB3Ticker, byAssetId, brlBuckets } = indexPortfolioTickers(portfolio);
  const matched: B3MatchedPreviewItem[] = [];
  const newTickers: B3NewTickerPreviewItem[] = [];
  const conflicts: B3ConflictPreviewItem[] = [];
  const matchedAssetIds = new Set<string>();

  for (const holding of parsed.value.holdings) {
    const existing = byNormalizedB3Ticker.get(holding.ticker);
    if (!existing) {
      newTickers.push({
        ticker: holding.ticker,
        suggestedName: holding.suggestedName,
        importedQuantity: holding.quantity,
        sourceSheets: holding.sourceSheets,
      });
      continue;
    }

    if (existing.isBrl) {
      matchedAssetIds.add(existing.asset.id);
      matched.push({
        assetId: existing.asset.id,
        regionId: existing.region.id,
        regionName: existing.region.name,
        assetClassId: existing.assetClass.id,
        assetClassName: existing.assetClass.name,
        bucketId: existing.bucket.id,
        bucketName: existing.bucket.name,
        ticker: existing.asset.ticker,
        name: existing.asset.name,
        currentQuantity: existing.asset.quantity,
        importedQuantity: holding.quantity,
        metaPercent: existing.asset.metaPercent,
        sourceSheets: holding.sourceSheets,
      });
    } else {
      conflicts.push({
        ticker: holding.ticker,
        importedQuantity: holding.quantity,
        existingRegionName: existing.region.name,
        existingCurrency: existing.region.currency,
        reason: `Ticker already exists in non-BRL Region "${existing.region.name}" (${existing.region.currency}).`,
      });
    }
  }

  const absentBrlAssets: B3AbsentBrlAssetPreviewItem[] = [];
  for (const entry of byAssetId.values()) {
    if (entry.isBrl && entry.asset.quantity > 0 && !matchedAssetIds.has(entry.asset.id)) {
      absentBrlAssets.push({
        assetId: entry.asset.id,
        regionId: entry.region.id,
        regionName: entry.region.name,
        assetClassId: entry.assetClass.id,
        assetClassName: entry.assetClass.name,
        bucketId: entry.bucket.id,
        bucketName: entry.bucket.name,
        ticker: entry.asset.ticker,
        name: entry.asset.name,
        currentQuantity: entry.asset.quantity,
        metaPercent: entry.asset.metaPercent,
      });
    }
  }

  return {
    ok: true,
    value: {
      matched,
      newTickers,
      absentBrlAssets,
      conflicts,
      brlBuckets,
      parsedSheets: parsed.value.parsedSheets,
      ignoredSheets: parsed.value.ignoredSheets,
    },
  };
}

function isValidNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isValidMetaPercent(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
}

function findBucket(
  portfolio: Portfolio,
  regionId: string,
  assetClassId: string,
  bucketId: string,
): { region: Region; assetClass: AssetClass; bucket: StrategyBucket } | null {
  const region = portfolio.regions.find((r) => r.id === regionId);
  if (!region) return null;
  const assetClass = region.assetClasses.find((ac) => ac.id === assetClassId);
  if (!assetClass) return null;
  const bucket = assetClass.strategyBuckets.find((sb) => sb.id === bucketId);
  if (!bucket) return null;
  return { region, assetClass, bucket };
}

function removeQuotesForTicker(portfolio: Portfolio, ticker: string): void {
  const key = normalizeTicker(ticker);
  delete portfolio.marketData.quotes[key];
  if (portfolio.marketData.apiQuotes) {
    delete portfolio.marketData.apiQuotes[key];
  }
}

export function applyB3ImportPlan(
  portfolio: Portfolio,
  command: B3ImportApplyCommand,
  idFactory: () => string = defaultIdFactory,
): DomainResult<{ portfolio: Portfolio; importSummary: B3ImportSummary }> {
  if (
    !command ||
    typeof command !== "object" ||
    !Array.isArray(command.matchedUpdates) ||
    !Array.isArray(command.newTickerDecisions) ||
    !Array.isArray(command.absentAssetDecisions)
  ) {
    return fail(
      "INVALID_IMPORT_COMMAND",
      "Import payload must include matchedUpdates, newTickerDecisions, and absentAssetDecisions arrays.",
    );
  }

  const next: Portfolio = structuredClone(portfolio);
  const { byAssetId } = indexPortfolioTickers(next);

  const existingTickersRaw = new Set<string>();
  const existingTickersB3 = new Set<string>();
  for (const entry of byAssetId.values()) {
    existingTickersRaw.add(normalizeTicker(entry.asset.ticker));
    existingTickersB3.add(normalizeB3Ticker(entry.asset.ticker));
  }

  // 1. Validate matchedUpdates
  const matchedAssetIds = new Set<string>();
  for (const update of command.matchedUpdates) {
    if (!update || typeof update !== "object" || typeof update.assetId !== "string") {
      return fail("INVALID_MATCHED_UPDATE", "Each matched update must include an assetId.");
    }
    if (matchedAssetIds.has(update.assetId)) {
      return fail(
        "DUPLICATE_MATCHED_UPDATE",
        `Duplicate matched update for assetId "${update.assetId}".`,
      );
    }
    const entry = byAssetId.get(update.assetId);
    if (!entry || !entry.isBrl) {
      return fail(
        "INVALID_MATCHED_UPDATE",
        `Matched asset "${update.assetId}" does not exist in a BRL Region.`,
      );
    }
    if (
      typeof update.ticker !== "string" ||
      normalizeB3Ticker(update.ticker) !== normalizeB3Ticker(entry.asset.ticker)
    ) {
      return fail(
        "INVALID_MATCHED_UPDATE",
        `Matched ticker "${String(update.ticker)}" does not match asset "${entry.asset.ticker}".`,
      );
    }
    if (!isValidNonNegativeNumber(update.quantity)) {
      return fail(
        "INVALID_QUANTITY",
        `Quantity for "${entry.asset.ticker}" must be a number >= 0.`,
        "quantity",
      );
    }
    matchedAssetIds.add(update.assetId);
  }

  // 2. Validate absentAssetDecisions (every BRL ticker asset with Qty > 0 not in matchedUpdates must be explicitly decided)
  const expectedAbsentIds = new Set<string>();
  for (const entry of byAssetId.values()) {
    if (entry.isBrl && entry.asset.quantity > 0 && !matchedAssetIds.has(entry.asset.id)) {
      expectedAbsentIds.add(entry.asset.id);
    }
  }

  const decidedAbsentIds = new Set<string>();
  const deletedAssetIds = new Set<string>();
  for (const decision of command.absentAssetDecisions) {
    if (!decision || typeof decision !== "object" || typeof decision.assetId !== "string") {
      return fail("INVALID_ABSENT_DECISION", "Each absent asset decision must include an assetId.");
    }
    if (decidedAbsentIds.has(decision.assetId)) {
      return fail(
        "DUPLICATE_ABSENT_DECISION",
        `Duplicate decision for absent asset "${decision.assetId}".`,
      );
    }
    if (!expectedAbsentIds.has(decision.assetId)) {
      return fail(
        "INVALID_ABSENT_DECISION",
        `Asset "${decision.assetId}" is not an absent BRL ticker asset pending confirmation.`,
      );
    }
    if (decision.action !== "keep" && decision.action !== "zero" && decision.action !== "delete") {
      return fail(
        "INVALID_ABSENT_DECISION",
        `Action for absent asset "${decision.assetId}" must be keep, zero, or delete.`,
      );
    }
    decidedAbsentIds.add(decision.assetId);
    if (decision.action === "delete") {
      deletedAssetIds.add(decision.assetId);
    }
  }

  for (const assetId of expectedAbsentIds) {
    if (!decidedAbsentIds.has(assetId)) {
      const entry = byAssetId.get(assetId);
      return fail(
        "MISSING_ABSENT_DECISION",
        `Please confirm Keep, Set Qty to 0, or Delete for absent BRL asset "${entry?.asset.ticker ?? assetId}".`,
      );
    }
  }

  // 3. Validate newTickerDecisions
  const seenNewTickers = new Set<string>();
  const reservedNamesByBucket = new Map<string, Set<string>>();

  const getBucketReservedNames = (bucket: StrategyBucket): Set<string> => {
    let set = reservedNamesByBucket.get(bucket.id);
    if (!set) {
      set = new Set<string>();
      for (const asset of bucket.assets) {
        if (!deletedAssetIds.has(asset.id)) {
          set.add(normalizeName(asset.name));
        }
      }
      reservedNamesByBucket.set(bucket.id, set);
    }
    return set;
  };

  for (const decision of command.newTickerDecisions) {
    if (!decision || typeof decision !== "object" || typeof decision.ticker !== "string") {
      return fail("INVALID_NEW_TICKER_DECISION", "Each new ticker decision must include a ticker.");
    }
    const ticker = normalizeB3Ticker(decision.ticker);
    if (!ticker) {
      return fail("INVALID_TICKER", "Ticker symbol is required.", "ticker");
    }
    if (seenNewTickers.has(ticker)) {
      return fail("DUPLICATE_TICKER", `Duplicate decision for new ticker "${ticker}".`, "ticker");
    }
    seenNewTickers.add(ticker);

    if (decision.action === "skip") {
      continue;
    }

    if (decision.action !== "add") {
      return fail(
        "INVALID_NEW_TICKER_DECISION",
        `Action for new ticker "${ticker}" must be add or skip.`,
      );
    }

    if (existingTickersRaw.has(normalizeTicker(decision.ticker)) || existingTickersB3.has(ticker)) {
      return fail(
        "DUPLICATE_TICKER",
        `Ticker "${ticker}" already exists in the portfolio.`,
        "ticker",
      );
    }

    if (
      typeof decision.regionId !== "string" ||
      typeof decision.assetClassId !== "string" ||
      typeof decision.bucketId !== "string" ||
      !decision.regionId ||
      !decision.assetClassId ||
      !decision.bucketId
    ) {
      return fail(
        "INVALID_TARGET_BUCKET",
        `Please select a BRL Strategy Bucket for new ticker "${ticker}".`,
        "bucketId",
      );
    }

    const located = findBucket(next, decision.regionId, decision.assetClassId, decision.bucketId);
    if (!located || normalizeCurrency(located.region.currency) !== "BRL") {
      return fail(
        "INVALID_TARGET_BUCKET",
        `Target Strategy Bucket for "${ticker}" must exist inside a BRL Region.`,
        "bucketId",
      );
    }

    if (typeof decision.name !== "string" || decision.name.trim().length === 0) {
      return fail("INVALID_NAME", `Asset name is required for "${ticker}".`, "name");
    }
    const trimmedName = decision.name.trim();

    if (!isValidNonNegativeNumber(decision.quantity)) {
      return fail(
        "INVALID_QUANTITY",
        `Quantity for "${ticker}" must be a number >= 0.`,
        "quantity",
      );
    }

    if (!isValidMetaPercent(decision.metaPercent)) {
      return fail(
        "INVALID_META_PERCENT",
        `Meta % for "${ticker}" must be a number between 0 and 100.`,
        "metaPercent",
      );
    }

    const bucketNames = getBucketReservedNames(located.bucket);
    const normalizedDisplayName = normalizeName(trimmedName);
    if (bucketNames.has(normalizedDisplayName)) {
      return fail(
        "DUPLICATE_SIBLING_NAME",
        `Asset "${trimmedName}" already exists under "${located.bucket.name}".`,
        "name",
      );
    }
    bucketNames.add(normalizedDisplayName);
  }

  // 4. Apply mutations atomically to cloned portfolio
  const summary: B3ImportSummary = {
    updatedCount: 0,
    addedCount: 0,
    skippedNewCount: 0,
    keptAbsentCount: 0,
    zeroedAbsentCount: 0,
    deletedAbsentCount: 0,
  };

  for (const update of command.matchedUpdates) {
    const entry = byAssetId.get(update.assetId)!;
    entry.asset.quantity = update.quantity;
    summary.updatedCount += 1;
  }

  for (const decision of command.absentAssetDecisions) {
    const entry = byAssetId.get(decision.assetId)!;
    if (decision.action === "keep") {
      summary.keptAbsentCount += 1;
      continue;
    }
    if (decision.action === "zero") {
      entry.asset.quantity = 0;
      summary.zeroedAbsentCount += 1;
      continue;
    }
    const idx = entry.bucket.assets.findIndex((a) => a.id === decision.assetId);
    if (idx !== -1) {
      entry.bucket.assets.splice(idx, 1);
      removeQuotesForTicker(next, entry.asset.ticker);
      summary.deletedAbsentCount += 1;
    }
  }

  for (const decision of command.newTickerDecisions) {
    if (decision.action === "skip") {
      summary.skippedNewCount += 1;
      continue;
    }
    const ticker = normalizeB3Ticker(decision.ticker);
    const located = findBucket(next, decision.regionId, decision.assetClassId, decision.bucketId)!;
    located.bucket.assets.push({
      id: idFactory(),
      kind: "ticker",
      ticker,
      name: decision.name.trim(),
      quantity: decision.quantity,
      metaPercent: decision.metaPercent,
    });
    summary.addedCount += 1;
  }

  return {
    ok: true,
    value: {
      portfolio: next,
      importSummary: summary,
    },
  };
}
