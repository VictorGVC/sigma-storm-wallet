import { getAuthVerifier, getPortfolioService } from "@/adapters/container";
import { NextResponse } from "next/server";

export async function GET(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const { uid } = await params;
  const targetUid = decodeURIComponent(uid);
  if (user.uid !== targetUid) {
    return NextResponse.json(
      { error: "Forbidden: cannot access another user's portfolio.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const view = await getPortfolioService().getPortfolioView(targetUid);
  return NextResponse.json(view);
}
