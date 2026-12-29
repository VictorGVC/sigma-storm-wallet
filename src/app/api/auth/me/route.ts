import { getAuthVerifier } from "@/adapters/container";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  return NextResponse.json({ user });
}
