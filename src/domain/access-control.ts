export type AccessStatus = "pending" | "approved" | "rejected" | "revoked";

export type SessionAccessStatus = AccessStatus | "unverified_email";

export interface AccessIdentity {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
}

export interface AccessRequestRecord {
  email: string;
  status: AccessStatus;
  uid: string | null;
  displayName: string | null;
  createdAt: string;
  updatedAt: string;
  requestedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
}

export interface AccessDecision {
  status: SessionAccessStatus;
  isOwner: boolean;
  canAccessPortfolio: boolean;
  shouldCreatePending: boolean;
  shouldLinkIdentity: boolean;
}

export type AccessAdminActionType = "preApprove" | "approve" | "reject" | "revoke";

export interface AccessAdminAction {
  action: AccessAdminActionType;
  email: string;
}

export type AccessDomainErrorCode =
  | "INVALID_EMAIL"
  | "OWNER_PROTECTED"
  | "OWNER_IMMUTABLE"
  | "REQUEST_NOT_FOUND"
  | "INVALID_TRANSITION"
  | "EMAIL_UNVERIFIED"
  | "OWNER_REQUIRED";

export interface AccessDomainError {
  code: AccessDomainErrorCode;
  message: string;
  httpStatus: 400 | 403 | 404;
}

export type AccessResult<T> = { ok: true; value: T } | { ok: false; error: AccessDomainError };

const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

const STATUS_SORT_ORDER: Record<AccessStatus, number> = {
  pending: 0,
  approved: 1,
  rejected: 2,
  revoked: 3,
};

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const normalized = normalizeEmail(raw);
  if (normalized.length < 3 || normalized.length > 320) return false;
  if (normalized.includes("..")) return false;
  return EMAIL_PATTERN.test(normalized);
}

export function resolveConfiguredOwnerEmail(raw: string | undefined | null): string | null {
  if (!raw || !isValidEmail(raw)) return null;
  return normalizeEmail(raw);
}

export function evaluateUserAccess(
  identity: AccessIdentity,
  record: AccessRequestRecord | null,
  ownerEmail: string | null,
): AccessDecision {
  if (!identity.email || !identity.emailVerified || !isValidEmail(identity.email)) {
    return {
      status: "unverified_email",
      isOwner: false,
      canAccessPortfolio: false,
      shouldCreatePending: false,
      shouldLinkIdentity: false,
    };
  }

  const email = normalizeEmail(identity.email);
  if (ownerEmail !== null && email === ownerEmail) {
    return {
      status: "approved",
      isOwner: true,
      canAccessPortfolio: true,
      shouldCreatePending: false,
      shouldLinkIdentity: false,
    };
  }

  if (!record) {
    return {
      status: "pending",
      isOwner: false,
      canAccessPortfolio: false,
      shouldCreatePending: true,
      shouldLinkIdentity: false,
    };
  }

  const needsLink = record.uid !== identity.uid || record.displayName !== identity.displayName;
  return {
    status: record.status,
    isOwner: false,
    canAccessPortfolio: record.status === "approved",
    shouldCreatePending: false,
    shouldLinkIdentity: needsLink,
  };
}

export function createPendingAccessRequest(
  identity: AccessIdentity,
  nowIso: string = new Date().toISOString(),
): AccessRequestRecord {
  const email = normalizeEmail(identity.email ?? "");
  return {
    email,
    status: "pending",
    uid: identity.uid,
    displayName: identity.displayName,
    createdAt: nowIso,
    updatedAt: nowIso,
    requestedAt: nowIso,
    decidedAt: null,
    decidedBy: null,
  };
}

export function linkAccessIdentity(
  record: AccessRequestRecord,
  identity: AccessIdentity,
  nowIso: string = new Date().toISOString(),
): AccessRequestRecord {
  return {
    ...record,
    uid: identity.uid,
    displayName: identity.displayName,
    updatedAt: nowIso,
  };
}

export function applyUserReRequest(
  identity: AccessIdentity,
  existing: AccessRequestRecord | null,
  ownerEmail: string | null,
  nowIso: string = new Date().toISOString(),
): AccessResult<{ record: AccessRequestRecord | null; changed: boolean; isOwner: boolean }> {
  if (!identity.email || !identity.emailVerified || !isValidEmail(identity.email)) {
    return {
      ok: false,
      error: {
        code: "EMAIL_UNVERIFIED",
        message: "A verified Google email address is required to request access.",
        httpStatus: 403,
      },
    };
  }

  const email = normalizeEmail(identity.email);
  if (ownerEmail !== null && email === ownerEmail) {
    return { ok: true, value: { record: existing, changed: false, isOwner: true } };
  }

  if (!existing) {
    return {
      ok: true,
      value: {
        record: createPendingAccessRequest(identity, nowIso),
        changed: true,
        isOwner: false,
      },
    };
  }

  if (existing.status === "approved" || existing.status === "pending") {
    return { ok: true, value: { record: existing, changed: false, isOwner: false } };
  }

  return {
    ok: true,
    value: {
      record: {
        ...existing,
        status: "pending",
        uid: identity.uid,
        displayName: identity.displayName,
        requestedAt: nowIso,
        updatedAt: nowIso,
        decidedAt: null,
        decidedBy: null,
      },
      changed: true,
      isOwner: false,
    },
  };
}

export function applyOwnerAdminAction(
  command: AccessAdminAction,
  existing: AccessRequestRecord | null,
  ownerEmail: string | null,
  nowIso: string = new Date().toISOString(),
): AccessResult<AccessRequestRecord> {
  if (!command.email || !isValidEmail(command.email)) {
    return {
      ok: false,
      error: {
        code: "INVALID_EMAIL",
        message: "Enter a valid email address.",
        httpStatus: 400,
      },
    };
  }

  const normalized = normalizeEmail(command.email);
  if (ownerEmail !== null && normalized === ownerEmail) {
    if (command.action === "reject" || command.action === "revoke") {
      return {
        ok: false,
        error: {
          code: "OWNER_PROTECTED",
          message: "The App Owner cannot be rejected or revoked.",
          httpStatus: 403,
        },
      };
    }
    return {
      ok: false,
      error: {
        code: "OWNER_IMMUTABLE",
        message: "The App Owner is already permanently authorized.",
        httpStatus: 400,
      },
    };
  }

  if (command.action === "preApprove" || command.action === "approve") {
    return {
      ok: true,
      value: {
        email: normalized,
        status: "approved",
        uid: existing?.uid ?? null,
        displayName: existing?.displayName ?? null,
        createdAt: existing?.createdAt ?? nowIso,
        requestedAt: existing?.requestedAt ?? nowIso,
        updatedAt: nowIso,
        decidedAt: nowIso,
        decidedBy: ownerEmail,
      },
    };
  }

  if (!existing) {
    return {
      ok: false,
      error: {
        code: "REQUEST_NOT_FOUND",
        message: `No access record found for ${normalized}.`,
        httpStatus: 404,
      },
    };
  }

  if (command.action === "reject") {
    if (existing.status === "approved") {
      return {
        ok: false,
        error: {
          code: "INVALID_TRANSITION",
          message: "Approved users cannot be rejected; revoke access instead.",
          httpStatus: 400,
        },
      };
    }
    return {
      ok: true,
      value: {
        ...existing,
        status: "rejected",
        updatedAt: nowIso,
        decidedAt: nowIso,
        decidedBy: ownerEmail,
      },
    };
  }

  // revoke
  if (existing.status !== "approved" && existing.status !== "revoked") {
    return {
      ok: false,
      error: {
        code: "INVALID_TRANSITION",
        message: "Only approved users can be revoked.",
        httpStatus: 400,
      },
    };
  }

  return {
    ok: true,
    value: {
      ...existing,
      status: "revoked",
      updatedAt: nowIso,
      decidedAt: nowIso,
      decidedBy: ownerEmail,
    },
  };
}

export function sortAccessRequests(records: AccessRequestRecord[]): AccessRequestRecord[] {
  return [...records].sort((a, b) => {
    const orderDiff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
    if (orderDiff !== 0) return orderDiff;
    const updatedDiff = b.updatedAt.localeCompare(a.updatedAt);
    if (updatedDiff !== 0) return updatedDiff;
    return a.email.localeCompare(b.email);
  });
}
