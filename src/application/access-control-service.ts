import {
  applyOwnerAdminAction,
  applyUserReRequest,
  createPendingAccessRequest,
  evaluateUserAccess,
  isValidEmail,
  linkAccessIdentity,
  normalizeEmail,
  sortAccessRequests,
  type AccessAdminAction,
  type AccessRequestRecord,
  type AccessResult,
  type SessionAccessStatus,
} from "@/domain/access-control";
import type { AccessRequestRepository, AuthenticatedUser } from "./ports";

export interface SessionAccess {
  status: SessionAccessStatus;
  isOwner: boolean;
  canAccessPortfolio: boolean;
}

function ownerRequiredError() {
  return {
    code: "OWNER_REQUIRED" as const,
    message: "Forbidden: App Owner privileges are required.",
    httpStatus: 403 as const,
  };
}

export class AccessControlService {
  constructor(private readonly repository: AccessRequestRepository) {}

  async bootstrapSession(
    user: AuthenticatedUser,
    ownerEmail: string | null,
  ): Promise<SessionAccess> {
    const existing =
      user.email && user.emailVerified && isValidEmail(user.email)
        ? await this.repository.getByEmail(normalizeEmail(user.email))
        : null;

    const decision = evaluateUserAccess(user, existing, ownerEmail);
    const nowIso = new Date().toISOString();

    if (decision.shouldCreatePending) {
      await this.repository.save(createPendingAccessRequest(user, nowIso));
    } else if (existing && decision.shouldLinkIdentity) {
      await this.repository.save(linkAccessIdentity(existing, user, nowIso));
    }

    return {
      status: decision.status,
      isOwner: decision.isOwner,
      canAccessPortfolio: decision.canAccessPortfolio,
    };
  }

  async checkPortfolioAccess(
    user: AuthenticatedUser,
    ownerEmail: string | null,
  ): Promise<SessionAccess> {
    const existing =
      user.email && user.emailVerified && isValidEmail(user.email)
        ? await this.repository.getByEmail(normalizeEmail(user.email))
        : null;

    const decision = evaluateUserAccess(user, existing, ownerEmail);
    return {
      status: decision.status,
      isOwner: decision.isOwner,
      canAccessPortfolio: decision.canAccessPortfolio,
    };
  }

  async requestAccessAgain(
    user: AuthenticatedUser,
    ownerEmail: string | null,
  ): Promise<AccessResult<SessionAccess>> {
    const existing =
      user.email && user.emailVerified && isValidEmail(user.email)
        ? await this.repository.getByEmail(normalizeEmail(user.email))
        : null;

    const result = applyUserReRequest(user, existing, ownerEmail);
    if (!result.ok) {
      return result;
    }

    if (result.value.changed && result.value.record) {
      await this.repository.save(result.value.record);
    }

    if (result.value.isOwner) {
      return {
        ok: true,
        value: { status: "approved", isOwner: true, canAccessPortfolio: true },
      };
    }

    const status = result.value.record?.status ?? "pending";
    return {
      ok: true,
      value: {
        status,
        isOwner: false,
        canAccessPortfolio: status === "approved",
      },
    };
  }

  async listAccessRequests(
    ownerUser: AuthenticatedUser,
    ownerEmail: string | null,
  ): Promise<AccessResult<{ ownerEmail: string; requests: AccessRequestRecord[] }>> {
    const access = await this.checkPortfolioAccess(ownerUser, ownerEmail);
    if (!access.isOwner || !ownerEmail) {
      return { ok: false, error: ownerRequiredError() };
    }
    const all = await this.repository.listAll();
    return {
      ok: true,
      value: {
        ownerEmail,
        requests: sortAccessRequests(all),
      },
    };
  }

  async executeAdminAction(
    ownerUser: AuthenticatedUser,
    ownerEmail: string | null,
    command: AccessAdminAction,
  ): Promise<AccessResult<{ request: AccessRequestRecord; requests: AccessRequestRecord[] }>> {
    const access = await this.checkPortfolioAccess(ownerUser, ownerEmail);
    if (!access.isOwner || !ownerEmail) {
      return { ok: false, error: ownerRequiredError() };
    }

    const existing =
      command.email && isValidEmail(command.email)
        ? await this.repository.getByEmail(normalizeEmail(command.email))
        : null;

    const result = applyOwnerAdminAction(command, existing, ownerEmail);
    if (!result.ok) {
      return result;
    }

    await this.repository.save(result.value);
    const all = await this.repository.listAll();
    return {
      ok: true,
      value: {
        request: result.value,
        requests: sortAccessRequests(all),
      },
    };
  }
}
