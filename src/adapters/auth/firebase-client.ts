"use client";

import { getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from "firebase/auth";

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

export async function signInWithGoogleClient(): Promise<{
  uid: string;
  email: string | null;
  displayName: string | null;
  idToken: string;
}> {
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
  await auth.authStateReady();
  if (!auth.currentUser) return null;
  return auth.currentUser.getIdToken();
}
