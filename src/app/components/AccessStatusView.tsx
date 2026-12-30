"use client";

import type { SessionAccessStatus } from "@/domain/access-control";

interface AccessStatusViewProps {
  status: Exclude<SessionAccessStatus, "approved">;
  email: string | null;
  busy: boolean;
  error: string | null;
  onRefresh: () => void;
  onRequestAgain: () => void;
  onSignOut: () => void;
}

export function AccessStatusView({
  status,
  email,
  busy,
  error,
  onRefresh,
  onRequestAgain,
  onSignOut,
}: AccessStatusViewProps) {
  const isPending = status === "pending";
  const isUnverified = status === "unverified_email";
  const isRevoked = status === "revoked";

  const testId = isPending
    ? "access-pending-view"
    : isUnverified
      ? "access-unverified-view"
      : "access-denied-view";

  const heading = isPending ? "Pending approval" : "Access denied";
  const description = isPending
    ? "Your access request has been submitted and is waiting for approval from the App Owner."
    : isUnverified
      ? "A verified Google email address is required to request or access a portfolio."
      : isRevoked
        ? "Your access has been revoked by the App Owner. Your saved portfolio data remains intact and you can request access again."
        : "Your access request was rejected by the App Owner. You can request access again for review.";

  return (
    <main
      data-testid={testId}
      className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-16"
    >
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
            Sigma Storm Wallet
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{heading}</h1>
          <p className="mt-2 text-sm text-slate-600">{description}</p>
          {email && (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
              Signed in as{" "}
              <span data-testid="access-status-email" className="font-mono font-medium">
                {email}
              </span>
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            data-testid="access-status-error"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {isPending && (
            <button
              type="button"
              data-testid="refresh-access-status-btn"
              disabled={busy}
              onClick={onRefresh}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              Check status
            </button>
          )}

          {!isPending && !isUnverified && (
            <button
              type="button"
              data-testid="request-access-again-btn"
              disabled={busy}
              onClick={onRequestAgain}
              className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              Request access again
            </button>
          )}

          <button
            type="button"
            data-testid="signout-btn"
            disabled={busy}
            onClick={onSignOut}
            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
}
