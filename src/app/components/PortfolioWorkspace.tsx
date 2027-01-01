"use client";

import { useCallback, useEffect, useState } from "react";
import { getCurrentIdToken, signOutGoogleClient } from "@/adapters/auth/firebase-client";
import type { SessionAccess } from "@/application/access-control-service";
import type {
  PortfolioB3ImportApplyView,
  PortfolioRefreshView,
  PortfolioView,
} from "@/application/portfolio-service";
import type { AccessRequestRecord } from "@/domain/access-control";
import type { B3ImportSummary } from "@/domain/b3-import";
import type { MarketDataRefreshSummary, RefreshQuotaView } from "@/domain/market-data";
import type { PortfolioAction } from "@/domain/portfolio";
import { AccessManagementPanel } from "./AccessManagementPanel";
import { AccessStatusView } from "./AccessStatusView";
import { B3ImportModal } from "./B3ImportModal";
import {
  formatMoney,
  formatPercent,
  formatTimestampUtc,
  formatWeightWarning,
  parseNumberStrict,
} from "./format";
import { HierarchyTree } from "./HierarchyTree";
import { SignInView } from "./SignInView";

interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified?: boolean;
}

interface PortfolioWorkspaceProps {
  testAuthEnabled: boolean;
}

export function PortfolioWorkspace({ testAuthEnabled }: PortfolioWorkspaceProps) {
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [access, setAccess] = useState<SessionAccess | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [view, setView] = useState<PortfolioView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshSummary, setRefreshSummary] = useState<MarketDataRefreshSummary | null>(null);
  const [showB3ImportModal, setShowB3ImportModal] = useState(false);
  const [b3ImportSummary, setB3ImportSummary] = useState<B3ImportSummary | null>(null);
  const [showAccessPanel, setShowAccessPanel] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const [regionName, setRegionName] = useState("");
  const [regionCurrency, setRegionCurrency] = useState("BRL");
  const [regionMeta, setRegionMeta] = useState("0");
  const [fxDrafts, setFxDrafts] = useState<Record<string, string>>({});

  const buildAuthHeaders = useCallback(
    async (tokenOverride?: string | null): Promise<Record<string, string>> => {
      const token =
        tokenOverride !== undefined ? tokenOverride : (idToken ?? (await getCurrentIdToken()));
      return token ? { authorization: `Bearer ${token}` } : {};
    },
    [idToken],
  );

  const loadPortfolio = useCallback(
    async (uid: string, tokenOverride?: string | null): Promise<number> => {
      const headers = await buildAuthHeaders(tokenOverride);
      const res = await fetch(`/api/users/${encodeURIComponent(uid)}/portfolio`, { headers });
      if (!res.ok) {
        if (res.status !== 403) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          setError(body.error ?? "Failed to load portfolio.");
        }
        return res.status;
      }
      const data = (await res.json()) as PortfolioView;
      setView(data);
      const nextFx: Record<string, string> = {};
      for (const pair of data.evaluation.requiredFxPairs) {
        nextFx[pair.pair] = pair.rate !== null ? String(pair.rate) : "";
      }
      setFxDrafts(nextFx);
      return res.status;
    },
    [buildAuthHeaders],
  );

  const loadPendingCount = useCallback(
    async (tokenOverride?: string | null) => {
      const headers = await buildAuthHeaders(tokenOverride);
      const res = await fetch("/api/admin/access", { headers });
      if (!res.ok) return;
      const body = (await res.json().catch(() => ({}))) as { requests?: AccessRequestRecord[] };
      setPendingCount((body.requests ?? []).filter((r) => r.status === "pending").length);
    },
    [buildAuthHeaders],
  );

  const refreshSession = useCallback(
    async (tokenOverride?: string | null) => {
      const headers = await buildAuthHeaders(tokenOverride);
      const res = await fetch("/api/auth/me", { headers });
      if (!res.ok) {
        setUser(null);
        setAccess(null);
        setView(null);
        setShowAccessPanel(false);
        setPendingCount(0);
        return;
      }
      const data = (await res.json()) as { user: SessionUser; access: SessionAccess };
      setUser(data.user);
      setAccess(data.access);
      if (data.access.canAccessPortfolio) {
        const status = await loadPortfolio(data.user.uid, tokenOverride);
        if (status === 403) {
          setView(null);
          return;
        }
        if (data.access.isOwner) {
          await loadPendingCount(tokenOverride);
        } else {
          setShowAccessPanel(false);
          setPendingCount(0);
        }
      } else {
        setView(null);
        setShowAccessPanel(false);
        setPendingCount(0);
      }
    },
    [buildAuthHeaders, loadPendingCount, loadPortfolio],
  );

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const token = await getCurrentIdToken();
        const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
        const res = await fetch("/api/auth/me", { headers });
        if (!res.ok) {
          if (active) {
            setUser(null);
            setAccess(null);
            setView(null);
          }
          return;
        }
        const data = (await res.json()) as { user: SessionUser; access: SessionAccess };
        if (!active) return;
        setIdToken(token);
        setUser(data.user);
        setAccess(data.access);
        if (data.access.canAccessPortfolio) {
          await loadPortfolio(data.user.uid, token);
          if (data.access.isOwner) {
            await loadPendingCount(token);
          }
        } else {
          setView(null);
        }
      } finally {
        if (active) setInitializing(false);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [loadPendingCount, loadPortfolio]);

  const runAction = useCallback(
    async (action: PortfolioAction): Promise<boolean> => {
      if (!user) return false;
      setError(null);
      setBusy(true);
      try {
        const headers = {
          "content-type": "application/json",
          ...(await buildAuthHeaders()),
        };
        const res = await fetch(`/api/users/${encodeURIComponent(user.uid)}/portfolio/actions`, {
          method: "POST",
          headers,
          body: JSON.stringify(action),
        });
        if (res.status === 403) {
          await refreshSession();
          return false;
        }
        const body = (await res.json().catch(() => ({}))) as PortfolioView & { error?: string };
        if (!res.ok) {
          setError(body.error ?? "Action failed.");
          return false;
        }
        setView(body);
        const nextFx: Record<string, string> = {};
        for (const pair of body.evaluation.requiredFxPairs) {
          nextFx[pair.pair] = pair.rate !== null ? String(pair.rate) : "";
        }
        setFxDrafts(nextFx);
        return true;
      } catch {
        setError("Network error while updating portfolio.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [buildAuthHeaders, refreshSession, user],
  );

  const handleRefreshQuotes = useCallback(async () => {
    if (!user) return;
    setError(null);
    setRefreshSummary(null);
    setBusy(true);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch(
        `/api/users/${encodeURIComponent(user.uid)}/portfolio/refresh-market-data`,
        {
          method: "POST",
          headers,
        },
      );
      if (res.status === 403) {
        await refreshSession();
        return;
      }
      const body = (await res.json().catch(() => ({}))) as Partial<PortfolioRefreshView> & {
        error?: string;
        refreshQuota?: RefreshQuotaView;
      };
      if (res.status === 429) {
        setError(body.error ?? "Daily refresh limit reached.");
        if (body.refreshQuota) {
          setView((prev) => (prev ? { ...prev, refreshQuota: body.refreshQuota! } : prev));
        }
        return;
      }
      if (!res.ok || !body.portfolio || !body.evaluation || !body.refreshQuota) {
        setError(body.error ?? "Failed to refresh market data.");
        return;
      }
      setView({
        portfolio: body.portfolio,
        evaluation: body.evaluation,
        refreshQuota: body.refreshQuota,
      });
      const nextFx: Record<string, string> = {};
      for (const pair of body.evaluation.requiredFxPairs) {
        nextFx[pair.pair] = pair.rate !== null ? String(pair.rate) : "";
      }
      setFxDrafts(nextFx);
      if (body.refreshSummary) {
        setRefreshSummary(body.refreshSummary);
      }
    } catch {
      setError("Network error while refreshing market data.");
    } finally {
      setBusy(false);
    }
  }, [buildAuthHeaders, refreshSession, user]);

  const handleB3ImportApplied = useCallback((result: PortfolioB3ImportApplyView) => {
    setError(null);
    setView({
      portfolio: result.portfolio,
      evaluation: result.evaluation,
      refreshQuota: result.refreshQuota,
    });
    const nextFx: Record<string, string> = {};
    for (const pair of result.evaluation.requiredFxPairs) {
      nextFx[pair.pair] = pair.rate !== null ? String(pair.rate) : "";
    }
    setFxDrafts(nextFx);
    setB3ImportSummary(result.importSummary);
  }, []);

  async function handleSignedIn(_uid: string, token: string | null) {
    setError(null);
    setRefreshSummary(null);
    setShowB3ImportModal(false);
    setB3ImportSummary(null);
    setIdToken(token);
    await refreshSession(token);
  }

  async function handleRefreshStatus() {
    setError(null);
    setBusy(true);
    try {
      await refreshSession();
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestAccessAgain() {
    setError(null);
    setBusy(true);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch("/api/access/request", { method: "POST", headers });
      const body = (await res.json().catch(() => ({}))) as {
        user?: SessionUser;
        access?: SessionAccess;
        error?: string;
      };
      if (!res.ok) {
        setError(body.error ?? "Failed to request access.");
        return;
      }
      if (body.user) setUser(body.user);
      if (body.access) setAccess(body.access);
    } catch {
      setError("Network error while requesting access.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setError(null);
    setRefreshSummary(null);
    setShowB3ImportModal(false);
    setB3ImportSummary(null);
    if (testAuthEnabled) {
      await fetch("/api/test/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ uid: "" }),
      });
    } else {
      await signOutGoogleClient();
    }
    setUser(null);
    setAccess(null);
    setIdToken(null);
    setView(null);
    setShowAccessPanel(false);
    setPendingCount(0);
  }

  async function handleAddRegion(event: React.FormEvent) {
    event.preventDefault();
    const ok = await runAction({
      type: "createRegion",
      name: regionName,
      currency: regionCurrency,
      metaPercent: parseNumberStrict(regionMeta),
    });
    if (ok) {
      setRegionName("");
      setRegionMeta("0");
    }
  }

  if (initializing) {
    return (
      <main className="mx-auto flex min-h-screen max-w-5xl items-center justify-center px-6 text-sm text-slate-500">
        Loading portfolio…
      </main>
    );
  }

  if (!user || !access) {
    return (
      <SignInView
        testAuthEnabled={testAuthEnabled}
        onSignedIn={(uid, token) => void handleSignedIn(uid, token)}
      />
    );
  }

  if (!access.canAccessPortfolio && access.status !== "approved") {
    return (
      <AccessStatusView
        status={access.status}
        email={user.email}
        busy={busy}
        error={error}
        onRefresh={() => void handleRefreshStatus()}
        onRequestAgain={() => void handleRequestAccessAgain()}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const portfolio = view?.portfolio;
  const evaluation = view?.evaluation;
  const portfolioWarning = evaluation ? formatWeightWarning(evaluation.weightBalance) : null;

  return (
    <main
      data-testid="portfolio-workspace"
      className="mx-auto min-h-screen max-w-6xl px-4 py-8 sm:px-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
            Sigma Storm Wallet
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Portfolio Allocation Hierarchy
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {access.isOwner && (
            <button
              type="button"
              data-testid="open-access-management-btn"
              onClick={() => setShowAccessPanel((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
            >
              <span>Access Management</span>
              {pendingCount > 0 && (
                <span
                  data-testid="pending-access-count"
                  className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                >
                  {pendingCount}
                </span>
              )}
            </button>
          )}
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Base currency
            <select
              data-testid="base-currency-select"
              value={portfolio?.baseCurrency ?? "BRL"}
              onChange={(e) =>
                void runAction({ type: "setBaseCurrency", baseCurrency: e.target.value })
              }
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900"
            >
              <option value="BRL">BRL</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </label>
          <span
            data-testid="user-badge"
            className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
          >
            {user.displayName ?? user.uid}
          </span>
          <button
            type="button"
            data-testid="signout-btn"
            onClick={() => void handleSignOut()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Sign out
          </button>
        </div>
      </header>

      {access.isOwner && showAccessPanel && (
        <AccessManagementPanel
          buildAuthHeaders={buildAuthHeaders}
          onPendingCountChange={setPendingCount}
        />
      )}

      {error && (
        <div
          role="alert"
          data-testid="error-alert"
          className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded px-2 py-0.5 text-xs font-medium text-red-800 hover:bg-red-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {portfolio && evaluation && view && (
        <>
          <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Market Data
              </p>
              <span
                data-testid="refresh-quota-badge"
                className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
              >
                {view.refreshQuota.unlimited
                  ? "Unlimited refreshes"
                  : `${view.refreshQuota.remaining} / ${view.refreshQuota.limit} refreshes left today`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="open-b3-import-btn"
                disabled={busy}
                onClick={() => setShowB3ImportModal(true)}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Import B3 positions
              </button>
              <button
                type="button"
                data-testid="refresh-market-data-btn"
                disabled={busy}
                onClick={() => void handleRefreshQuotes()}
                className="rounded-md bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                Refresh quotes
              </button>
            </div>
          </section>

          {b3ImportSummary && (
            <div
              role="status"
              data-testid="b3-import-summary-banner"
              className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950"
            >
              <p className="font-medium">
                B3 import applied: {b3ImportSummary.updatedCount} updated,{" "}
                {b3ImportSummary.addedCount} added, {b3ImportSummary.skippedNewCount} skipped,{" "}
                {b3ImportSummary.keptAbsentCount} kept absent, {b3ImportSummary.zeroedAbsentCount}{" "}
                set to 0, {b3ImportSummary.deletedAbsentCount} deleted.
              </p>
              <button
                type="button"
                onClick={() => setB3ImportSummary(null)}
                className="rounded px-2 py-0.5 font-medium hover:bg-black/5"
              >
                Dismiss
              </button>
            </div>
          )}

          {refreshSummary && (
            <div
              role="status"
              data-testid="refresh-summary-banner"
              className={`mt-4 flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
                refreshSummary.failed.length > 0 || refreshSummary.skipped.length > 0
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : refreshSummary.updatedTickers.length === 0 &&
                      refreshSummary.updatedFxPairs.length === 0
                    ? "border-slate-300 bg-slate-50 text-slate-800"
                    : "border-emerald-300 bg-emerald-50 text-emerald-950"
              }`}
            >
              <div className="space-y-1">
                {refreshSummary.updatedTickers.length === 0 &&
                refreshSummary.updatedFxPairs.length === 0 &&
                refreshSummary.failed.length === 0 &&
                refreshSummary.skipped.length === 0 ? (
                  <p className="font-medium">No eligible tickers or FX pairs to refresh.</p>
                ) : (
                  <>
                    <p className="font-medium">
                      Updated {refreshSummary.updatedTickers.length} quote(s) and{" "}
                      {refreshSummary.updatedFxPairs.length} FX pair(s).
                    </p>
                    {refreshSummary.failed.length > 0 && (
                      <p>
                        Failed:{" "}
                        {refreshSummary.failed.map((f) => `${f.symbol} (${f.reason})`).join("; ")}
                      </p>
                    )}
                    {refreshSummary.skipped.length > 0 && (
                      <p>
                        Skipped:{" "}
                        {refreshSummary.skipped.map((s) => `${s.symbol} (${s.message})`).join("; ")}
                      </p>
                    )}
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setRefreshSummary(null)}
                className="rounded px-2 py-0.5 font-medium hover:bg-black/5"
              >
                Dismiss
              </button>
            </div>
          )}

          <section className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Consolidated Total ({evaluation.baseCurrency})
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <p
                  data-testid="portfolio-total"
                  className="font-mono text-2xl font-semibold text-slate-900"
                >
                  {evaluation.totalBase !== null
                    ? formatMoney(evaluation.totalBase, evaluation.baseCurrency)
                    : "Incomplete"}
                </p>
                {evaluation.incomplete && (
                  <span
                    data-testid="portfolio-incomplete-badge"
                    className="rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-900"
                  >
                    Incomplete
                    {evaluation.missingFxPairs.length > 0 &&
                      ` (missing FX: ${evaluation.missingFxPairs.join(", ")})`}
                    {evaluation.missingTickers.length > 0 &&
                      ` (missing quote: ${evaluation.missingTickers.join(", ")})`}
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Region Target Weights Sum
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <p
                  data-testid="portfolio-weight-balance"
                  className="font-mono text-2xl font-semibold text-slate-900"
                >
                  {formatPercent(evaluation.weightBalance.sumPercent)}
                </p>
                {portfolioWarning && (
                  <span
                    data-testid="portfolio-weight-warning"
                    className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900"
                  >
                    {portfolioWarning}
                  </span>
                )}
              </div>
            </div>
          </section>

          {evaluation.requiredFxPairs.length > 0 && (
            <section
              data-testid="fx-rates-panel"
              className="mt-5 rounded-xl border border-slate-200 bg-white p-4"
            >
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                FX Rates
              </h2>
              <div className="mt-3 flex flex-wrap gap-4">
                {evaluation.requiredFxPairs.map((fx) => (
                  <form
                    key={fx.pair}
                    data-testid={`fx-row-${fx.pair}`}
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAction({
                        type: "setFxRate",
                        fromCurrency: fx.fromCurrency,
                        toCurrency: fx.toCurrency,
                        rate: parseNumberStrict(fxDrafts[fx.pair] ?? ""),
                      });
                    }}
                    className="flex flex-wrap items-center gap-2 text-xs"
                  >
                    <label className="font-semibold text-slate-700">
                      {fx.fromCurrency}
                      {fx.toCurrency} ({fx.fromCurrency} → {fx.toCurrency})
                      <input
                        data-testid={`fx-input-${fx.pair}`}
                        type="number"
                        step="any"
                        value={fxDrafts[fx.pair] ?? ""}
                        onChange={(e) =>
                          setFxDrafts((prev) => ({ ...prev, [fx.pair]: e.target.value }))
                        }
                        placeholder="Missing FX"
                        className="ml-2 w-24 rounded border border-slate-300 px-2 py-1 font-mono text-slate-900"
                      />
                    </label>
                    <button
                      type="submit"
                      data-testid={`fx-save-${fx.pair}`}
                      disabled={busy}
                      className="rounded bg-slate-900 px-2.5 py-1 font-medium text-white hover:bg-slate-800"
                    >
                      Save FX
                    </button>
                    <button
                      type="button"
                      data-testid={`fx-clear-${fx.pair}`}
                      disabled={busy}
                      onClick={() =>
                        void runAction({
                          type: "setFxRate",
                          fromCurrency: fx.fromCurrency,
                          toCurrency: fx.toCurrency,
                          rate: null,
                        })
                      }
                      className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50"
                    >
                      Clear FX
                    </button>
                    {fx.source && (
                      <span
                        data-testid={`fx-source-${fx.pair}`}
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          fx.source === "manual"
                            ? "bg-indigo-50 text-indigo-800"
                            : "bg-emerald-50 text-emerald-800"
                        }`}
                      >
                        {fx.source === "manual" ? "Manual" : `API · ${fx.provider}`}
                      </span>
                    )}
                    {fx.fetchedAt && (
                      <span
                        data-testid={`fx-fetched-at-${fx.pair}`}
                        className="text-[11px] text-slate-500"
                      >
                        {formatTimestampUtc(fx.fetchedAt)}
                      </span>
                    )}
                    {fx.stale && (
                      <span
                        data-testid={`fx-stale-${fx.pair}`}
                        className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
                      >
                        Stale (&gt;24h)
                      </span>
                    )}
                  </form>
                ))}
              </div>
            </section>
          )}

          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Add Region
            </h2>
            <form
              data-testid="add-region-form"
              noValidate
              onSubmit={handleAddRegion}
              className="mt-3 flex flex-wrap items-end gap-3 text-xs"
            >
              <label className="flex flex-col gap-1 text-slate-600">
                Region name
                <input
                  data-testid="add-region-name"
                  type="text"
                  placeholder="Region name"
                  value={regionName}
                  onChange={(e) => setRegionName(e.target.value)}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1 text-slate-600">
                Currency
                <input
                  data-testid="add-region-currency"
                  type="text"
                  placeholder="BRL"
                  value={regionCurrency}
                  onChange={(e) => setRegionCurrency(e.target.value)}
                  className="w-24 rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 uppercase"
                />
              </label>
              <label className="flex flex-col gap-1 text-slate-600">
                Meta %
                <input
                  data-testid="add-region-meta"
                  type="number"
                  step="any"
                  value={regionMeta}
                  onChange={(e) => setRegionMeta(e.target.value)}
                  className="w-24 rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
                />
              </label>
              <button
                type="submit"
                data-testid="add-region-submit"
                disabled={busy}
                className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                Add Region
              </button>
            </form>
          </section>

          <div className="mt-6">
            {portfolio.regions.length === 0 ? (
              <div
                data-testid="empty-portfolio"
                className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center"
              >
                <h2 className="text-lg font-semibold text-slate-900">Your portfolio is empty</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                  Add a Region above to build your 4-level allocation hierarchy from scratch, or
                  load the editable BR/EUA starter template with zero positions.
                </p>
                <button
                  type="button"
                  data-testid="load-starter-template-btn"
                  disabled={busy}
                  onClick={() => void runAction({ type: "applyStarterTemplate" })}
                  className="mt-5 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  Load starter template
                </button>
              </div>
            ) : (
              <HierarchyTree
                portfolio={portfolio}
                evaluation={evaluation}
                busy={busy}
                onAction={runAction}
              />
            )}
          </div>
          {showB3ImportModal && (
            <B3ImportModal
              uid={user.uid}
              buildAuthHeaders={buildAuthHeaders}
              onClose={() => setShowB3ImportModal(false)}
              onSessionForbidden={refreshSession}
              onApplied={handleB3ImportApplied}
            />
          )}
        </>
      )}
    </main>
  );
}
