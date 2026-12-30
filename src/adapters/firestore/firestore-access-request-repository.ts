import type { AccessRequestRepository } from "@/application/ports";
import type { AccessRequestRecord } from "@/domain/access-control";
import { getFirestore } from "firebase-admin/firestore";
import { getAdminApp } from "./admin-app";

export class FirestoreAccessRequestRepository implements AccessRequestRepository {
  private collection() {
    const db = getFirestore(getAdminApp());
    return db.collection("accessRequests");
  }

  async getByEmail(normalizedEmail: string): Promise<AccessRequestRecord | null> {
    const snapshot = await this.collection().doc(normalizedEmail).get();
    if (!snapshot.exists) return null;
    return snapshot.data() as AccessRequestRecord;
  }

  async save(record: AccessRequestRecord): Promise<void> {
    await this.collection().doc(record.email).set(record);
  }

  async listAll(): Promise<AccessRequestRecord[]> {
    const snapshot = await this.collection().get();
    return snapshot.docs.map((doc) => doc.data() as AccessRequestRecord);
  }
}
