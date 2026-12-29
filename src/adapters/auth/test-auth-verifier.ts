import type { AuthenticatedUser, AuthVerifier } from "@/application/ports";

export const TEST_AUTH_COOKIE = "sigma_test_uid";
export const TEST_AUTH_HEADER = "x-test-uid";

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
    const headerUid = request.headers.get(TEST_AUTH_HEADER)?.trim();
    const cookieUid = readCookie(request.headers.get("cookie"), TEST_AUTH_COOKIE);
    const uid = headerUid || cookieUid;
    if (!uid) return null;
    return {
      uid,
      email: `${uid}@test.local`,
      displayName: uid,
    };
  }
}
