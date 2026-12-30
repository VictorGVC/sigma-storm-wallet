import {
  getAccessRequestRepository,
  getPortfolioRepository,
  getStubMarketDataProvider,
  isMemoryStorageEnabled,
  isStubMarketDataEnabled,
} from "@/adapters/container";
import { normalizeEmail } from "@/domain/access-control";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  if (!isMemoryStorageEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: { uid?: unknown; email?: unknown } = {};
  try {
    body = (await request.json()) as { uid?: unknown; email?: unknown };
  } catch {
    body = {};
  }

  const portfolioRepo = getPortfolioRepository();
  const accessRepo = getAccessRequestRepository();
  const stubMarketData = isStubMarketDataEnabled() ? getStubMarketDataProvider() : null;
  const uid = typeof body.uid === "string" && body.uid.trim() ? body.uid.trim() : undefined;
  const email =
    typeof body.email === "string" && body.email.trim() ? normalizeEmail(body.email) : undefined;

  if (!uid && !email) {
    await portfolioRepo.reset?.();
    await accessRepo.reset?.();
    stubMarketData?.reset();
    return NextResponse.json({ status: "reset", uid: "all", email: "all" });
  }

  if (uid) {
    await portfolioRepo.reset?.(uid);
    stubMarketData?.reset(uid);
  }
  if (email) {
    await accessRepo.reset?.(email);
  } else if (uid) {
    const derivedEmail = normalizeEmail(uid.includes("@") ? uid : `${uid}@test.local`);
    await accessRepo.reset?.(derivedEmail);
  }

  return NextResponse.json({ status: "reset", uid: uid ?? null, email: email ?? null });
}
