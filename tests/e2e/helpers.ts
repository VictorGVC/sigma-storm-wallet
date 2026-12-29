import type { APIRequestContext, Page, TestInfo } from "@playwright/test";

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

export async function resetUser(request: APIRequestContext, uid: string): Promise<void> {
  const res = await request.post("/api/test/reset", {
    data: { uid },
  });
  if (!res.ok()) {
    throw new Error(`Failed to reset user ${uid}: ${res.status()} ${await res.text()}`);
  }
}

export async function signInAs(page: Page, uid: string): Promise<void> {
  await page.goto("/");
  await page.getByTestId("signin-wall").waitFor({ state: "visible" });
  await page.getByTestId("test-uid-input").fill(uid);
  await page.getByTestId("test-signin-btn").click();
  await page.getByTestId("portfolio-workspace").waitFor({ state: "visible" });
}

export async function apiGetPortfolio(
  request: APIRequestContext,
  targetUid: string,
  callerUid?: string,
) {
  const headers: Record<string, string> = {};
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
) {
  return request.post(`/api/users/${encodeURIComponent(targetUid)}/portfolio/actions`, {
    headers: {
      "x-test-uid": callerUid,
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
