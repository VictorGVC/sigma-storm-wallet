import type { PortfolioRepository } from "@/application/ports";
import type { Portfolio } from "@/domain/portfolio";
import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  return initializeApp(projectId ? { projectId } : undefined);
}

function getDatabase() {
  const app = getAdminApp();
  const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim();
  return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
}

export class FirestorePortfolioRepository implements PortfolioRepository {
  private docRef(uid: string) {
    const db = getDatabase();
    return db.collection("users").doc(uid).collection("portfolios").doc("default");
  }

  async getByUserId(uid: string): Promise<Portfolio | null> {
    const snapshot = await this.docRef(uid).get();
    if (!snapshot.exists) return null;
    return snapshot.data() as Portfolio;
  }

  async saveForUserId(uid: string, portfolio: Portfolio): Promise<void> {
    await this.docRef(uid).set(portfolio);
  }
}
