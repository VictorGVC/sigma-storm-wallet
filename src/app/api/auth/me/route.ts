import {
  getAccessControlService,
  getAuthVerifier,
  resolveOwnerEmailForRequest,
} from "@/adapters/container";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  const ownerEmail = resolveOwnerEmailForRequest(request);
  const access = await getAccessControlService().bootstrapSession(user, ownerEmail);
  return NextResponse.json({ user, access });
}
