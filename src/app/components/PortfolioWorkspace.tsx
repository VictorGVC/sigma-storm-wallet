"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCurrentIdToken,
  signOutGoogleClient,
  subscribeToFirebaseAuth,
} from "@/adapters/auth/firebase-client";
import type { PortfolioAction } from "@/domain/portfolio";
import type { PortfolioView } from "@/application/portfolio-service";
import { formatMoney, formatPercent, formatWeightWarning, parseNumberStrict } from "./format";
import { HierarchyTree } from "./HierarchyTree";
import { SignInView } from "./SignInView";

interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

interface PortfolioWorkspaceProps {
  testAuthEnabled: boolean;
}

export function PortfolioWorkspace({ testAuthEnabled }: PortfolioWorkspaceProps) {
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const idTokenRef = useRef<string | null>(null);
  const loadedUidRef = useRef<string | null>(null);
  const [view, setView] = useState<PortfolioView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [regionName, setRegionName] = useState("");
  const [regionCurrency, setRegionCurrency] = useState("BRL");
  const [regionMeta, setRegionMeta] = useState("0");
  const [fxDrafts, setFxDrafts] = useState<Record<string, string>>({});

  const buildAuthHeaders = useCallback(
    async (tokenOverride?: string | null): Promise<Record<string, string>> => {
      if (testAuthEnabled) return {};
      const token =
        tokenOverride !== undefined
          ? tokenOverride
          : ((await getCurrentIdToken()) ?? idTokenRef.current);
      if (token) {
        idTokenRef.current = token;
        return { authorization: `Bearer ${token}` };
      }
      return {};
    },
    [testAuthEnabled],
  );

  const loadPortfolio = useCallback(
    async (uid: string, tokenOverride?: string | null) => {
      try {
        const headers = await buildAuthHeaders(tokenOverride);
        const res = await fetch(`/api/users/${encodeURIComponent(uid)}/portfolio`, { headers });
        if (!res.ok) {
          loadedUidRef.current = null;
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          setError(body.error ?? "Failed to load portfolio.");
          return;
        }
        const data = (await res.json()) as PortfolioView;
        setView(data);
        const nextFx: Record<string, string> = {};
        for (const pair of data.evaluation.requiredFxPairs) {
          nextFx[pair.pair] = pair.rate !== null ? String(pair.rate) : "";
        }
        setFxDrafts(nextFx);
      } catch {
        loadedUidRef.current = null;
        setError("Network error while loading portfolio.");
      }
    },
    [buildAuthHeaders],
  );

  useEffect(() => {
    let active = true;
    if (testAuthEnabled) {
      async function bootstrap() {
        try {
          const res = await fetch("/api/auth/me");
          if (!res.ok) {
            if (active) setUser(null);
            return;
          }
          const data = (await res.json()) as { user: SessionUser };
          if (active) {
            setUser(data.user);
            loadedUidRef.current = data.user.uid;
            await loadPortfolio(data.user.uid, null);
          }
        } finally {
          if (active) setInitializing(false);
        }
      }
      void bootstrap();
      return () => {
        active = false;
      };
    }

    const unsubscribe = subscribeToFirebaseAuth(
      (firebaseUser) => {
        if (!active) return;
        if (!firebaseUser) {
          idTokenRef.current = null;
          loadedUidRef.current = null;
          setUser(null);
          setView(null);
          setInitializing(false);
          return;
        }
        idTokenRef.current = firebaseUser.idToken;
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName ?? firebaseUser.email ?? firebaseUser.uid,
        });
        setInitializing(false);
        if (loadedUidRef.current !== firebaseUser.uid) {
          loadedUidRef.current = firebaseUser.uid;
          void loadPortfolio(firebaseUser.uid, firebaseUser.idToken);
        }
      },
      (authError) => {
        if (!active) return;
        setError(authError.message);
        setInitializing(false);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadPortfolio, testAuthEnabled]);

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
    [buildAuthHeaders, user],
  );

  async function handleSignedIn(signedInUser: SessionUser, token: string | null) {
    setError(null);
    idTokenRef.current = token;
    setUser(signedInUser);
    if (loadedUidRef.current !== signedInUser.uid) {
      loadedUidRef.current = signedInUser.uid;
      await loadPortfolio(signedInUser.uid, token);
    }
  }

  async function handleSignOut() {
    setError(null);
    if (testAuthEnabled) {
      await fetch("/api/test/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ uid: "" }),
      });
    } else {
      await signOutGoogleClient();
    }
    idTokenRef.current = null;
    loadedUidRef.current = null;
    setUser(null);
    setView(null);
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

  if (!user) {
    return (
      <SignInView
        testAuthEnabled={testAuthEnabled}
        onSignedIn={(signedInUser, token) => void handleSignedIn(signedInUser, token)}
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
            onClick={() => void handleSignOut()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Sign out
          </button>
        </div>
      </header>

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

      {portfolio && evaluation && (
        <>
          <section className="mt-6 grid gap-4 sm:grid-cols-2">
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
                Manual FX Rates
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
        </>
      )}
    </main>
  );
}
