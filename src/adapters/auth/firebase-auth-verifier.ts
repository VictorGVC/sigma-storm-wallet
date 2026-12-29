import type { AuthenticatedUser, AuthVerifier } from "@/application/ports";
import { getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  return initializeApp(projectId ? { projectId } : undefined);
}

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
      };
    } catch {
      return null;
    }
  }
}
