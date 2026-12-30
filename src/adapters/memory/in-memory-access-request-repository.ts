import type { AccessRequestRepository } from "@/application/ports";
import type { AccessRequestRecord } from "@/domain/access-control";

declare global {
  var __sigmaStormAccessRequests: Map<string, AccessRequestRecord> | undefined;
}

function getStore(): Map<string, AccessRequestRecord> {
  if (!globalThis.__sigmaStormAccessRequests) {
    globalThis.__sigmaStormAccessRequests = new Map<string, AccessRequestRecord>();
  }
  return globalThis.__sigmaStormAccessRequests;
}

export class InMemoryAccessRequestRepository implements AccessRequestRepository {
  async getByEmail(normalizedEmail: string): Promise<AccessRequestRecord | null> {
    const found = getStore().get(normalizedEmail);
    return found ? structuredClone(found) : null;
  }

  async save(record: AccessRequestRecord): Promise<void> {
    getStore().set(record.email, structuredClone(record));
  }

  async listAll(): Promise<AccessRequestRecord[]> {
    return Array.from(getStore().values(), (record) => structuredClone(record));
  }

  async reset(normalizedEmail?: string): Promise<void> {
    const store = getStore();
    if (normalizedEmail) {
      store.delete(normalizedEmail);
    } else {
      store.clear();
    }
  }
}
