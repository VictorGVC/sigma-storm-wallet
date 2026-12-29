import { TEST_AUTH_COOKIE } from "@/adapters/auth/test-auth-verifier";
import { isTestAuthEnabled } from "@/adapters/container";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  if (!isTestAuthEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: { uid?: unknown } = {};
  try {
    body = (await request.json()) as { uid?: unknown };
  } catch {
    body = {};
  }

  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  if (!uid) {
    const res = NextResponse.json({ user: null });
    res.cookies.delete(TEST_AUTH_COOKIE);
    return res;
  }

  const res = NextResponse.json({
    user: {
      uid,
      email: `${uid}@test.local`,
      displayName: uid,
    },
  });
  res.cookies.set(TEST_AUTH_COOKIE, uid, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  return res;
}
