import type { AuthenticatedUser, AuthVerifier } from "@/application/ports";

export const TEST_AUTH_COOKIE = "sigma_test_uid";
export const TEST_AUTH_HEADER = "x-test-uid";
export const TEST_EMAIL_COOKIE = "sigma_test_email";
export const TEST_EMAIL_HEADER = "x-test-email";
export const TEST_EMAIL_VERIFIED_COOKIE = "sigma_test_email_verified";
export const TEST_EMAIL_VERIFIED_HEADER = "x-test-email-verified";
export const TEST_OWNER_EMAIL_HEADER = "x-test-owner-email";

function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) {
      const value = rest.join("=").trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

export class TestAuthVerifier implements AuthVerifier {
  async verifyRequest(request: Request): Promise<AuthenticatedUser | null> {
    if (process.env.AUTH_MODE !== "test") {
      return null;
    }
    const cookieHeader = request.headers.get("cookie");
    const headerUid = request.headers.get(TEST_AUTH_HEADER)?.trim();
    const cookieUid = readCookie(cookieHeader, TEST_AUTH_COOKIE);
    const uid = headerUid || cookieUid;
    if (!uid) return null;

    const headerEmail = request.headers.get(TEST_EMAIL_HEADER)?.trim();
    const cookieEmail = readCookie(cookieHeader, TEST_EMAIL_COOKIE)?.trim();
    const email = headerEmail || cookieEmail || (uid.includes("@") ? uid : `${uid}@test.local`);

    const headerVerified = request.headers.get(TEST_EMAIL_VERIFIED_HEADER)?.trim();
    const cookieVerified = readCookie(cookieHeader, TEST_EMAIL_VERIFIED_COOKIE)?.trim();
    const rawVerified = headerVerified || cookieVerified || null;
    const emailVerified = rawVerified?.toLowerCase() !== "false";

    return {
      uid,
      email,
      displayName: uid,
      emailVerified,
    };
  }
}
