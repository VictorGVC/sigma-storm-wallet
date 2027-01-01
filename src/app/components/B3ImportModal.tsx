"use client";

import { useState } from "react";
import type { PortfolioB3ImportApplyView } from "@/application/portfolio-service";
import type {
  B3AbsentAssetDecisionInput,
  B3ImportApplyCommand,
  B3ImportPreview,
  B3NewTickerDecisionInput,
} from "@/domain/b3-import";
import { parseNumberStrict } from "./format";

interface B3ImportModalProps {
  uid: string;
  buildAuthHeaders: () => Promise<Record<string, string>>;
  onClose: () => void;
  onSessionForbidden: () => Promise<void>;
  onApplied: (result: PortfolioB3ImportApplyView) => void;
}

interface NewTickerDraft {
  action: "add" | "skip";
  bucketKey: string;
  name: string;
  metaPercent: string;
}

export function B3ImportModal({
  uid,
  buildAuthHeaders,
  onClose,
  onSessionForbidden,
  onApplied,
}: B3ImportModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<B3ImportPreview | null>(null);
  const [newDrafts, setNewDrafts] = useState<Record<string, NewTickerDraft>>({});
  const [absentChoices, setAbsentChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePreview(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedFile) {
      setError("Please select a B3 Position .xlsx file.");
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const headers = await buildAuthHeaders();
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch(`/api/users/${encodeURIComponent(uid)}/portfolio/b3-import/preview`, {
        method: "POST",
        headers,
        body: formData,
      });

      if (res.status === 403) {
        await onSessionForbidden();
        onClose();
        return;
      }

      const body = (await res.json().catch(() => ({}))) as {
        preview?: B3ImportPreview;
        error?: string;
      };

      if (!res.ok || !body.preview) {
        setError(body.error ?? "Failed to parse B3 Position .xlsx file.");
        return;
      }

      const nextPreview = body.preview;
      const canAddNew = nextPreview.brlBuckets.length > 0;
      const drafts: Record<string, NewTickerDraft> = {};
      for (const item of nextPreview.newTickers) {
        drafts[item.ticker] = {
          action: canAddNew ? "add" : "skip",
          bucketKey: "",
          name: item.suggestedName,
          metaPercent: "0",
        };
      }
      const absent: Record<string, string> = {};
      for (const item of nextPreview.absentBrlAssets) {
        absent[item.assetId] = "";
      }
      setPreview(nextPreview);
      setNewDrafts(drafts);
      setAbsentChoices(absent);
    } catch {
      setError("Network error while previewing B3 Position .xlsx file.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApply() {
    if (!preview) return;
    setError(null);

    const newTickerDecisions: B3NewTickerDecisionInput[] = preview.newTickers.map((item) => {
      const draft = newDrafts[item.ticker];
      if (!draft || draft.action === "skip") {
        return { ticker: item.ticker, action: "skip" };
      }
      const [regionId = "", assetClassId = "", bucketId = ""] = draft.bucketKey.split("::");
      return {
        ticker: item.ticker,
        action: "add",
        regionId,
        assetClassId,
        bucketId,
        name: draft.name,
        quantity: item.importedQuantity,
        metaPercent: parseNumberStrict(draft.metaPercent),
      };
    });

    const absentAssetDecisions: B3AbsentAssetDecisionInput[] = [];
    for (const item of preview.absentBrlAssets) {
      const choice = absentChoices[item.assetId];
      if (choice === "keep" || choice === "zero" || choice === "delete") {
        absentAssetDecisions.push({ assetId: item.assetId, action: choice });
      }
    }

    const command: B3ImportApplyCommand = {
      matchedUpdates: preview.matched.map((item) => ({
        assetId: item.assetId,
        ticker: item.ticker,
        quantity: item.importedQuantity,
      })),
      newTickerDecisions,
      absentAssetDecisions,
    };

    setBusy(true);
    try {
      const headers = {
        "content-type": "application/json",
        ...(await buildAuthHeaders()),
      };
      const res = await fetch(`/api/users/${encodeURIComponent(uid)}/portfolio/b3-import/apply`, {
        method: "POST",
        headers,
        body: JSON.stringify(command),
      });

      if (res.status === 403) {
        await onSessionForbidden();
        onClose();
        return;
      }

      const body = (await res.json().catch(() => ({}))) as Partial<PortfolioB3ImportApplyView> & {
        error?: string;
      };

      if (
        !res.ok ||
        !body.portfolio ||
        !body.evaluation ||
        !body.refreshQuota ||
        !body.importSummary
      ) {
        setError(body.error ?? "Failed to apply B3 import.");
        return;
      }

      onApplied({
        portfolio: body.portfolio,
        evaluation: body.evaluation,
        refreshQuota: body.refreshQuota,
        importSummary: body.importSummary,
      });
      onClose();
    } catch {
      setError("Network error while applying B3 import.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 py-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="b3-import-dialog-title"
        data-testid="b3-import-modal"
        className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="b3-import-dialog-title" className="text-lg font-semibold text-slate-900">
              Import B3 positions
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Upload your free B3 Área do Investidor Position report (<code>.xlsx</code>, max 5 MB).
              Exchange-listed sheets (Ações, Fundo de Investimento, ETF, BDR) and lent shares
              (Empréstimos — Doador, summed with custody) are parsed in memory for quantities only —
              closing prices, Fixed Income, and raw broker/CPF data are never stored, and zero
              Market Data Refresh quota is used.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error && (
            <div
              role="alert"
              data-testid="b3-import-error"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
            >
              {error}
            </div>
          )}

          {!preview ? (
            <form onSubmit={(e) => void handlePreview(e)} className="space-y-4">
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6">
                <label className="block text-sm font-medium text-slate-800">
                  B3 Position Excel file (<code>.xlsx</code>)
                  <input
                    type="file"
                    accept=".xlsx"
                    data-testid="b3-file-input"
                    onChange={(e) => {
                      setError(null);
                      setSelectedFile(e.target.files?.[0] ?? null);
                    }}
                    className="mt-2 block w-full text-xs text-slate-700 file:mr-4 file:rounded-md file:border-0 file:bg-emerald-700 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-emerald-800"
                  />
                </label>
                <p className="mt-2 text-xs text-slate-500">
                  Export from <strong>investidor.b3.com.br</strong>: Minhas Carteiras →
                  Investimentos → Posição → Baixar → Excel.
                </p>
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  data-testid="b3-cancel-btn"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="b3-preview-btn"
                  disabled={busy}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {busy ? "Parsing…" : "Preview import"}
                </button>
              </div>
            </form>
          ) : (
            <div data-testid="b3-import-preview" className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Parsed sheets:{" "}
                  <strong className="text-slate-900">{preview.parsedSheets.join(", ")}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setError(null);
                  }}
                  disabled={busy}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Choose another file
                </button>
              </div>

              {preview.ignoredSheets.length > 0 && (
                <div
                  data-testid="b3-ignored-sheets"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700"
                >
                  <strong>Ignored sheets (not imported):</strong> {preview.ignoredSheets.join(", ")}
                </div>
              )}

              <section data-testid="b3-matched-section">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Matched BRL tickers ({preview.matched.length})
                </h3>
                {preview.matched.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No existing BRL tickers matched.</p>
                ) : (
                  <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-medium">Ticker</th>
                          <th className="px-3 py-2 font-medium">Asset</th>
                          <th className="px-3 py-2 font-medium">Path</th>
                          <th className="px-3 py-2 font-medium">Quantity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {preview.matched.map((item) => (
                          <tr key={item.assetId} data-testid={`b3-matched-row-${item.ticker}`}>
                            <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                              {item.ticker}
                            </td>
                            <td className="px-3 py-2 text-slate-700">{item.name}</td>
                            <td className="px-3 py-2 text-slate-500">
                              {item.regionName} &gt; {item.assetClassName} &gt; {item.bucketName}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-900">
                              {item.currentQuantity} → <strong>{item.importedQuantity}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section data-testid="b3-new-section">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  New B3 tickers ({preview.newTickers.length})
                </h3>
                {preview.newTickers.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No new tickers found.</p>
                ) : (
                  <div className="mt-2 space-y-3">
                    {preview.brlBuckets.length === 0 && (
                      <div
                        data-testid="b3-no-brl-bucket-notice"
                        className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
                      >
                        No <strong>BRL</strong> Region and Strategy Bucket exist yet. Create a BRL
                        Region and Strategy Bucket (or apply the starter template) before adding new
                        B3 tickers. Until then, you can only Skip or Cancel.
                      </div>
                    )}
                    {preview.newTickers.map((item) => {
                      const draft = newDrafts[item.ticker] ?? {
                        action: preview.brlBuckets.length > 0 ? "add" : "skip",
                        bucketKey: "",
                        name: item.suggestedName,
                        metaPercent: "0",
                      };
                      const canAdd = preview.brlBuckets.length > 0;
                      return (
                        <div
                          key={item.ticker}
                          data-testid={`b3-new-row-${item.ticker}`}
                          className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-mono font-semibold text-slate-900">
                                {item.ticker}
                              </span>{" "}
                              <span className="text-slate-500">
                                ({item.sourceSheets.join(", ")})
                              </span>
                            </div>
                            <span className="font-mono text-slate-700">
                              Qty: <strong>{item.importedQuantity}</strong>
                            </span>
                          </div>
                          <div className="mt-2 grid gap-2 sm:grid-cols-4">
                            <label className="flex flex-col gap-1 text-slate-600">
                              Action
                              <select
                                data-testid={`b3-new-action-${item.ticker}`}
                                value={draft.action}
                                onChange={(e) => {
                                  const nextAction = e.target.value as "add" | "skip";
                                  setNewDrafts((prev) => ({
                                    ...prev,
                                    [item.ticker]: { ...draft, action: nextAction },
                                  }));
                                }}
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                              >
                                <option value="add" disabled={!canAdd}>
                                  Add to BRL bucket
                                </option>
                                <option value="skip">Skip</option>
                              </select>
                            </label>
                            {draft.action === "add" && (
                              <>
                                <label className="flex flex-col gap-1 text-slate-600">
                                  BRL Strategy Bucket
                                  <select
                                    data-testid={`b3-new-bucket-${item.ticker}`}
                                    value={draft.bucketKey}
                                    onChange={(e) =>
                                      setNewDrafts((prev) => ({
                                        ...prev,
                                        [item.ticker]: { ...draft, bucketKey: e.target.value },
                                      }))
                                    }
                                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                                  >
                                    <option value="">Select BRL Strategy Bucket...</option>
                                    {preview.brlBuckets.map((bucket) => (
                                      <option
                                        key={bucket.bucketId}
                                        value={`${bucket.regionId}::${bucket.assetClassId}::${bucket.bucketId}`}
                                      >
                                        {bucket.label}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label className="flex flex-col gap-1 text-slate-600">
                                  Display name
                                  <input
                                    type="text"
                                    data-testid={`b3-new-name-${item.ticker}`}
                                    value={draft.name}
                                    onChange={(e) =>
                                      setNewDrafts((prev) => ({
                                        ...prev,
                                        [item.ticker]: { ...draft, name: e.target.value },
                                      }))
                                    }
                                    className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-900"
                                  />
                                </label>
                                <label className="flex flex-col gap-1 text-slate-600">
                                  Meta %
                                  <input
                                    type="number"
                                    step="any"
                                    data-testid={`b3-new-meta-${item.ticker}`}
                                    value={draft.metaPercent}
                                    onChange={(e) =>
                                      setNewDrafts((prev) => ({
                                        ...prev,
                                        [item.ticker]: { ...draft, metaPercent: e.target.value },
                                      }))
                                    }
                                    className="rounded border border-slate-300 px-2 py-1 font-mono text-xs text-slate-900"
                                  />
                                </label>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {preview.absentBrlAssets.length > 0 && (
                <section data-testid="b3-absent-section">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Absent BRL ticker assets ({preview.absentBrlAssets.length})
                  </h3>
                  <div
                    data-testid="b3-absent-brl-reminder"
                    className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
                  >
                    This check applies only to <strong>BRL</strong> ticker-quoted assets with
                    Quantity &gt; 0 (Manual-value assets and non-BRL Regions remain untouched).
                    Confirm how to handle each absent BRL asset before applying:
                  </div>
                  <div className="mt-2 space-y-2">
                    {preview.absentBrlAssets.map((item) => (
                      <div
                        key={item.assetId}
                        data-testid={`b3-absent-row-${item.ticker}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-semibold text-slate-900">
                            {item.ticker}
                          </span>{" "}
                          <span className="text-slate-700">{item.name}</span>{" "}
                          <span className="text-slate-500">
                            ({item.regionName} &gt; {item.assetClassName} &gt; {item.bucketName} ·
                            Qty {item.currentQuantity} · Meta {item.metaPercent}%)
                          </span>
                        </div>
                        <select
                          aria-label={`Action for absent BRL asset ${item.ticker}`}
                          data-testid={`b3-absent-action-${item.ticker}`}
                          value={absentChoices[item.assetId] ?? ""}
                          onChange={(e) =>
                            setAbsentChoices((prev) => ({
                              ...prev,
                              [item.assetId]: e.target.value,
                            }))
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                        >
                          <option value="">Choose action...</option>
                          <option value="keep">Keep</option>
                          <option value="zero">Set Qty to 0</option>
                          <option value="delete">Delete asset</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {preview.conflicts.length > 0 && (
                <section data-testid="b3-conflicts-section">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Non-BRL ticker conflicts — skipped ({preview.conflicts.length})
                  </h3>
                  <div className="mt-2 space-y-2">
                    {preview.conflicts.map((item) => (
                      <div
                        key={item.ticker}
                        data-testid={`b3-conflict-row-${item.ticker}`}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
                      >
                        <strong className="font-mono">{item.ticker}</strong> (B3 Qty{" "}
                        {item.importedQuantity}): {item.reason} Skipped to preserve portfolio-wide
                        ticker uniqueness.
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {preview && (
          <div className="flex justify-end gap-3 border-t border-slate-200 px-6 py-4">
            <button
              type="button"
              data-testid="b3-cancel-btn"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="b3-apply-btn"
              onClick={() => void handleApply()}
              disabled={busy}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {busy ? "Applying…" : "Apply import"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
