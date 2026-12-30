import {
  getAccessControlService,
  getAuthVerifier,
  resolveOwnerEmailForRequest,
} from "@/adapters/container";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }
  const ownerEmail = resolveOwnerEmailForRequest(request);
  const result = await getAccessControlService().requestAccessAgain(user, ownerEmail);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error.message, code: result.error.code },
      { status: result.error.httpStatus },
    );
  }
  return NextResponse.json({ user, access: result.value });
}
