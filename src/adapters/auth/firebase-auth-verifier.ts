import { getAdminApp } from "@/adapters/firestore/admin-app";
import type { AuthenticatedUser, AuthVerifier } from "@/application/ports";
import { getAuth } from "firebase-admin/auth";

export class FirebaseAuthVerifier implements AuthVerifier {
  async verifyRequest(request: Request): Promise<AuthenticatedUser | null> {
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return null;
    }
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) return null;
    try {
      const decoded = await getAuth(getAdminApp()).verifyIdToken(token);
      return {
        uid: decoded.uid,
        email: decoded.email ?? null,
        displayName: decoded.name ?? decoded.email ?? decoded.uid,
        emailVerified: Boolean(decoded.email_verified),
      };
    } catch {
      return null;
    }
  }
}
