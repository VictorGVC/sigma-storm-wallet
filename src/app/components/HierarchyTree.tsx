"use client";

import { useState } from "react";
import {
  countAssetClassDescendants,
  countRegionDescendants,
  type Asset,
  type AssetClass,
  type Portfolio,
  type PortfolioAction,
  type Region,
  type StrategyBucket,
} from "@/domain/portfolio";
import type {
  AssetClassEvaluation,
  AssetEvaluation,
  PortfolioEvaluation,
  RegionEvaluation,
  StrategyBucketEvaluation,
} from "@/domain/valuation";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import {
  formatMoney,
  formatPercent,
  formatTimestampUtc,
  formatWeightWarning,
  parseNumberStrict,
  parseOptionalNumber,
} from "./format";

interface PendingDelete {
  nodeKindLabel: string;
  nodeName: string;
  descendantCount: number;
  action: PortfolioAction;
}

interface HierarchyTreeProps {
  portfolio: Portfolio;
  evaluation: PortfolioEvaluation;
  busy: boolean;
  onAction: (action: PortfolioAction) => Promise<boolean>;
}

function WeightWarning({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <span
      data-testid="weight-warning"
      className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900"
    >
      {text}
    </span>
  );
}

function IncompleteBadge({
  missingTickers,
  fxMissing,
  fxPair,
}: {
  missingTickers: string[];
  fxMissing?: boolean;
  fxPair?: string | null;
}) {
  const parts: string[] = [];
  if (missingTickers.length > 0) {
    parts.push(`missing quote: ${missingTickers.join(", ")}`);
  }
  if (fxMissing && fxPair) {
    parts.push(`missing FX: ${fxPair}`);
  }
  if (parts.length === 0) return null;
  return (
    <span
      data-testid="node-incomplete"
      className="inline-flex items-center rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-900"
    >
      Incomplete ({parts.join("; ")})
    </span>
  );
}

function AssetRow({
  region,
  assetClass,
  bucket,
  asset,
  assetEval,
  busy,
  onAction,
}: {
  region: Region;
  assetClass: AssetClass;
  bucket: StrategyBucket;
  asset: Asset;
  assetEval: AssetEvaluation;
  busy: boolean;
  onAction: (action: PortfolioAction) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(asset.name);
  const [editMeta, setEditMeta] = useState(String(asset.metaPercent));
  const [editQty, setEditQty] = useState(asset.kind === "ticker" ? String(asset.quantity) : "0");
  const [editManualValue, setEditManualValue] = useState(
    asset.kind === "manual" ? String(asset.manualValue) : "0",
  );
  const [quoteDraft, setQuoteDraft] = useState<string | null>(null);
  const quoteInput =
    quoteDraft ?? (assetEval.unitQuote !== null ? String(assetEval.unitQuote) : "");

  const nodeName = asset.kind === "ticker" ? asset.ticker : asset.name;

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    const ok = await onAction(
      asset.kind === "ticker"
        ? {
            type: "updateAsset",
            regionId: region.id,
            assetClassId: assetClass.id,
            bucketId: bucket.id,
            assetId: asset.id,
            name: editName,
            quantity: parseNumberStrict(editQty),
            metaPercent: parseNumberStrict(editMeta),
          }
        : {
            type: "updateAsset",
            regionId: region.id,
            assetClassId: assetClass.id,
            bucketId: bucket.id,
            assetId: asset.id,
            name: editName,
            manualValue: parseNumberStrict(editManualValue),
            metaPercent: parseNumberStrict(editMeta),
          },
    );
    if (ok) setEditing(false);
  }

  async function handleSaveQuote(event: React.FormEvent) {
    event.preventDefault();
    if (asset.kind !== "ticker") return;
    const ok = await onAction({
      type: "setManualQuote",
      ticker: asset.ticker,
      quote: parseNumberStrict(quoteInput),
    });
    if (ok) setQuoteDraft(null);
  }

  async function handleClearQuote() {
    if (asset.kind !== "ticker") return;
    const ok = await onAction({
      type: "setManualQuote",
      ticker: asset.ticker,
      quote: null,
    });
    if (ok) setQuoteDraft(null);
  }

  return (
    <div
      data-node-kind="asset"
      data-node-name={nodeName}
      className="rounded-lg border border-slate-200 bg-white px-3 py-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-semibold text-slate-900">
            {asset.kind === "ticker" ? asset.ticker : asset.name}
          </span>
          {asset.kind === "ticker" && asset.name !== asset.ticker && (
            <span className="text-xs text-slate-500">{asset.name}</span>
          )}
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
            {asset.kind === "ticker" ? `Ticker · Qty ${asset.quantity}` : "Manual"}
          </span>
          <IncompleteBadge missingTickers={assetEval.missingTickers} />
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span data-testid="node-total" className="font-mono font-medium text-slate-900">
            {assetEval.localValue !== null
              ? formatMoney(assetEval.localValue, region.currency)
              : "Incomplete"}
          </span>
          <span data-testid="node-meta" className="text-slate-600">
            Meta:{" "}
            <strong className="font-semibold text-slate-900">
              {formatPercent(asset.metaPercent)}
            </strong>
          </span>
          <span data-testid="node-atual" className="text-slate-600">
            Atual:{" "}
            <strong className="font-semibold text-slate-900">
              {assetEval.atualPercent !== null
                ? formatPercent(assetEval.atualPercent)
                : "Incomplete"}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditName(asset.name);
                setEditMeta(String(asset.metaPercent));
                if (asset.kind === "ticker") setEditQty(String(asset.quantity));
                else setEditManualValue(String(asset.manualValue));
                setEditing((v) => !v);
              }}
              className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() =>
                void onAction({
                  type: "deleteAsset",
                  regionId: region.id,
                  assetClassId: assetClass.id,
                  bucketId: bucket.id,
                  assetId: asset.id,
                })
              }
              disabled={busy}
              className="rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      {asset.kind === "ticker" && (
        <form
          onSubmit={handleSaveQuote}
          noValidate
          className="mt-2 flex flex-wrap items-center gap-2 text-xs"
        >
          <label className="text-slate-500">
            Quote ({region.currency}):
            <input
              aria-label={`Unit quote for ${asset.ticker}`}
              type="number"
              step="any"
              value={quoteInput}
              onChange={(e) => setQuoteDraft(e.target.value)}
              placeholder="Missing quote"
              className="ml-1.5 w-28 rounded border border-slate-300 px-2 py-1 text-xs text-slate-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-slate-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700"
          >
            Save quote
          </button>
          <button
            type="button"
            onClick={() => void handleClearQuote()}
            disabled={busy}
            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
          >
            Clear quote
          </button>
          {assetEval.quoteSource && (
            <span
              data-testid="quote-source-badge"
              className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                assetEval.quoteSource === "manual"
                  ? "bg-indigo-50 text-indigo-800"
                  : "bg-emerald-50 text-emerald-800"
              }`}
            >
              {assetEval.quoteSource === "manual" ? "Manual" : `API · ${assetEval.quoteProvider}`}
            </span>
          )}
          {assetEval.quoteFetchedAt && (
            <span data-testid="quote-fetched-at" className="text-[11px] text-slate-500">
              {formatTimestampUtc(assetEval.quoteFetchedAt)}
            </span>
          )}
          {assetEval.quoteStale && (
            <span
              data-testid="quote-stale-badge"
              className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
            >
              Stale (&gt;24h)
            </span>
          )}
        </form>
      )}

      {editing && (
        <form
          onSubmit={handleSaveEdit}
          noValidate
          className="mt-2.5 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-2.5 text-xs"
        >
          <label className="flex flex-col gap-1 text-slate-600">
            Edit name
            <input
              aria-label="Edit name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1 text-slate-900"
            />
          </label>
          {asset.kind === "ticker" ? (
            <label className="flex flex-col gap-1 text-slate-600">
              Edit quantity
              <input
                aria-label="Edit quantity"
                type="number"
                step="any"
                value={editQty}
                onChange={(e) => setEditQty(e.target.value)}
                className="w-24 rounded border border-slate-300 px-2 py-1 text-slate-900"
              />
            </label>
          ) : (
            <label className="flex flex-col gap-1 text-slate-600">
              Edit manual value
              <input
                aria-label="Edit manual value"
                type="number"
                step="any"
                value={editManualValue}
                onChange={(e) => setEditManualValue(e.target.value)}
                className="w-28 rounded border border-slate-300 px-2 py-1 text-slate-900"
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-slate-600">
            Edit Meta %
            <input
              aria-label="Edit Meta %"
              type="number"
              step="any"
              value={editMeta}
              onChange={(e) => setEditMeta(e.target.value)}
              className="w-20 rounded border border-slate-300 px-2 py-1 text-slate-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-emerald-700 px-2.5 py-1 font-medium text-white hover:bg-emerald-800"
          >
            Save changes
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded border border-slate-300 px-2.5 py-1 text-slate-700"
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}

function StrategyBucketCard({
  region,
  assetClass,
  bucket,
  bucketEval,
  baseCurrency,
  busy,
  onAction,
  onRequestDelete,
}: {
  region: Region;
  assetClass: AssetClass;
  bucket: StrategyBucket;
  bucketEval: StrategyBucketEvaluation;
  baseCurrency: string;
  busy: boolean;
  onAction: (action: PortfolioAction) => Promise<boolean>;
  onRequestDelete: (pending: PendingDelete) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(bucket.name);
  const [editMeta, setEditMeta] = useState(String(bucket.metaPercent));
  const [showAddAsset, setShowAddAsset] = useState(false);
  const [kind, setKind] = useState<"ticker" | "manual">("ticker");
  const [ticker, setTicker] = useState("");
  const [assetName, setAssetName] = useState("");
  const [quantity, setQuantity] = useState("0");
  const [initialQuote, setInitialQuote] = useState("");
  const [manualValue, setManualValue] = useState("0");
  const [metaPercent, setMetaPercent] = useState("0");

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    const ok = await onAction({
      type: "updateStrategyBucket",
      regionId: region.id,
      assetClassId: assetClass.id,
      bucketId: bucket.id,
      name: editName,
      metaPercent: parseNumberStrict(editMeta),
    });
    if (ok) setEditing(false);
  }

  async function handleAddAsset(event: React.FormEvent) {
    event.preventDefault();
    const ok =
      kind === "ticker"
        ? await onAction({
            type: "createAsset",
            regionId: region.id,
            assetClassId: assetClass.id,
            bucketId: bucket.id,
            kind: "ticker",
            ticker,
            name: assetName,
            quantity: parseNumberStrict(quantity),
            metaPercent: parseNumberStrict(metaPercent),
            initialQuote: parseOptionalNumber(initialQuote),
          })
        : await onAction({
            type: "createAsset",
            regionId: region.id,
            assetClassId: assetClass.id,
            bucketId: bucket.id,
            kind: "manual",
            name: assetName,
            manualValue: parseNumberStrict(manualValue),
            metaPercent: parseNumberStrict(metaPercent),
          });
    if (ok) {
      setTicker("");
      setAssetName("");
      setQuantity("0");
      setInitialQuote("");
      setManualValue("0");
      setMetaPercent("0");
      setShowAddAsset(false);
    }
  }

  function handleDeleteClick() {
    const deleteAction: PortfolioAction = {
      type: "deleteStrategyBucket",
      regionId: region.id,
      assetClassId: assetClass.id,
      bucketId: bucket.id,
    };
    if (bucket.assets.length > 0) {
      onRequestDelete({
        nodeKindLabel: "strategy bucket",
        nodeName: bucket.name,
        descendantCount: bucket.assets.length,
        action: deleteAction,
      });
    } else {
      void onAction(deleteAction);
    }
  }

  const warningText = formatWeightWarning(bucketEval.weightBalance);

  return (
    <div
      data-node-kind="strategyBucket"
      data-node-name={bucket.name}
      className="rounded-xl border border-slate-200 bg-slate-50/80 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Bucket
          </span>
          <h4 className="text-sm font-semibold text-slate-900">{bucket.name}</h4>
          <WeightWarning text={warningText} />
          <IncompleteBadge missingTickers={bucketEval.missingTickers} />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span data-testid="node-total" className="font-mono font-medium text-slate-900">
            {bucketEval.localTotal !== null
              ? formatMoney(bucketEval.localTotal, region.currency)
              : "Incomplete"}
          </span>
          {region.currency !== baseCurrency && bucketEval.baseTotal !== null && (
            <span data-testid="node-converted-total" className="font-mono text-slate-500">
              ({formatMoney(bucketEval.baseTotal, baseCurrency)})
            </span>
          )}
          <span data-testid="node-meta" className="text-slate-600">
            Meta:{" "}
            <strong className="font-semibold text-slate-900">
              {formatPercent(bucket.metaPercent)}
            </strong>
          </span>
          <span data-testid="node-atual" className="text-slate-600">
            Atual:{" "}
            <strong className="font-semibold text-slate-900">
              {bucketEval.atualPercent !== null
                ? formatPercent(bucketEval.atualPercent)
                : "Incomplete"}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddAsset((v) => !v)}
              className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
            >
              Add Asset
            </button>
            <button
              type="button"
              onClick={() => {
                setEditName(bucket.name);
                setEditMeta(String(bucket.metaPercent));
                setEditing((v) => !v);
              }}
              className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={handleDeleteClick}
              disabled={busy}
              className="rounded border border-rose-200 bg-white px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      {editing && (
        <form
          onSubmit={handleSaveEdit}
          noValidate
          className="mt-2.5 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-2.5 text-xs"
        >
          <label className="flex flex-col gap-1 text-slate-600">
            Edit name
            <input
              aria-label="Edit name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1 text-slate-600">
            Edit Meta %
            <input
              aria-label="Edit Meta %"
              type="number"
              step="any"
              value={editMeta}
              onChange={(e) => setEditMeta(e.target.value)}
              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-emerald-700 px-2.5 py-1 font-medium text-white"
          >
            Save changes
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700"
          >
            Cancel
          </button>
        </form>
      )}

      {showAddAsset && (
        <form
          onSubmit={handleAddAsset}
          noValidate
          className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs"
        >
          <label className="flex flex-col gap-1 text-slate-600">
            Pricing mode
            <select
              aria-label="Pricing mode"
              value={kind}
              onChange={(e) => setKind(e.target.value === "manual" ? "manual" : "ticker")}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
            >
              <option value="ticker">Ticker-quoted</option>
              <option value="manual">Manual-value</option>
            </select>
          </label>

          {kind === "ticker" ? (
            <>
              <label className="flex flex-col gap-1 text-slate-600">
                Ticker
                <input
                  aria-label="Ticker"
                  type="text"
                  value={ticker}
                  onChange={(e) => setTicker(e.target.value)}
                  placeholder="ITUB4"
                  className="w-24 rounded border border-slate-300 px-2 py-1 text-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1 text-slate-600">
                Asset name
                <input
                  aria-label="Asset name"
                  type="text"
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder="Optional"
                  className="w-32 rounded border border-slate-300 px-2 py-1 text-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1 text-slate-600">
                Quantity
                <input
                  aria-label="Quantity"
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-20 rounded border border-slate-300 px-2 py-1 text-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1 text-slate-600">
                Initial Quote (optional)
                <input
                  aria-label="Initial Quote (optional)"
                  type="number"
                  step="any"
                  value={initialQuote}
                  onChange={(e) => setInitialQuote(e.target.value)}
                  placeholder="e.g. 30"
                  className="w-28 rounded border border-slate-300 px-2 py-1 text-slate-900"
                />
              </label>
            </>
          ) : (
            <>
              <label className="flex flex-col gap-1 text-slate-600">
                Asset name
                <input
                  aria-label="Asset name"
                  type="text"
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  placeholder="Tesouro Selic"
                  className="w-36 rounded border border-slate-300 px-2 py-1 text-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1 text-slate-600">
                Manual value
                <input
                  aria-label="Manual value"
                  type="number"
                  step="any"
                  value={manualValue}
                  onChange={(e) => setManualValue(e.target.value)}
                  className="w-28 rounded border border-slate-300 px-2 py-1 text-slate-900"
                />
              </label>
            </>
          )}

          <label className="flex flex-col gap-1 text-slate-600">
            Asset Meta %
            <input
              aria-label="Asset Meta %"
              type="number"
              step="any"
              value={metaPercent}
              onChange={(e) => setMetaPercent(e.target.value)}
              className="w-20 rounded border border-slate-300 px-2 py-1 text-slate-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
          >
            Save Asset
          </button>
        </form>
      )}

      {bucket.assets.length > 0 && (
        <div className="mt-2.5 space-y-2">
          {bucket.assets.map((asset) => (
            <AssetRow
              key={asset.id}
              region={region}
              assetClass={assetClass}
              bucket={bucket}
              asset={asset}
              assetEval={bucketEval.assets[asset.id]}
              busy={busy}
              onAction={onAction}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AssetClassCard({
  region,
  assetClass,
  assetClassEval,
  baseCurrency,
  busy,
  onAction,
  onRequestDelete,
}: {
  region: Region;
  assetClass: AssetClass;
  assetClassEval: AssetClassEvaluation;
  baseCurrency: string;
  busy: boolean;
  onAction: (action: PortfolioAction) => Promise<boolean>;
  onRequestDelete: (pending: PendingDelete) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(assetClass.name);
  const [editMeta, setEditMeta] = useState(String(assetClass.metaPercent));
  const [showAddBucket, setShowAddBucket] = useState(false);
  const [bucketName, setBucketName] = useState("");
  const [bucketMeta, setBucketMeta] = useState("0");

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    const ok = await onAction({
      type: "updateAssetClass",
      regionId: region.id,
      assetClassId: assetClass.id,
      name: editName,
      metaPercent: parseNumberStrict(editMeta),
    });
    if (ok) setEditing(false);
  }

  async function handleAddBucket(event: React.FormEvent) {
    event.preventDefault();
    const ok = await onAction({
      type: "createStrategyBucket",
      regionId: region.id,
      assetClassId: assetClass.id,
      name: bucketName,
      metaPercent: parseNumberStrict(bucketMeta),
    });
    if (ok) {
      setBucketName("");
      setBucketMeta("0");
      setShowAddBucket(false);
    }
  }

  function handleDeleteClick() {
    const deleteAction: PortfolioAction = {
      type: "deleteAssetClass",
      regionId: region.id,
      assetClassId: assetClass.id,
    };
    const count = countAssetClassDescendants(assetClass);
    if (count > 0) {
      onRequestDelete({
        nodeKindLabel: "asset class",
        nodeName: assetClass.name,
        descendantCount: count,
        action: deleteAction,
      });
    } else {
      void onAction(deleteAction);
    }
  }

  const warningText = formatWeightWarning(assetClassEval.weightBalance);

  return (
    <div
      data-node-kind="assetClass"
      data-node-name={assetClass.name}
      className="rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600">
            Asset Class
          </span>
          <h3 className="text-base font-semibold text-slate-900">{assetClass.name}</h3>
          <WeightWarning text={warningText} />
          <IncompleteBadge missingTickers={assetClassEval.missingTickers} />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span data-testid="node-total" className="font-mono font-medium text-slate-900">
            {assetClassEval.localTotal !== null
              ? formatMoney(assetClassEval.localTotal, region.currency)
              : "Incomplete"}
          </span>
          {region.currency !== baseCurrency && assetClassEval.baseTotal !== null && (
            <span data-testid="node-converted-total" className="font-mono text-slate-500">
              ({formatMoney(assetClassEval.baseTotal, baseCurrency)})
            </span>
          )}
          <span data-testid="node-meta" className="text-slate-600">
            Meta:{" "}
            <strong className="font-semibold text-slate-900">
              {formatPercent(assetClass.metaPercent)}
            </strong>
          </span>
          <span data-testid="node-atual" className="text-slate-600">
            Atual:{" "}
            <strong className="font-semibold text-slate-900">
              {assetClassEval.atualPercent !== null
                ? formatPercent(assetClassEval.atualPercent)
                : "Incomplete"}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddBucket((v) => !v)}
              className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
            >
              Add Strategy Bucket
            </button>
            <button
              type="button"
              onClick={() => {
                setEditName(assetClass.name);
                setEditMeta(String(assetClass.metaPercent));
                setEditing((v) => !v);
              }}
              className="rounded border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={handleDeleteClick}
              disabled={busy}
              className="rounded border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      {editing && (
        <form
          onSubmit={handleSaveEdit}
          noValidate
          className="mt-2.5 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-2.5 text-xs"
        >
          <label className="flex flex-col gap-1 text-slate-600">
            Edit name
            <input
              aria-label="Edit name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="rounded border border-slate-300 px-2 py-1 text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1 text-slate-600">
            Edit Meta %
            <input
              aria-label="Edit Meta %"
              type="number"
              step="any"
              value={editMeta}
              onChange={(e) => setEditMeta(e.target.value)}
              className="w-20 rounded border border-slate-300 px-2 py-1 text-slate-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-emerald-700 px-2.5 py-1 font-medium text-white"
          >
            Save changes
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded border border-slate-300 px-2.5 py-1 text-slate-700"
          >
            Cancel
          </button>
        </form>
      )}

      {showAddBucket && (
        <form
          onSubmit={handleAddBucket}
          noValidate
          className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
        >
          <input
            type="text"
            placeholder="Strategy bucket name"
            value={bucketName}
            onChange={(e) => setBucketName(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
          />
          <input
            type="number"
            step="any"
            placeholder="Meta %"
            value={bucketMeta}
            onChange={(e) => setBucketMeta(e.target.value)}
            className="w-24 rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-indigo-700 px-3 py-1.5 font-medium text-white"
          >
            Save Strategy Bucket
          </button>
        </form>
      )}

      {assetClass.strategyBuckets.length > 0 && (
        <div className="mt-3 space-y-2.5">
          {assetClass.strategyBuckets.map((bucket) => (
            <StrategyBucketCard
              key={bucket.id}
              region={region}
              assetClass={assetClass}
              bucket={bucket}
              bucketEval={assetClassEval.strategyBuckets[bucket.id]}
              baseCurrency={baseCurrency}
              busy={busy}
              onAction={onAction}
              onRequestDelete={onRequestDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function RegionCard({
  region,
  regionEval,
  baseCurrency,
  busy,
  onAction,
  onRequestDelete,
}: {
  region: Region;
  regionEval: RegionEvaluation;
  baseCurrency: string;
  busy: boolean;
  onAction: (action: PortfolioAction) => Promise<boolean>;
  onRequestDelete: (pending: PendingDelete) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(region.name);
  const [editCurrency, setEditCurrency] = useState(region.currency);
  const [editMeta, setEditMeta] = useState(String(region.metaPercent));
  const [showAddAssetClass, setShowAddAssetClass] = useState(false);
  const [assetClassName, setAssetClassName] = useState("");
  const [assetClassMeta, setAssetClassMeta] = useState("0");

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    const ok = await onAction({
      type: "updateRegion",
      regionId: region.id,
      name: editName,
      currency: editCurrency,
      metaPercent: parseNumberStrict(editMeta),
    });
    if (ok) setEditing(false);
  }

  async function handleAddAssetClass(event: React.FormEvent) {
    event.preventDefault();
    const ok = await onAction({
      type: "createAssetClass",
      regionId: region.id,
      name: assetClassName,
      metaPercent: parseNumberStrict(assetClassMeta),
    });
    if (ok) {
      setAssetClassName("");
      setAssetClassMeta("0");
      setShowAddAssetClass(false);
    }
  }

  function handleDeleteClick() {
    const deleteAction: PortfolioAction = {
      type: "deleteRegion",
      regionId: region.id,
    };
    const count = countRegionDescendants(region);
    if (count > 0) {
      onRequestDelete({
        nodeKindLabel: "region",
        nodeName: region.name,
        descendantCount: count,
        action: deleteAction,
      });
    } else {
      void onAction(deleteAction);
    }
  }

  const warningText = formatWeightWarning(regionEval.weightBalance);

  return (
    <section
      data-node-kind="region"
      data-node-name={region.name}
      className="rounded-2xl border border-slate-300 bg-slate-50 p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">
            Region · {region.currency}
          </span>
          <h2 className="text-lg font-semibold text-slate-900">{region.name}</h2>
          <WeightWarning text={warningText} />
          <IncompleteBadge
            missingTickers={regionEval.missingTickers}
            fxMissing={regionEval.fxMissing}
            fxPair={regionEval.fxPair}
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span data-testid="node-total" className="font-mono font-semibold text-slate-900">
            {regionEval.localTotal !== null
              ? formatMoney(regionEval.localTotal, region.currency)
              : "Incomplete"}
          </span>
          {region.currency !== baseCurrency && regionEval.baseTotal !== null && (
            <span data-testid="node-converted-total" className="font-mono text-xs text-slate-600">
              ({formatMoney(regionEval.baseTotal, baseCurrency)})
            </span>
          )}
          <span data-testid="node-meta" className="text-xs text-slate-600">
            Meta:{" "}
            <strong className="font-semibold text-slate-900">
              {formatPercent(region.metaPercent)}
            </strong>
          </span>
          <span data-testid="node-atual" className="text-xs text-slate-600">
            Atual:{" "}
            <strong className="font-semibold text-slate-900">
              {regionEval.atualPercent !== null
                ? formatPercent(regionEval.atualPercent)
                : "Incomplete"}
            </strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddAssetClass((v) => !v)}
              className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Add Asset Class
            </button>
            <button
              type="button"
              onClick={() => {
                setEditName(region.name);
                setEditCurrency(region.currency);
                setEditMeta(String(region.metaPercent));
                setEditing((v) => !v);
              }}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={handleDeleteClick}
              disabled={busy}
              className="rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      {editing && (
        <form
          onSubmit={handleSaveEdit}
          noValidate
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3 text-xs"
        >
          <label className="flex flex-col gap-1 text-slate-600">
            Edit name
            <input
              aria-label="Edit name"
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
            />
          </label>
          <label className="flex flex-col gap-1 text-slate-600">
            Edit currency
            <input
              aria-label="Edit currency"
              type="text"
              value={editCurrency}
              onChange={(e) => setEditCurrency(e.target.value)}
              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-slate-900 uppercase"
            />
          </label>
          <label className="flex flex-col gap-1 text-slate-600">
            Edit Meta %
            <input
              aria-label="Edit Meta %"
              type="number"
              step="any"
              value={editMeta}
              onChange={(e) => setEditMeta(e.target.value)}
              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-slate-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white"
          >
            Save changes
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-slate-700"
          >
            Cancel
          </button>
        </form>
      )}

      {showAddAssetClass && (
        <form
          onSubmit={handleAddAssetClass}
          noValidate
          className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs"
        >
          <input
            type="text"
            placeholder="Asset class name"
            value={assetClassName}
            onChange={(e) => setAssetClassName(e.target.value)}
            className="rounded border border-slate-300 px-2 py-1 text-slate-900"
          />
          <input
            type="number"
            step="any"
            placeholder="Meta %"
            value={assetClassMeta}
            onChange={(e) => setAssetClassMeta(e.target.value)}
            className="w-24 rounded border border-slate-300 px-2 py-1 text-slate-900"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded bg-slate-900 px-3 py-1.5 font-medium text-white"
          >
            Save Asset Class
          </button>
        </form>
      )}

      {region.assetClasses.length > 0 && (
        <div className="mt-4 space-y-3">
          {region.assetClasses.map((assetClass) => (
            <AssetClassCard
              key={assetClass.id}
              region={region}
              assetClass={assetClass}
              assetClassEval={regionEval.assetClasses[assetClass.id]}
              baseCurrency={baseCurrency}
              busy={busy}
              onAction={onAction}
              onRequestDelete={onRequestDelete}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function HierarchyTree({ portfolio, evaluation, busy, onAction }: HierarchyTreeProps) {
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  return (
    <>
      <div className="space-y-5">
        {portfolio.regions.map((region) => (
          <RegionCard
            key={region.id}
            region={region}
            regionEval={evaluation.regions[region.id]}
            baseCurrency={portfolio.baseCurrency}
            busy={busy}
            onAction={onAction}
            onRequestDelete={setPendingDelete}
          />
        ))}
      </div>

      {pendingDelete && (
        <DeleteConfirmDialog
          nodeKindLabel={pendingDelete.nodeKindLabel}
          nodeName={pendingDelete.nodeName}
          descendantCount={pendingDelete.descendantCount}
          busy={busy}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            const ok = await onAction(pendingDelete.action);
            if (ok) setPendingDelete(null);
          }}
        />
      )}
    </>
  );
}
