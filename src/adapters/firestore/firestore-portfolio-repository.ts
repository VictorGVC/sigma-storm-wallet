import type { PortfolioRepository } from "@/application/ports";
import type { Portfolio } from "@/domain/portfolio";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp } from "./admin-app";

export class FirestorePortfolioRepository implements PortfolioRepository {
  private docRef(uid: string) {
    const db = getFirestore(getAdminApp());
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
