import { expect, test } from "@playwright/test";
import {
  apiAction,
  apiGetPortfolio,
  mustAction,
  nodeLocator,
  resetUser,
  signInAs,
  uniqueUid,
} from "./helpers";

test(
  "FLOW-001/A1 - unauthenticated visitor sees sign-in wall and API rejects access",
  { tag: ["@FLOW-001/A1"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "anon-target");

    await page.goto("/");
    await expect(page.getByTestId("signin-wall")).toBeVisible();
    await expect(page.getByRole("button", { name: /sign in with google/i })).toBeVisible();
    await expect(page.getByTestId("portfolio-workspace")).toHaveCount(0);

    const getRes = await apiGetPortfolio(request, uid);
    expect(getRes.status()).toBe(401);

    const postRes = await request.post(`/api/users/${encodeURIComponent(uid)}/portfolio/actions`, {
      data: { type: "createRegion", name: "Brasil", currency: "BRL", metaPercent: 100 },
    });
    expect(postRes.status()).toBe(401);
  },
);

test(
  "FLOW-001/A5 - signed-in user cannot read or modify another user portfolio",
  { tag: ["@FLOW-001/A5"] },
  async ({ page, request }, testInfo) => {
    const userA = uniqueUid(testInfo, "user-a");
    const userB = uniqueUid(testInfo, "user-b");
    await resetUser(request, userA);
    await resetUser(request, userB);

    await mustAction(request, userA, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 100,
    });

    // User B is denied reading or mutating User A's portfolio via API
    const readOther = await apiGetPortfolio(request, userA, userB);
    expect(readOther.status()).toBe(403);

    const writeOther = await apiAction(
      request,
      userA,
      { type: "createRegion", name: "Invader", currency: "USD", metaPercent: 50 },
      userB,
    );
    expect(writeOther.status()).toBe(403);

    // User A's portfolio remains untouched
    const readOwnA = await apiGetPortfolio(request, userA, userA);
    expect(readOwnA.status()).toBe(200);
    const bodyA = await readOwnA.json();
    expect(bodyA.portfolio.regions.map((r: { name: string }) => r.name)).toEqual(["Brasil"]);

    // User B's UI shows only User B's empty portfolio
    await signInAs(page, userB);
    await expect(page.getByTestId("empty-portfolio")).toBeVisible();
    await expect(nodeLocator(page, "region", "Brasil")).toHaveCount(0);
  },
);
