import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

export const TEST_OWNER_UID = "owner";
export const TEST_OWNER_EMAIL = "owner@test.local";

export function uniqueUid(testInfo: TestInfo, suffix = "user"): string {
  const safeTitle = testInfo.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return `${safeTitle}-${testInfo.workerIndex}-${suffix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export async function resetUser(
  request: APIRequestContext,
  uid: string,
  email?: string,
): Promise<void> {
  const res = await request.post("/api/test/reset", {
    data: { uid, email },
  });
  if (!res.ok()) {
    throw new Error(`Failed to reset user ${uid}: ${res.status()} ${await res.text()}`);
  }
}

export async function approveTestUser(request: APIRequestContext, email: string): Promise<void> {
  const res = await apiAdminAction(request, TEST_OWNER_UID, {
    action: "preApprove",
    email,
  });
  if (!res.ok()) {
    throw new Error(
      `Failed to pre-approve test user ${email}: ${res.status()} ${await res.text()}`,
    );
  }
}

export async function setupApprovedUser(
  request: APIRequestContext,
  uid: string,
  email?: string,
): Promise<void> {
  const resolvedEmail = email ?? (uid.includes("@") ? uid : `${uid}@test.local`);
  await resetUser(request, uid, resolvedEmail);
  await approveTestUser(request, resolvedEmail);
}

export async function signInViaTestForm(page: Page, uid: string): Promise<void> {
  await page.goto("/");
  await page.getByTestId("signin-wall").waitFor({ state: "visible" });
  await page.getByTestId("test-uid-input").fill(uid);
  await page.getByTestId("test-signin-btn").click();
}

export async function signInAs(page: Page, uid: string): Promise<void> {
  await signInViaTestForm(page, uid);
  await page.getByTestId("portfolio-workspace").waitFor({ state: "visible" });
}

export async function apiAuthMe(
  request: APIRequestContext,
  callerUid?: string,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.get("/api/auth/me", { headers });
}

export async function apiRequestAccessAgain(
  request: APIRequestContext,
  callerUid?: string,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.post("/api/access/request", { headers });
}

export async function apiAdminListAccess(
  request: APIRequestContext,
  callerUid?: string,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.get("/api/admin/access", { headers });
}

export async function apiAdminAction(
  request: APIRequestContext,
  callerUid: string | undefined,
  payload: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.post("/api/admin/access", {
    headers,
    data: payload,
  });
}

export async function apiGetPortfolio(
  request: APIRequestContext,
  targetUid: string,
  callerUid?: string,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.get(`/api/users/${encodeURIComponent(targetUid)}/portfolio`, { headers });
}

export async function apiAction(
  request: APIRequestContext,
  targetUid: string,
  action: Record<string, unknown>,
  callerUid: string = targetUid,
  extraHeaders: Record<string, string> = {},
) {
  return request.post(`/api/users/${encodeURIComponent(targetUid)}/portfolio/actions`, {
    headers: {
      "x-test-uid": callerUid,
      ...extraHeaders,
    },
    data: action,
  });
}

export async function mustAction(
  request: APIRequestContext,
  uid: string,
  action: Record<string, unknown>,
) {
  const res = await apiAction(request, uid, action, uid);
  const body = await res.json();
  if (!res.ok()) {
    throw new Error(
      `Action ${String(action.type)} failed (${res.status()}): ${JSON.stringify(body)}`,
    );
  }
  return body;
}

export async function apiRefreshMarketData(
  request: APIRequestContext,
  targetUid: string,
  callerUid?: string,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.post(`/api/users/${encodeURIComponent(targetUid)}/portfolio/refresh-market-data`, {
    headers,
  });
}

export async function apiPreviewB3Import(
  request: APIRequestContext,
  targetUid: string,
  file: { name: string; mimeType: string; buffer: Buffer },
  callerUid?: string,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.post(`/api/users/${encodeURIComponent(targetUid)}/portfolio/b3-import/preview`, {
    headers,
    multipart: {
      file,
    },
  });
}

export async function apiApplyB3Import(
  request: APIRequestContext,
  targetUid: string,
  payload: Record<string, unknown>,
  callerUid?: string,
  extraHeaders: Record<string, string> = {},
) {
  const headers: Record<string, string> = { ...extraHeaders };
  if (callerUid) {
    headers["x-test-uid"] = callerUid;
  }
  return request.post(`/api/users/${encodeURIComponent(targetUid)}/portfolio/b3-import/apply`, {
    headers,
    data: payload,
  });
}

export interface StubQuoteResponse {
  value?: number;
  error?: string;
}

export interface StubMarketDataConfig {
  quotes?: Record<string, number | StubQuoteResponse>;
  fxRates?: Record<string, number | StubQuoteResponse>;
  capabilities?: {
    brapi?: boolean;
    finnhub?: boolean;
    frankfurter?: boolean;
  };
}

export interface StubCallLogEntry {
  at: string;
  tickers: Array<{ ticker: string; querySymbol: string; currency: string; provider: string }>;
  fxPairs: Array<{ pair: string; fromCurrency: string; toCurrency: string; provider: string }>;
}

export async function configureStubMarketData(
  request: APIRequestContext,
  uid: string,
  config: StubMarketDataConfig,
): Promise<void> {
  const res = await request.post("/api/test/market-data", {
    data: {
      action: "configure",
      uid,
      ...config,
    },
  });
  if (!res.ok()) {
    throw new Error(
      `Failed to configure stub market data for ${uid}: ${res.status()} ${await res.text()}`,
    );
  }
}

export async function getStubMarketDataCalls(
  request: APIRequestContext,
  uid: string,
): Promise<StubCallLogEntry[]> {
  const res = await request.post("/api/test/market-data", {
    data: {
      action: "calls",
      uid,
    },
  });
  if (!res.ok()) {
    throw new Error(
      `Failed to fetch stub market data calls for ${uid}: ${res.status()} ${await res.text()}`,
    );
  }
  const body = (await res.json()) as { calls: StubCallLogEntry[] };
  return body.calls;
}

export async function resetStubMarketDataCalls(
  request: APIRequestContext,
  uid: string,
): Promise<void> {
  const res = await request.post("/api/test/market-data", {
    data: {
      action: "resetCalls",
      uid,
    },
  });
  if (!res.ok()) {
    throw new Error(
      `Failed to reset stub market data calls for ${uid}: ${res.status()} ${await res.text()}`,
    );
  }
}

export async function createSingleBucketPath(
  request: APIRequestContext,
  uid: string,
  input: {
    regionName: string;
    currency: string;
    regionMeta?: number;
    assetClassName?: string;
    bucketName?: string;
  },
): Promise<{ regionId: string; assetClassId: string; bucketId: string }> {
  const r = await mustAction(request, uid, {
    type: "createRegion",
    name: input.regionName,
    currency: input.currency,
    metaPercent: input.regionMeta ?? 100,
  });
  const region = r.portfolio.regions.find(
    (item: { name: string }) => item.name === input.regionName,
  );
  const acName = input.assetClassName ?? "Core";
  const acRes = await mustAction(request, uid, {
    type: "createAssetClass",
    regionId: region.id,
    name: acName,
    metaPercent: 100,
  });
  const updatedRegion = acRes.portfolio.regions.find(
    (item: { id: string }) => item.id === region.id,
  );
  const assetClass = updatedRegion.assetClasses.find(
    (item: { name: string }) => item.name === acName,
  );
  const sbName = input.bucketName ?? "Core Bucket";
  const sbRes = await mustAction(request, uid, {
    type: "createStrategyBucket",
    regionId: region.id,
    assetClassId: assetClass.id,
    name: sbName,
    metaPercent: 100,
  });
  const sbRegion = sbRes.portfolio.regions.find((item: { id: string }) => item.id === region.id);
  const sbClass = sbRegion.assetClasses.find((item: { id: string }) => item.id === assetClass.id);
  const bucket = sbClass.strategyBuckets.find((item: { name: string }) => item.name === sbName);
  return {
    regionId: region.id,
    assetClassId: assetClass.id,
    bucketId: bucket.id,
  };
}

export function nodeLocator(
  page: Page,
  kind: "region" | "assetClass" | "strategyBucket" | "asset",
  name: string,
) {
  return page.locator(`[data-node-kind="${kind}"][data-node-name="${name}"]`);
}
