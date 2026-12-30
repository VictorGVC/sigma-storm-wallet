"use client";

import type { AccessAdminActionType, AccessRequestRecord } from "@/domain/access-control";
import { useCallback, useEffect, useState } from "react";

interface AccessManagementPanelProps {
  buildAuthHeaders: () => Promise<Record<string, string>>;
  onPendingCountChange?: (count: number) => void;
}

const STATUS_BADGE_CLASS: Record<AccessRequestRecord["status"], string> = {
  pending: "border-amber-300 bg-amber-50 text-amber-900",
  approved: "border-emerald-300 bg-emerald-50 text-emerald-900",
  rejected: "border-rose-300 bg-rose-50 text-rose-900",
  revoked: "border-slate-300 bg-slate-100 text-slate-800",
};

export function AccessManagementPanel({
  buildAuthHeaders,
  onPendingCountChange,
}: AccessManagementPanelProps) {
  const [ownerEmail, setOwnerEmail] = useState<string | null>(null);
  const [requests, setRequests] = useState<AccessRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const applyList = useCallback(
    (nextRequests: AccessRequestRecord[]) => {
      setRequests(nextRequests);
      onPendingCountChange?.(nextRequests.filter((r) => r.status === "pending").length);
    },
    [onPendingCountChange],
  );

  const loadRequests = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const headers = await buildAuthHeaders();
      const res = await fetch("/api/admin/access", { headers });
      const body = (await res.json().catch(() => ({}))) as {
        ownerEmail?: string;
        requests?: AccessRequestRecord[];
        error?: string;
      };
      if (!res.ok) {
        setError(body.error ?? "Failed to load access requests.");
        return;
      }
      setOwnerEmail(body.ownerEmail ?? null);
      applyList(body.requests ?? []);
    } catch {
      setError("Network error while loading access requests.");
    } finally {
      setLoading(false);
    }
  }, [applyList, buildAuthHeaders]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const headers = await buildAuthHeaders();
        const res = await fetch("/api/admin/access", { headers });
        const body = (await res.json().catch(() => ({}))) as {
          ownerEmail?: string;
          requests?: AccessRequestRecord[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok) {
          setError(body.error ?? "Failed to load access requests.");
          return;
        }
        setOwnerEmail(body.ownerEmail ?? null);
        applyList(body.requests ?? []);
      } catch {
        if (active) setError("Network error while loading access requests.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [applyList, buildAuthHeaders]);

  async function runAdminAction(action: AccessAdminActionType, email: string): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      const headers = {
        "content-type": "application/json",
        ...(await buildAuthHeaders()),
      };
      const res = await fetch("/api/admin/access", {
        method: "POST",
        headers,
        body: JSON.stringify({ action, email }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        requests?: AccessRequestRecord[];
        error?: string;
      };
      if (!res.ok) {
        setError(body.error ?? "Failed to update access status.");
        return false;
      }
      applyList(body.requests ?? []);
      return true;
    } catch {
      setError("Network error while updating access status.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handlePreApprove(event: React.FormEvent) {
    event.preventDefault();
    const ok = await runAdminAction("preApprove", emailInput);
    if (ok) {
      setEmailInput("");
    }
  }

  return (
    <section
      data-testid="access-management-panel"
      className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Access Management</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Approve, pre-approve, reject, or revoke user access. Revoked users keep their saved
            portfolio data.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {ownerEmail && (
            <span
              data-testid="owner-email-badge"
              className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900"
            >
              Owner: <span className="font-mono">{ownerEmail}</span> (protected)
            </span>
          )}
          <button
            type="button"
            data-testid="refresh-access-list-btn"
            disabled={busy || loading}
            onClick={() => void loadRequests()}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          data-testid="access-admin-error"
          className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded px-2 py-0.5 font-medium text-red-800 hover:bg-red-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <form
        data-testid="preapprove-form"
        noValidate
        onSubmit={handlePreApprove}
        className="mt-4 flex flex-wrap items-end gap-3"
      >
        <label className="flex min-w-[240px] flex-1 flex-col gap-1 text-xs font-medium text-slate-600">
          Pre-approve email
          <input
            data-testid="preapprove-email-input"
            type="email"
            placeholder="user@example.com"
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-normal text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </label>
        <button
          type="submit"
          data-testid="preapprove-submit-btn"
          disabled={busy}
          className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          Pre-approve
        </button>
      </form>

      <div className="mt-5">
        {loading ? (
          <p className="text-sm text-slate-500">Loading access requests…</p>
        ) : requests.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
            No user access requests or pre-approvals yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((req) => (
                  <tr
                    key={req.email}
                    data-testid={`access-row-${req.email}`}
                    data-access-email={req.email}
                    data-access-status={req.status}
                  >
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-900">{req.email}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_BADGE_CLASS[req.status]}`}
                      >
                        {req.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        {req.status !== "approved" && (
                          <button
                            type="button"
                            data-testid="approve-btn"
                            disabled={busy}
                            onClick={() => void runAdminAction("approve", req.email)}
                            className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            Approve
                          </button>
                        )}
                        {req.status === "pending" && (
                          <button
                            type="button"
                            data-testid="reject-btn"
                            disabled={busy}
                            onClick={() => void runAdminAction("reject", req.email)}
                            className="rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-900 hover:bg-rose-100 disabled:opacity-60"
                          >
                            Reject
                          </button>
                        )}
                        {req.status === "approved" && (
                          <button
                            type="button"
                            data-testid="revoke-btn"
                            disabled={busy}
                            onClick={() => void runAdminAction("revoke", req.email)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
