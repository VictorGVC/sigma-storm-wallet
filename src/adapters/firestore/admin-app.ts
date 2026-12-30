import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  return initializeApp(projectId ? { projectId } : undefined);
}

export function getAdminFirestore(): Firestore {
  const app = getAdminApp();
  const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim();
  return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
}
