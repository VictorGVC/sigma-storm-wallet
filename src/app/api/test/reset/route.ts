import { getPortfolioRepository, isMemoryStorageEnabled } from "@/adapters/container";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  if (!isMemoryStorageEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: { uid?: unknown } = {};
  try {
    body = (await request.json()) as { uid?: unknown };
  } catch {
    body = {};
  }

  const repo = getPortfolioRepository();
  const uid = typeof body.uid === "string" && body.uid.trim() ? body.uid.trim() : undefined;
  await repo.reset?.(uid);
  return NextResponse.json({ status: "reset", uid: uid ?? "all" });
}
