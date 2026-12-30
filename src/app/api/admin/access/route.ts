import {
  getAccessControlService,
  getAuthVerifier,
  resolveOwnerEmailForRequest,
} from "@/adapters/container";
import type { AccessAdminActionType } from "@/domain/access-control";
import { NextResponse } from "next/server";

const ALLOWED_ACTIONS = new Set<AccessAdminActionType>([
  "preApprove",
  "approve",
  "reject",
  "revoke",
]);

export async function GET(request: Request) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }
  const ownerEmail = resolveOwnerEmailForRequest(request);
  const result = await getAccessControlService().listAccessRequests(user, ownerEmail);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.message, code: result.error.code },
      { status: result.error.httpStatus },
    );
  }
  return NextResponse.json(result.value);
}

export async function POST(request: Request) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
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

  if (
    !body ||
    typeof body !== "object" ||
    typeof (body as { action?: unknown }).action !== "string" ||
    !ALLOWED_ACTIONS.has((body as { action: string }).action as AccessAdminActionType) ||
    typeof (body as { email?: unknown }).email !== "string"
  ) {
    return NextResponse.json(
      { error: "Payload must include a valid action and email string.", code: "INVALID_ACTION" },
      { status: 400 },
    );
  }

  const ownerEmail = resolveOwnerEmailForRequest(request);
  const result = await getAccessControlService().executeAdminAction(user, ownerEmail, {
    action: (body as { action: AccessAdminActionType }).action,
    email: (body as { email: string }).email,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.message, code: result.error.code },
      { status: result.error.httpStatus },
    );
  }

  return NextResponse.json(result.value);
}
