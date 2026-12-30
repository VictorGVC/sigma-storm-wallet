import {
  TEST_AUTH_COOKIE,
  TEST_EMAIL_COOKIE,
  TEST_EMAIL_VERIFIED_COOKIE,
} from "@/adapters/auth/test-auth-verifier";
import { isTestAuthEnabled } from "@/adapters/container";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  if (!isTestAuthEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: { uid?: unknown; email?: unknown; emailVerified?: unknown } = {};
  try {
    body = (await request.json()) as {
      uid?: unknown;
      email?: unknown;
      emailVerified?: unknown;
    };
  } catch {
    body = {};
  }

  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  if (!uid) {
    const res = NextResponse.json({ user: null });
    res.cookies.delete(TEST_AUTH_COOKIE);
    res.cookies.delete(TEST_EMAIL_COOKIE);
    res.cookies.delete(TEST_EMAIL_VERIFIED_COOKIE);
    return res;
  }

  const email =
    typeof body.email === "string" && body.email.trim()
      ? body.email.trim()
      : uid.includes("@")
        ? uid
        : `${uid}@test.local`;
  const emailVerified = body.emailVerified === false ? false : true;

  const res = NextResponse.json({
    user: {
      uid,
      email,
      displayName: uid,
      emailVerified,
    },
  });
  res.cookies.set(TEST_AUTH_COOKIE, uid, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  res.cookies.set(TEST_EMAIL_COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  res.cookies.set(TEST_EMAIL_VERIFIED_COOKIE, String(emailVerified), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
  return res;
}
