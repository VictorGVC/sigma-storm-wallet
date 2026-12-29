"use client";

interface DeleteConfirmDialogProps {
  nodeKindLabel: string;
  nodeName: string;
  descendantCount: number;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmDialog({
  nodeKindLabel,
  nodeName,
  descendantCount,
  busy,
  onCancel,
  onConfirm,
}: DeleteConfirmDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 id="delete-dialog-title" className="text-lg font-semibold text-slate-900">
          Confirm deletion
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Deleting {nodeKindLabel}{" "}
          <strong className="font-semibold text-slate-900">{nodeName}</strong> will permanently
          remove {descendantCount} nested {descendantCount === 1 ? "item" : "items"} underneath it.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
          >
            Confirm delete
          </button>
        </div>
      </div>
    </div>
  );
}
