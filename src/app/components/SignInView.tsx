"use client";

import { useState } from "react";
import { signInWithGoogleClient } from "@/adapters/auth/firebase-client";

interface SignInViewProps {
  testAuthEnabled: boolean;
  onSignedIn: (
    user: { uid: string; email: string | null; displayName: string | null },
    idToken: string | null,
  ) => void;
}

export function SignInView({ testAuthEnabled, onSignedIn }: SignInViewProps) {
  const [testUid, setTestUid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleGoogleSignIn() {
    setError(null);
    setBusy(true);
    try {
      const user = await signInWithGoogleClient();
      onSignedIn(
        {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName ?? user.email ?? user.uid,
        },
        user.idToken,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTestSignIn(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const uid = testUid.trim();
    if (!uid) {
      setError("Enter a test user ID.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/test/auth", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ uid }),
      });
      if (!res.ok) {
        setError("Test sign-in failed.");
        return;
      }
      onSignedIn({ uid, email: null, displayName: uid }, null);
    } catch {
      setError("Test sign-in request failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      data-testid="signin-wall"
      className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-16"
    >
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
            Sigma Storm Wallet
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            Sign in to view your portfolio
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your allocation hierarchy, target weights, and asset positions are private to your
            account.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="signin-error"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy}
          className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          Sign in with Google
        </button>

        {testAuthEnabled && (
          <form
            onSubmit={handleTestSignIn}
            noValidate
            className="mt-6 border-t border-slate-200 pt-5"
          >
            <label htmlFor="test-uid-input" className="block text-xs font-medium text-slate-600">
              Test User ID
            </label>
            <input
              id="test-uid-input"
              data-testid="test-uid-input"
              type="text"
              value={testUid}
              onChange={(e) => setTestUid(e.target.value)}
              placeholder="e.g. demo-user"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="test-signin-btn"
              disabled={busy}
              className="mt-3 w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-100 disabled:opacity-60"
            >
              Sign in (test mode)
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
