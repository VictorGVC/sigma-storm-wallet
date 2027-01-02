import { expect, test } from "@playwright/test";
import {
  apiAction,
  mustAction,
  nodeLocator,
  setupApprovedUser,
  signInAs,
  uniqueUid,
} from "./helpers";

async function seedRegionHierarchy(
  request: Parameters<typeof mustAction>[0],
  uid: string,
  regionName: string,
  currency: string,
  metaPercent = 100,
) {
  const res = await mustAction(request, uid, {
    type: "createRegion",
    name: regionName,
    currency,
    metaPercent,
  });
  return res.portfolio.regions.find((r: { name: string }) => r.name === regionName).id as string;
}

test(
  "RULE-001/E1 - supports 4-level hierarchy with ticker-quoted and manual-value assets",
  { tag: ["@RULE-001/E1"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r1e1");
    await setupApprovedUser(request, uid);

    const regionId = await seedRegionHierarchy(request, uid, "Brasil", "BRL", 100);
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId,
      name: "Renda e Ações",
      metaPercent: 100,
    });
    const assetClassId = ac.portfolio.regions[0].assetClasses[0].id;
    await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId,
      assetClassId,
      name: "Mix",
      metaPercent: 100,
    });

    await signInAs(page, uid);
    const bucket = nodeLocator(page, "strategyBucket", "Mix");

    // Add ticker-quoted asset ITUB4 (Qty 100, Meta 60%)
    await bucket.getByRole("button", { name: "Add Asset" }).click();
    await bucket.getByLabel("Pricing mode").selectOption("ticker");
    await bucket.getByLabel("Ticker").fill("ITUB4");
    await bucket.getByLabel("Quantity").fill("100");
    await bucket.getByLabel("Asset Meta %").fill("60");
    await bucket.getByRole("button", { name: "Save Asset" }).click();
    await expect(nodeLocator(page, "asset", "ITUB4")).toBeVisible();

    // Add manual-value asset Tesouro Selic (Manual Value 2000.00 BRL, Meta 40%)
    await bucket.getByRole("button", { name: "Add Asset" }).click();
    await bucket.getByLabel("Pricing mode").selectOption("manual");
    await bucket.getByLabel("Asset name").fill("Tesouro Selic");
    await bucket.getByLabel("Manual value").fill("2000");
    await bucket.getByLabel("Asset Meta %").fill("40");
    await bucket.getByRole("button", { name: "Save Asset" }).click();

    await expect(nodeLocator(page, "region", "Brasil")).toBeVisible();
    await expect(nodeLocator(page, "assetClass", "Renda e Ações")).toBeVisible();
    await expect(nodeLocator(page, "strategyBucket", "Mix")).toBeVisible();
    await expect(nodeLocator(page, "asset", "ITUB4")).toBeVisible();
    await expect(nodeLocator(page, "asset", "ITUB4").getByTestId("node-meta")).toContainText("60%");
    const selic = nodeLocator(page, "asset", "Tesouro Selic");
    await expect(selic).toBeVisible();
    await expect(selic.getByTestId("node-total")).toContainText("2,000.00 BRL");
    await expect(selic.getByTestId("node-meta")).toContainText("40%");
  },
);

test(
  "RULE-001/E2 - display names may repeat at any level while distinct tickers share a name",
  { tag: ["@RULE-001/E2"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r1e2");
    await setupApprovedUser(request, uid);

    const brId = await seedRegionHierarchy(request, uid, "Brasil", "BRL", 100);
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 50,
    });
    const assetClassId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId,
      name: "Dividendos",
      metaPercent: 100,
    });
    const bucketId = sb.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId,
      bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 50,
    });

    await signInAs(page, uid);

    // Allow duplicate sibling Asset Class "ações" under Brasil
    const brasil = nodeLocator(page, "region", "Brasil");
    await brasil.getByRole("button", { name: "Add Asset Class" }).click();
    await brasil.getByPlaceholder("Asset class name").fill("ações");
    await brasil.getByPlaceholder("Meta %").first().fill("50");
    await brasil.getByRole("button", { name: "Save Asset Class" }).click();
    await expect(
      brasil.locator('[data-node-kind="assetClass"][data-node-name="ações"]'),
    ).toBeVisible();

    // Allow distinct ticker ITUB3 sharing the exact same display name "Itaú" in the same Strategy Bucket
    const bucket = nodeLocator(page, "strategyBucket", "Dividendos");
    await bucket.getByRole("button", { name: "Add Asset" }).click();
    await bucket.getByLabel("Ticker").fill("ITUB3");
    await bucket.getByLabel("Asset name").fill("Itaú");
    await bucket.getByLabel("Quantity").fill("20");
    await bucket.getByLabel("Asset Meta %").fill("50");
    await bucket.getByRole("button", { name: "Save Asset" }).click();

    await expect(bucket.locator('[data-node-kind="asset"]')).toHaveCount(2);
    await expect(bucket.locator('[data-node-kind="asset"][data-node-name="ITUB4"]')).toContainText(
      "Itaú",
    );
    await expect(bucket.locator('[data-node-kind="asset"][data-node-name="ITUB3"]')).toContainText(
      "Itaú",
    );
  },
);

test(
  "RULE-001/E3 - tickers must be unique portfolio-wide case-insensitively",
  { tag: ["@RULE-001/E3"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r1e3");
    await setupApprovedUser(request, uid);

    const brId = await seedRegionHierarchy(request, uid, "Brasil", "BRL", 100);
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 100,
    });
    const assetClassId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb1 = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId,
      name: "Ações Dividendos",
      metaPercent: 50,
    });
    const bucket1Id = sb1.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId,
      name: "Ações Valorização",
      metaPercent: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId,
      bucketId: bucket1Id,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
    });

    await signInAs(page, uid);
    const bucket2 = nodeLocator(page, "strategyBucket", "Ações Valorização");
    await bucket2.getByRole("button", { name: "Add Asset" }).click();
    await bucket2.getByLabel("Ticker").fill("itub4");
    await bucket2.getByLabel("Quantity").fill("5");
    await bucket2.getByLabel("Asset Meta %").fill("100");
    await bucket2.getByRole("button", { name: "Save Asset" }).click();

    await expect(page.getByTestId("error-alert")).toContainText(/ticker.*already exists/i);
    await expect(bucket2.locator('[data-node-kind="asset"]')).toHaveCount(0);
  },
);

test(
  "FLOW-001/A4 - changing currency of Region containing assets is rejected",
  { tag: ["@FLOW-001/A4"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "f1a4");
    await setupApprovedUser(request, uid);

    const brId = await seedRegionHierarchy(request, uid, "Brasil", "BRL", 100);
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 100,
    });
    const assetClassId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId,
      name: "Ações Dividendos",
      metaPercent: 100,
    });
    const bucketId = sb.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId,
      bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
    });

    await signInAs(page, uid);
    const brasil = nodeLocator(page, "region", "Brasil");
    await brasil.getByRole("button", { name: "Edit" }).first().click();
    await brasil.getByLabel("Edit currency").fill("USD");
    await brasil.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByTestId("error-alert")).toContainText(/locked|currency/i);
    await expect(brasil).toContainText("BRL");
  },
);

test(
  "RULE-001/E4 - Region currency is locked once assets exist and editable when empty",
  { tag: ["@RULE-001/E4"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r1e4");
    await setupApprovedUser(request, uid);

    const brId = await seedRegionHierarchy(request, uid, "Brasil", "BRL", 60);
    await seedRegionHierarchy(request, uid, "Europa", "EUR", 40);
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 100,
    });
    const assetClassId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId,
      name: "Dividendos",
      metaPercent: 100,
    });
    const bucketId = sb.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId,
      bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
    });

    await signInAs(page, uid);

    // Reject Brasil BRL -> USD
    const brasil = nodeLocator(page, "region", "Brasil");
    await brasil.getByRole("button", { name: "Edit" }).first().click();
    await brasil.getByLabel("Edit currency").fill("USD");
    await brasil.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("error-alert")).toContainText(/locked|currency/i);
    await expect(brasil).toContainText("BRL");

    // Allow empty Europa EUR -> USD
    const europa = nodeLocator(page, "region", "Europa");
    await europa.getByRole("button", { name: "Edit" }).first().click();
    await europa.getByLabel("Edit currency").fill("USD");
    await europa.getByRole("button", { name: "Save changes" }).click();
    await expect(europa).toContainText("USD");
  },
);

test(
  "RULE-001/E5 - accepts zero quantity for planned assets and decimal quantities for fractional shares",
  { tag: ["@RULE-001/E5"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r1e5");
    await setupApprovedUser(request, uid);

    const brId = await seedRegionHierarchy(request, uid, "Brasil", "BRL", 50);
    const acBr = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações BR",
      metaPercent: 100,
    });
    const sbBr = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId: acBr.portfolio.regions[0].assetClasses[0].id,
      name: "Ações Dividendos",
      metaPercent: 100,
    });

    const usId = await seedRegionHierarchy(request, uid, "EUA", "USD", 50);
    const acUs = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: usId,
      name: "ETFs EUA",
      metaPercent: 100,
    });
    const sbUs = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: usId,
      assetClassId: acUs.portfolio.regions[1].assetClasses[0].id,
      name: "ETFs Base",
      metaPercent: 100,
    });

    expect(sbBr.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id).toBeTruthy();
    expect(sbUs.portfolio.regions[1].assetClasses[0].strategyBuckets[0].id).toBeTruthy();

    await signInAs(page, uid);

    const bucketBr = nodeLocator(page, "strategyBucket", "Ações Dividendos");
    await bucketBr.getByRole("button", { name: "Add Asset" }).click();
    await bucketBr.getByLabel("Ticker").fill("WEGE3");
    await bucketBr.getByLabel("Quantity").fill("0");
    await bucketBr.getByLabel("Initial Quote (optional)").fill("50");
    await bucketBr.getByLabel("Asset Meta %").fill("10");
    await bucketBr.getByRole("button", { name: "Save Asset" }).click();

    const bucketUs = nodeLocator(page, "strategyBucket", "ETFs Base");
    await bucketUs.getByRole("button", { name: "Add Asset" }).click();
    await bucketUs.getByLabel("Ticker").fill("VOO");
    await bucketUs.getByLabel("Quantity").fill("0.5");
    await bucketUs.getByLabel("Initial Quote (optional)").fill("500");
    await bucketUs.getByLabel("Asset Meta %").fill("50");
    await bucketUs.getByRole("button", { name: "Save Asset" }).click();

    await expect(nodeLocator(page, "asset", "WEGE3").getByTestId("node-total")).toContainText(
      "0.00 BRL",
    );
    await expect(nodeLocator(page, "asset", "VOO").getByTestId("node-total")).toContainText(
      "250.00 USD",
    );
  },
);

test(
  "RULE-001/E6 - rejects out-of-bounds numeric values without mutating saved state",
  { tag: ["@RULE-001/E6"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r1e6");
    await setupApprovedUser(request, uid);

    const brId = await seedRegionHierarchy(request, uid, "Brasil", "BRL", 60);
    await seedRegionHierarchy(request, uid, "EUA", "USD", 40);
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 100,
    });
    const assetClassId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId,
      name: "Dividendos",
      metaPercent: 100,
    });
    const bucketId = sb.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    const created = await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId,
      bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 100,
      metaPercent: 60,
      initialQuote: 30,
    });
    const assetId = created.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets[0].id;
    await mustAction(request, uid, { type: "setFxRate", fromCurrency: "USD", rate: 5.0 });

    const invalidCases = [
      {
        type: "updateAsset",
        regionId: brId,
        assetClassId,
        bucketId,
        assetId,
        name: "Itaú",
        quantity: -1,
        metaPercent: 60,
      },
      { type: "setManualQuote", ticker: "ITUB4", quote: -5 },
      {
        type: "createAsset",
        regionId: brId,
        assetClassId,
        bucketId,
        kind: "manual",
        name: "CDB Inválido",
        manualValue: -100,
        metaPercent: 10,
      },
      { type: "setFxRate", fromCurrency: "USD", rate: 0 },
      {
        type: "updateAsset",
        regionId: brId,
        assetClassId,
        bucketId,
        assetId,
        name: "Itaú",
        quantity: 100,
        metaPercent: -1,
      },
      {
        type: "updateAsset",
        regionId: brId,
        assetClassId,
        bucketId,
        assetId,
        name: "Itaú",
        quantity: 100,
        metaPercent: 101,
      },
    ];

    for (const bad of invalidCases) {
      const res = await apiAction(request, uid, bad);
      expect(res.status(), `expected 400 for ${JSON.stringify(bad)}`).toBe(400);
    }

    // Confirm UI shows unchanged saved valid state
    await signInAs(page, uid);
    const itub4 = nodeLocator(page, "asset", "ITUB4");
    await expect(itub4.getByTestId("node-total")).toContainText("3,000.00 BRL");
    await expect(itub4.getByTestId("node-meta")).toContainText("60%");
    await expect(page.getByTestId("fx-input-USD:BRL")).toHaveValue("5");

    // Also verify UI form rejects FX Rate = 0 without native browser swallowing
    await page.getByTestId("fx-input-USD:BRL").fill("0");
    await page.getByTestId("fx-save-USD:BRL").click();
    await expect(page.getByTestId("error-alert")).toBeVisible();
  },
);
