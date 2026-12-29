"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";

export interface FirebaseClientUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  idToken: string;
}

export function hasFirebaseClientConfig(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  );
}

function getClientApp(): FirebaseApp {
  const existing = getApps()[0];
  if (existing) return existing;

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID;

  if (!apiKey || !authDomain || !projectId || !appId) {
    throw new Error(
      "Firebase client configuration is missing. Set NEXT_PUBLIC_FIREBASE_* variables or run in AUTH_MODE=test.",
    );
  }

  return initializeApp({ apiKey, authDomain, projectId, appId });
}

export function subscribeToFirebaseAuth(
  onUser: (user: FirebaseClientUser | null) => void,
  onError?: (error: Error) => void,
): () => void {
  if (!hasFirebaseClientConfig()) {
    onUser(null);
    return () => {};
  }

  let cancelled = false;
  const auth = getAuth(getClientApp());
  const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
    if (cancelled) return;
    if (!firebaseUser) {
      onUser(null);
      return;
    }
    try {
      const idToken = await firebaseUser.getIdToken();
      if (cancelled) return;
      onUser({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: firebaseUser.displayName,
        idToken,
      });
    } catch (err) {
      if (cancelled) return;
      onError?.(err instanceof Error ? err : new Error("Failed to verify sign-in session."));
      onUser(null);
    }
  });

  return () => {
    cancelled = true;
    unsubscribe();
  };
}

export async function signInWithGoogleClient(): Promise<FirebaseClientUser> {
  const auth = getAuth(getClientApp());
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  const idToken = await result.user.getIdToken();
  return {
    uid: result.user.uid,
    email: result.user.email,
    displayName: result.user.displayName,
    idToken,
  };
}

export async function signOutGoogleClient(): Promise<void> {
  if (!getApps().length) return;
  const auth = getAuth(getApps()[0]);
  await signOut(auth);
}

export async function getCurrentIdToken(): Promise<string | null> {
  if (!getApps().length) return null;
  const auth = getAuth(getApps()[0]);
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}
