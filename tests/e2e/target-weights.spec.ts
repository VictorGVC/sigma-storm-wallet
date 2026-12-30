import { expect, test } from "@playwright/test";
import { mustAction, nodeLocator, setupApprovedUser, signInAs, uniqueUid } from "./helpers";

test(
  "RULE-002/E1 - balanced sibling weights sum to 100% with no warning",
  { tag: ["@RULE-002/E1"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r2e1");
    await setupApprovedUser(request, uid);
    await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 75,
    });
    await mustAction(request, uid, {
      type: "createRegion",
      name: "EUA",
      currency: "USD",
      metaPercent: 25,
    });

    await signInAs(page, uid);
    await expect(page.getByTestId("portfolio-weight-balance")).toContainText("100%");
    await expect(page.getByTestId("portfolio-weight-warning")).toHaveCount(0);
  },
);

test(
  "RULE-002/E2 - under-allocated sibling weights save and show remaining % warning",
  { tag: ["@RULE-002/E2"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r2e2");
    await setupApprovedUser(request, uid);
    await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 60,
    });

    await signInAs(page, uid);
    await page.getByTestId("add-region-name").fill("EUA");
    await page.getByTestId("add-region-currency").fill("USD");
    await page.getByTestId("add-region-meta").fill("25");
    await page.getByTestId("add-region-submit").click();

    await expect(nodeLocator(page, "region", "EUA")).toBeVisible();
    await expect(page.getByTestId("portfolio-weight-balance")).toContainText("85%");
    await expect(page.getByTestId("portfolio-weight-warning")).toContainText("15% remaining");
  },
);

test(
  "RULE-002/E3 - over-allocated sibling weights save and show over % warning",
  { tag: ["@RULE-002/E3"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r2e3");
    await setupApprovedUser(request, uid);
    const r = await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 100,
    });
    const regionId = r.portfolio.regions[0].id;
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId,
      name: "Ações",
      metaPercent: 100,
    });
    const assetClassId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId,
      assetClassId,
      name: "Ações Dividendos",
      metaPercent: 100,
    });
    const bucketId = sb.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId,
      assetClassId,
      bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 60,
    });

    await signInAs(page, uid);
    const bucket = nodeLocator(page, "strategyBucket", "Ações Dividendos");
    await bucket.getByRole("button", { name: "Add Asset" }).click();
    await bucket.getByLabel("Ticker").fill("BBAS3");
    await bucket.getByLabel("Quantity").fill("5");
    await bucket.getByLabel("Asset Meta %").fill("50");
    await bucket.getByRole("button", { name: "Save Asset" }).click();

    await expect(nodeLocator(page, "asset", "BBAS3")).toBeVisible();
    await expect(bucket.getByTestId("weight-warning").first()).toContainText("110%");
    await expect(bucket.getByTestId("weight-warning").first()).toContainText("10% over");
  },
);

test(
  "RULE-002/E4 - empty parent with zero children shows no unbalanced warning",
  { tag: ["@RULE-002/E4"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r2e4");
    await setupApprovedUser(request, uid);
    const r = await mustAction(request, uid, {
      type: "createRegion",
      name: "EUA",
      currency: "USD",
      metaPercent: 100,
    });
    const regionId = r.portfolio.regions[0].id;
    await mustAction(request, uid, {
      type: "createAssetClass",
      regionId,
      name: "REITs",
      metaPercent: 100,
    });

    await signInAs(page, uid);
    const reits = nodeLocator(page, "assetClass", "REITs");
    await expect(reits).toBeVisible();
    await expect(reits.getByTestId("weight-warning")).toHaveCount(0);
  },
);
