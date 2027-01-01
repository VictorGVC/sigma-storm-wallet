import {
  applyB3ImportPlan,
  B3_IMPORT_MAX_FILE_BYTES,
  buildB3ImportPreview,
  type B3ImportApplyCommand,
  type B3ImportPreview,
  type B3ImportSummary,
} from "@/domain/b3-import";
import {
  applyRefreshResults,
  getRefreshQuotaView,
  planMarketDataRefresh,
  type MarketDataRefreshSummary,
  type RefreshQuotaView,
} from "@/domain/market-data";
import {
  applyPortfolioAction,
  createEmptyPortfolio,
  type DomainError,
  type Portfolio,
  type PortfolioAction,
} from "@/domain/portfolio";
import { buildStarterTemplatePortfolio } from "@/domain/starter-template";
import { evaluatePortfolio, type PortfolioEvaluation } from "@/domain/valuation";
import type { B3WorkbookReader, MarketDataProvider, PortfolioRepository } from "./ports";

export interface PortfolioView {
  portfolio: Portfolio;
  evaluation: PortfolioEvaluation;
  refreshQuota: RefreshQuotaView;
}

export interface PortfolioRefreshView extends PortfolioView {
  refreshSummary: MarketDataRefreshSummary;
}

export interface PortfolioB3ImportApplyView extends PortfolioView {
  importSummary: B3ImportSummary;
}

export type ServiceResult<T> = { ok: true; value: T } | { ok: false; error: DomainError };

export type RefreshServiceResult =
  | { ok: true; value: PortfolioRefreshView }
  | {
      ok: false;
      status: 429;
      code: "REFRESH_LIMIT_REACHED";
      error: string;
      refreshQuota: RefreshQuotaView;
    };

export interface PortfolioRequestOptions {
  isOwner?: boolean;
  now?: Date;
}

export class PortfolioService {
  constructor(
    private readonly repository: PortfolioRepository,
    private readonly marketDataProvider: MarketDataProvider,
    private readonly workbookReader?: B3WorkbookReader,
  ) {}

  private buildView(portfolio: Portfolio, options: PortfolioRequestOptions): PortfolioView {
    const now = options.now ?? new Date();
    const isOwner = Boolean(options.isOwner);
    const evaluation = evaluatePortfolio(portfolio, portfolio.marketData, now);
    const refreshQuota = getRefreshQuotaView(portfolio.marketData, isOwner, now);
    return { portfolio, evaluation, refreshQuota };
  }

  async getPortfolioView(
    uid: string,
    options: PortfolioRequestOptions = {},
  ): Promise<PortfolioView> {
    const existing = await this.repository.getByUserId(uid);
    const portfolio = existing ?? createEmptyPortfolio("BRL");
    return this.buildView(portfolio, options);
  }

  async applyAction(
    uid: string,
    action: PortfolioAction,
    options: PortfolioRequestOptions = {},
  ): Promise<ServiceResult<PortfolioView>> {
    const existing = await this.repository.getByUserId(uid);
    const current = existing ?? createEmptyPortfolio("BRL");
    const result = applyPortfolioAction(current, action, undefined, buildStarterTemplatePortfolio);
    if (!result.ok) {
      return result;
    }
    await this.repository.saveForUserId(uid, result.value);
    return {
      ok: true,
      value: this.buildView(result.value, options),
    };
  }

  async previewB3Import(
    uid: string,
    file: { name: string; buffer: Buffer },
  ): Promise<ServiceResult<B3ImportPreview>> {
    const fileName = file.name.trim().toLowerCase();
    if (!fileName.endsWith(".xlsx")) {
      return {
        ok: false,
        error: {
          code: "INVALID_FILE_TYPE",
          message: "Only .xlsx B3 Position files are supported.",
          field: "file",
        },
      };
    }

    if (!file.buffer || file.buffer.byteLength === 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_WORKBOOK",
          message: "Uploaded .xlsx file is empty.",
          field: "file",
        },
      };
    }

    if (file.buffer.byteLength > B3_IMPORT_MAX_FILE_BYTES) {
      return {
        ok: false,
        error: {
          code: "FILE_TOO_LARGE",
          message: "Uploaded .xlsx file exceeds the 5 MB limit.",
          field: "file",
        },
      };
    }

    if (!this.workbookReader) {
      return {
        ok: false,
        error: {
          code: "WORKBOOK_READER_UNAVAILABLE",
          message: "B3 workbook reader is not configured.",
        },
      };
    }

    const decoded = await this.workbookReader.readWorkbook(file.buffer);
    if (!decoded.ok) {
      return decoded;
    }

    const existing = await this.repository.getByUserId(uid);
    const portfolio = existing ?? createEmptyPortfolio("BRL");
    return buildB3ImportPreview(portfolio, decoded.value);
  }

  async applyB3Import(
    uid: string,
    command: B3ImportApplyCommand,
    options: PortfolioRequestOptions = {},
  ): Promise<ServiceResult<PortfolioB3ImportApplyView>> {
    const existing = await this.repository.getByUserId(uid);
    const current = existing ?? createEmptyPortfolio("BRL");
    const result = applyB3ImportPlan(current, command);
    if (!result.ok) {
      return result;
    }
    await this.repository.saveForUserId(uid, result.value.portfolio);
    return {
      ok: true,
      value: {
        ...this.buildView(result.value.portfolio, options),
        importSummary: result.value.importSummary,
      },
    };
  }

  async refreshMarketData(
    uid: string,
    options: { isOwner: boolean; now: Date },
  ): Promise<RefreshServiceResult> {
    const existing = await this.repository.getByUserId(uid);
    const portfolio = existing ?? createEmptyPortfolio("BRL");
    const capabilities = this.marketDataProvider.getCapabilities(uid);
    const plan = planMarketDataRefresh(portfolio, capabilities);
    const quota = getRefreshQuotaView(portfolio.marketData, options.isOwner, options.now);

    if (!plan.hasEligibleCalls) {
      return {
        ok: true,
        value: {
          portfolio,
          evaluation: evaluatePortfolio(portfolio, portfolio.marketData, options.now),
          refreshQuota: quota,
          refreshSummary: {
            updatedTickers: [],
            updatedFxPairs: [],
            failed: [],
            skipped: plan.skipped,
            consumedQuota: false,
          },
        },
      };
    }

    if (!options.isOwner && (quota.remaining ?? 0) <= 0) {
      return {
        ok: false,
        status: 429,
        code: "REFRESH_LIMIT_REACHED",
        error: "Daily refresh limit reached (2 refreshes per UTC day). Try again tomorrow UTC.",
        refreshQuota: quota,
      };
    }

    const batchResult = await this.marketDataProvider.fetchBatch({
      uid,
      tickers: plan.tickers,
      fxPairs: plan.fxPairs,
      now: options.now,
    });

    const consumedQuota = !options.isOwner;
    const { portfolio: nextPortfolio, summary } = applyRefreshResults(
      portfolio,
      plan,
      batchResult,
      {
        isOwner: options.isOwner,
        now: options.now,
        consumedQuota,
      },
    );

    await this.repository.saveForUserId(uid, nextPortfolio);
    return {
      ok: true,
      value: {
        portfolio: nextPortfolio,
        evaluation: evaluatePortfolio(nextPortfolio, nextPortfolio.marketData, options.now),
        refreshQuota: getRefreshQuotaView(nextPortfolio.marketData, options.isOwner, options.now),
        refreshSummary: summary,
      },
    };
  }
}
