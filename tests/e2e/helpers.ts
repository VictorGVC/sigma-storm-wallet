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

export function nodeLocator(
  page: Page,
  kind: "region" | "assetClass" | "strategyBucket" | "asset",
  name: string,
) {
  return page.locator(`[data-node-kind="${kind}"][data-node-name="${name}"]`);
}
