import { expect, test } from "@playwright/test";
import {
  apiAction,
  apiAdminAction,
  apiAdminListAccess,
  apiAuthMe,
  apiGetPortfolio,
  apiRequestAccessAgain,
  mustAction,
  nodeLocator,
  resetUser,
  setupApprovedUser,
  signInAs,
  signInViaTestForm,
  TEST_OWNER_EMAIL,
  TEST_OWNER_UID,
  uniqueUid,
} from "./helpers";

test(
  "FLOW-002/M - first-time unapproved user auto-requests access, App Owner approves, user enters portfolio",
  { tag: ["@FLOW-002/M", "@RULE-004/E1", "@RULE-004/E2"] },
  async ({ browser, request }, testInfo) => {
    const newUserUid = uniqueUid(testInfo, "newuser");
    const newUserEmail = `${newUserUid}@test.local`;
    const otherUid = uniqueUid(testInfo, "other");
    await resetUser(request, newUserUid, newUserEmail);
    await setupApprovedUser(request, otherUid);

    const userContext = await browser.newContext();
    const userPage = await userContext.newPage();
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();

    try {
      // RULE-004/E1: First unapproved sign-in auto-creates pending request and blocks portfolio APIs
      await signInViaTestForm(userPage, newUserUid);
      await expect(userPage.getByTestId("access-pending-view")).toBeVisible();
      await expect(userPage.getByTestId("access-pending-view")).toContainText(/pending approval/i);
      await expect(userPage.getByTestId("access-status-email")).toContainText(newUserEmail);
      await expect(userPage.getByTestId("refresh-access-status-btn")).toBeVisible();
      await expect(userPage.getByTestId("signout-btn")).toBeVisible();
      await expect(userPage.getByTestId("portfolio-workspace")).toHaveCount(0);

      expect((await apiGetPortfolio(request, newUserUid, newUserUid)).status()).toBe(403);
      expect(
        (
          await apiAction(request, newUserUid, {
            type: "createRegion",
            name: "Blocked",
            currency: "BRL",
            metaPercent: 100,
          })
        ).status(),
      ).toBe(403);

      // App Owner signs in and approves the pending request in Access Management panel
      await signInAs(ownerPage, TEST_OWNER_UID);
      await ownerPage.getByTestId("open-access-management-btn").click();
      const panel = ownerPage.getByTestId("access-management-panel");
      await expect(panel).toBeVisible();

      const row = ownerPage.getByTestId(`access-row-${newUserEmail}`);
      await expect(row).toBeVisible();
      await expect(row).toHaveAttribute("data-access-status", "pending");
      await row.getByTestId("approve-btn").click();
      await expect(row).toHaveAttribute("data-access-status", "approved");

      // RULE-004/E2: Approved user refreshes status, enters own portfolio, still denied other user's portfolio
      await userPage.getByTestId("refresh-access-status-btn").click();
      await expect(userPage.getByTestId("portfolio-workspace")).toBeVisible();
      await expect(userPage.getByTestId("empty-portfolio")).toBeVisible();

      const ownGet = await apiGetPortfolio(request, newUserUid, newUserUid);
      expect(ownGet.status()).toBe(200);
      const ownMutate = await apiAction(request, newUserUid, {
        type: "createRegion",
        name: "Brasil",
        currency: "BRL",
        metaPercent: 100,
      });
      expect(ownMutate.status()).toBe(200);

      const otherGet = await apiGetPortfolio(request, otherUid, newUserUid);
      expect(otherGet.status()).toBe(403);
    } finally {
      await userContext.close();
      await ownerContext.close();
    }
  },
);

test(
  "FLOW-002/A1 - App Owner pre-approves mixed-case email and user enters immediately on first sign-in",
  { tag: ["@FLOW-002/A1", "@RULE-004/E3"] },
  async ({ browser, request }, testInfo) => {
    const suffix = uniqueUid(testInfo, "alice");
    const mixedCaseEmail = `Alice.${suffix}@Example.com`;
    const normalizedEmail = mixedCaseEmail.toLowerCase();
    await resetUser(request, normalizedEmail, normalizedEmail);

    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();
    const aliceContext = await browser.newContext();
    const alicePage = await aliceContext.newPage();

    try {
      await signInAs(ownerPage, TEST_OWNER_UID);
      await ownerPage.getByTestId("open-access-management-btn").click();
      await ownerPage.getByTestId("preapprove-email-input").fill(mixedCaseEmail);
      await ownerPage.getByTestId("preapprove-submit-btn").click();

      const row = ownerPage.getByTestId(`access-row-${normalizedEmail}`);
      await expect(row).toBeVisible();
      await expect(row).toHaveAttribute("data-access-status", "approved");

      // Alice signs in for the first time using her normalized email as test UID
      await signInViaTestForm(alicePage, normalizedEmail);
      await expect(alicePage.getByTestId("portfolio-workspace")).toBeVisible();
      await expect(alicePage.getByTestId("access-pending-view")).toHaveCount(0);

      const ownGet = await apiGetPortfolio(request, normalizedEmail, normalizedEmail);
      expect(ownGet.status()).toBe(200);
    } finally {
      await ownerContext.close();
      await aliceContext.close();
    }
  },
);

test(
  "FLOW-002/A2 - rejecting pending user shows Access denied and allows re-requesting access",
  { tag: ["@FLOW-002/A2", "@RULE-004/E4"] },
  async ({ browser, request }, testInfo) => {
    const bobUid = uniqueUid(testInfo, "bob");
    const bobEmail = `${bobUid}@test.local`;
    await resetUser(request, bobUid, bobEmail);

    const bobContext = await browser.newContext();
    const bobPage = await bobContext.newPage();
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();

    try {
      await signInViaTestForm(bobPage, bobUid);
      await expect(bobPage.getByTestId("access-pending-view")).toBeVisible();

      await signInAs(ownerPage, TEST_OWNER_UID);
      await ownerPage.getByTestId("open-access-management-btn").click();
      const row = ownerPage.getByTestId(`access-row-${bobEmail}`);
      await expect(row).toHaveAttribute("data-access-status", "pending");
      await row.getByTestId("reject-btn").click();
      await expect(row).toHaveAttribute("data-access-status", "rejected");

      // Bob is denied portfolio access and sees Access denied with Request access again + Sign out
      expect((await apiGetPortfolio(request, bobUid, bobUid)).status()).toBe(403);
      await bobPage.reload();
      await expect(bobPage.getByTestId("access-denied-view")).toBeVisible();
      await expect(bobPage.getByTestId("access-denied-view")).toContainText(/access denied/i);
      await expect(bobPage.getByTestId("request-access-again-btn")).toBeVisible();
      await expect(bobPage.getByTestId("signout-btn")).toBeVisible();

      // Clicking Request access again transitions Bob back to pending
      await bobPage.getByTestId("request-access-again-btn").click();
      await expect(bobPage.getByTestId("access-pending-view")).toBeVisible();
      await expect(bobPage.getByTestId("access-pending-view")).toContainText(/pending approval/i);

      await ownerPage.getByTestId("refresh-access-list-btn").click();
      await expect(row).toHaveAttribute("data-access-status", "pending");
    } finally {
      await bobContext.close();
      await ownerContext.close();
    }
  },
);

test(
  "FLOW-002/A3 - revoking Approved User blocks immediately while preserving saved Portfolio for re-approval",
  { tag: ["@FLOW-002/A3", "@RULE-004/E5"] },
  async ({ browser, request }, testInfo) => {
    const carolUid = uniqueUid(testInfo, "carol");
    const carolEmail = `${carolUid}@test.local`;
    await setupApprovedUser(request, carolUid, carolEmail);

    await mustAction(request, carolUid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 100,
    });

    const carolContext = await browser.newContext();
    const carolPage = await carolContext.newPage();
    const ownerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();

    try {
      await signInAs(carolPage, carolUid);
      await expect(nodeLocator(carolPage, "region", "Brasil")).toBeVisible();

      // Owner revokes Carol
      await signInAs(ownerPage, TEST_OWNER_UID);
      await ownerPage.getByTestId("open-access-management-btn").click();
      const row = ownerPage.getByTestId(`access-row-${carolEmail}`);
      await expect(row).toHaveAttribute("data-access-status", "approved");
      await row.getByTestId("revoke-btn").click();
      await expect(row).toHaveAttribute("data-access-status", "revoked");

      // Immediate 403 on API and live fallback to Access denied on mid-session action
      expect((await apiGetPortfolio(request, carolUid, carolUid)).status()).toBe(403);
      await carolPage.getByTestId("add-region-name").fill("Blocked");
      await carolPage.getByTestId("add-region-currency").fill("USD");
      await carolPage.getByTestId("add-region-meta").fill("10");
      await carolPage.getByTestId("add-region-submit").click();
      await expect(carolPage.getByTestId("access-denied-view")).toBeVisible();
      await expect(carolPage.getByTestId("request-access-again-btn")).toBeVisible();
      await expect(carolPage.getByTestId("signout-btn")).toBeVisible();

      // Owner re-approves Carol; Region Brasil is still intact
      await row.getByTestId("approve-btn").click();
      await expect(row).toHaveAttribute("data-access-status", "approved");

      const readRestored = await apiGetPortfolio(request, carolUid, carolUid);
      expect(readRestored.status()).toBe(200);
      const restoredBody = await readRestored.json();
      expect(restoredBody.portfolio.regions.map((r: { name: string }) => r.name)).toEqual([
        "Brasil",
      ]);

      await carolPage.reload();
      await expect(carolPage.getByTestId("portfolio-workspace")).toBeVisible();
      await expect(nodeLocator(carolPage, "region", "Brasil")).toBeVisible();
    } finally {
      await carolContext.close();
      await ownerContext.close();
    }
  },
);

test(
  "FLOW-002/A4 - non-owners are denied Access Management and App Owner cannot read user portfolios",
  { tag: ["@FLOW-002/A4", "@RULE-004/E6"] },
  async ({ page, request }, testInfo) => {
    const carolUid = uniqueUid(testInfo, "carol-nonowner");
    const bobUid = uniqueUid(testInfo, "bob-unapproved");
    const bobEmail = `${bobUid}@test.local`;
    await setupApprovedUser(request, carolUid);
    await resetUser(request, bobUid, bobEmail);
    await apiAuthMe(request, bobUid);

    // Approved non-owner does not see Access Management button
    await signInAs(page, carolUid);
    await expect(page.getByTestId("open-access-management-btn")).toHaveCount(0);
    await expect(page.getByTestId("access-management-panel")).toHaveCount(0);

    // Both approved non-owner and unapproved user receive 403 on owner admin APIs
    expect((await apiAdminListAccess(request, carolUid)).status()).toBe(403);
    expect(
      (await apiAdminAction(request, carolUid, { action: "approve", email: bobEmail })).status(),
    ).toBe(403);
    expect((await apiAdminListAccess(request, bobUid)).status()).toBe(403);
    expect(
      (await apiAdminAction(request, bobUid, { action: "preApprove", email: bobEmail })).status(),
    ).toBe(403);

    // Bob remains pending (not mutated by denied calls)
    const ownerList = await apiAdminListAccess(request, TEST_OWNER_UID);
    expect(ownerList.status()).toBe(200);
    const listBody = (await ownerList.json()) as {
      requests: Array<{ email: string; status: string }>;
    };
    const bobRecord = listBody.requests.find((r) => r.email === bobEmail);
    expect(bobRecord?.status).toBe("pending");

    // App Owner cannot read or mutate Carol's portfolio
    expect((await apiGetPortfolio(request, carolUid, TEST_OWNER_UID)).status()).toBe(403);
  },
);

test(
  "FLOW-002/A5 - owner cannot be revoked or rejected, malformed email fails, unset owner fails closed, unverified email blocked",
  { tag: ["@FLOW-002/A5", "@RULE-004/E7"] },
  async ({ page, request }, testInfo) => {
    const rogueUid = uniqueUid(testInfo, "rogue");
    const rogueEmail = `${rogueUid}@test.local`;
    const unverifiedUid = uniqueUid(testInfo, "unverified");
    const unverifiedEmail = `${unverifiedUid}@test.local`;
    await resetUser(request, rogueUid, rogueEmail);
    await resetUser(request, unverifiedUid, unverifiedEmail);

    // Rejecting or revoking configured APP_OWNER_EMAIL is rejected with 403
    const rejectOwner = await apiAdminAction(request, TEST_OWNER_UID, {
      action: "reject",
      email: TEST_OWNER_EMAIL,
    });
    expect(rejectOwner.status()).toBe(403);

    const revokeOwner = await apiAdminAction(request, TEST_OWNER_UID, {
      action: "revoke",
      email: TEST_OWNER_EMAIL,
    });
    expect(revokeOwner.status()).toBe(403);

    // Owner remains authorized
    const ownerMe = await apiAuthMe(request, TEST_OWNER_UID);
    expect(ownerMe.status()).toBe(200);
    expect((await ownerMe.json()).access).toMatchObject({
      status: "approved",
      isOwner: true,
      canAccessPortfolio: true,
    });

    // Blank or malformed email rejected with 400 and UI error alert
    expect(
      (
        await apiAdminAction(request, TEST_OWNER_UID, { action: "preApprove", email: "   " })
      ).status(),
    ).toBe(400);
    expect(
      (
        await apiAdminAction(request, TEST_OWNER_UID, {
          action: "preApprove",
          email: "not-an-email",
        })
      ).status(),
    ).toBe(400);

    await signInAs(page, TEST_OWNER_UID);
    await page.getByTestId("open-access-management-btn").click();
    await page.getByTestId("preapprove-email-input").fill("not-an-email");
    await page.getByTestId("preapprove-submit-btn").click();
    await expect(page.getByTestId("access-admin-error")).toBeVisible();

    // Missing/empty APP_OWNER_EMAIL fails closed (no owner privileges, unapproved users get 403)
    const noOwnerMe = await apiAuthMe(request, TEST_OWNER_UID, { "x-test-owner-email": "" });
    expect(noOwnerMe.status()).toBe(200);
    expect((await noOwnerMe.json()).access).toMatchObject({
      isOwner: false,
      canAccessPortfolio: false,
    });
    expect(
      (await apiAdminListAccess(request, TEST_OWNER_UID, { "x-test-owner-email": "" })).status(),
    ).toBe(403);
    expect(
      (await apiGetPortfolio(request, rogueUid, rogueUid, { "x-test-owner-email": "" })).status(),
    ).toBe(403);

    // Unverified email token receives 403 on portfolio and re-request routes and does not create a pending record
    const unverifiedMe = await apiAuthMe(request, unverifiedUid, {
      "x-test-email-verified": "false",
    });
    expect(unverifiedMe.status()).toBe(200);
    expect((await unverifiedMe.json()).access).toMatchObject({
      status: "unverified_email",
      isOwner: false,
      canAccessPortfolio: false,
    });
    expect(
      (
        await apiGetPortfolio(request, unverifiedUid, unverifiedUid, {
          "x-test-email-verified": "false",
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await apiRequestAccessAgain(request, unverifiedUid, {
          "x-test-email-verified": "false",
        })
      ).status(),
    ).toBe(403);

    const adminList = (await (await apiAdminListAccess(request, TEST_OWNER_UID)).json()) as {
      requests: Array<{ email: string }>;
    };
    expect(adminList.requests.some((r) => r.email === unverifiedEmail)).toBe(false);
  },
);
