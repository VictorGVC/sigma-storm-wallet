import { getStubMarketDataProvider, isStubMarketDataEnabled } from "@/adapters/container";
import type { StubMarketDataConfig } from "@/adapters/market-data/stub-market-data-provider";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  if (!isStubMarketDataEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: { action?: unknown; uid?: unknown } & StubMarketDataConfig = {};
  try {
    body = (await request.json()) as { action?: unknown; uid?: unknown } & StubMarketDataConfig;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const stub = getStubMarketDataProvider();
  const action = typeof body.action === "string" ? body.action : "";
  const uid = typeof body.uid === "string" && body.uid.trim() ? body.uid.trim() : "";

  if (action === "reset") {
    stub.reset(uid || undefined);
    return NextResponse.json({ status: "reset", uid: uid || "all" });
  }

  if (!uid) {
    return NextResponse.json({ error: "uid is required." }, { status: 400 });
  }

  if (action === "configure") {
    stub.configureForUser(uid, {
      quotes: body.quotes,
      fxRates: body.fxRates,
      capabilities: body.capabilities,
    });
    return NextResponse.json({ status: "configured", uid });
  }

  if (action === "calls") {
    return NextResponse.json({ calls: stub.getCallLog(uid) });
  }

  if (action === "resetCalls") {
    stub.resetCalls(uid);
    return NextResponse.json({ status: "calls_reset", uid });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
