import { expect, test } from "@playwright/test";
import {
  apiAction,
  apiAdminAction,
  apiGetPortfolio,
  mustAction,
  nodeLocator,
  resetUser,
  setupApprovedUser,
  signInAs,
  signInViaTestForm,
  TEST_OWNER_UID,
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
  "FLOW-001/A5 - signed-in user and App Owner cannot read or modify another user portfolio",
  { tag: ["@FLOW-001/A5"] },
  async ({ page, request }, testInfo) => {
    const userA = uniqueUid(testInfo, "user-a");
    const userB = uniqueUid(testInfo, "user-b");
    await setupApprovedUser(request, userA);
    await setupApprovedUser(request, userB);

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

    // App Owner is also denied reading or mutating User A's portfolio via API
    const ownerReadOther = await apiGetPortfolio(request, userA, TEST_OWNER_UID);
    expect(ownerReadOther.status()).toBe(403);

    const ownerWriteOther = await apiAction(
      request,
      userA,
      { type: "createRegion", name: "OwnerInvader", currency: "USD", metaPercent: 50 },
      TEST_OWNER_UID,
    );
    expect(ownerWriteOther.status()).toBe(403);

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

test(
  "FLOW-001/A6 - authenticated unapproved user is blocked with 403 and sees access-status screen",
  { tag: ["@FLOW-001/A6"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "unapproved");
    const email = `${uid}@test.local`;
    await resetUser(request, uid, email);

    // Pending state on first sign-in
    await signInViaTestForm(page, uid);
    await expect(page.getByTestId("access-pending-view")).toBeVisible();
    await expect(page.getByTestId("access-pending-view")).toContainText(/pending approval/i);
    await expect(page.getByTestId("access-status-email")).toContainText(email);
    await expect(page.getByTestId("signout-btn")).toBeVisible();
    await expect(page.getByTestId("portfolio-workspace")).toHaveCount(0);

    expect((await apiGetPortfolio(request, uid, uid)).status()).toBe(403);
    expect(
      (
        await apiAction(request, uid, {
          type: "createRegion",
          name: "Blocked",
          currency: "BRL",
          metaPercent: 100,
        })
      ).status(),
    ).toBe(403);

    // Rejected state
    const rejectRes = await apiAdminAction(request, TEST_OWNER_UID, { action: "reject", email });
    expect(rejectRes.status()).toBe(200);

    await page.reload();
    await expect(page.getByTestId("access-denied-view")).toBeVisible();
    await expect(page.getByTestId("request-access-again-btn")).toBeVisible();
    await expect(page.getByTestId("signout-btn")).toBeVisible();
    await expect(page.getByTestId("portfolio-workspace")).toHaveCount(0);
    expect((await apiGetPortfolio(request, uid, uid)).status()).toBe(403);

    // Revoked state
    expect(
      (await apiAdminAction(request, TEST_OWNER_UID, { action: "approve", email })).status(),
    ).toBe(200);
    expect(
      (await apiAdminAction(request, TEST_OWNER_UID, { action: "revoke", email })).status(),
    ).toBe(200);

    await page.reload();
    await expect(page.getByTestId("access-denied-view")).toBeVisible();
    await expect(page.getByTestId("request-access-again-btn")).toBeVisible();
    await expect(page.getByTestId("signout-btn")).toBeVisible();
    await expect(page.getByTestId("portfolio-workspace")).toHaveCount(0);
    expect((await apiGetPortfolio(request, uid, uid)).status()).toBe(403);

    // Sign out returns to sign-in wall
    await page.getByTestId("signout-btn").click();
    await expect(page.getByTestId("signin-wall")).toBeVisible();
  },
);
