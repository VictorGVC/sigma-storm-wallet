import {
  getAccessControlService,
  getAuthVerifier,
  getPortfolioService,
  resolveNowForRequest,
  resolveOwnerEmailForRequest,
} from "@/adapters/container";
import type { PortfolioAction } from "@/domain/portfolio";
import { NextResponse } from "next/server";

export async function POST(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const ownerEmail = resolveOwnerEmailForRequest(request);
  const access = await getAccessControlService().checkPortfolioAccess(user, ownerEmail);
  if (!access.canAccessPortfolio) {
    return NextResponse.json(
      {
        error:
          access.status === "unverified_email"
            ? "A verified Google email address is required."
            : "Access denied: account is not approved.",
        code: access.status === "unverified_email" ? "EMAIL_UNVERIFIED" : "ACCESS_DENIED",
        accessStatus: access.status,
      },
      { status: 403 },
    );
  }

  const { uid } = await params;
  const targetUid = decodeURIComponent(uid);
  if (user.uid !== targetUid) {
    return NextResponse.json(
      { error: "Forbidden: cannot modify another user's portfolio.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload.", code: "INVALID_JSON" },
      { status: 400 },
    );
  }

  if (!body || typeof body !== "object" || typeof (body as { type?: unknown }).type !== "string") {
    return NextResponse.json(
      { error: "Action payload must include a string type.", code: "INVALID_ACTION" },
      { status: 400 },
    );
  }

  const result = await getPortfolioService().applyAction(targetUid, body as PortfolioAction, {
    isOwner: access.isOwner,
    now: resolveNowForRequest(request),
  });
  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error.message,
        code: result.error.code,
        field: result.error.field,
      },
      { status: 400 },
    );
  }

  return NextResponse.json(result.value);
}
