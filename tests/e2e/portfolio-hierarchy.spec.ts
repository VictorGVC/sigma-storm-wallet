import { expect, test } from "@playwright/test";
import { mustAction, nodeLocator, setupApprovedUser, signInAs, uniqueUid } from "./helpers";

test(
  "FLOW-001/M - signed-in owner creates and views full 4-level portfolio hierarchy",
  { tag: ["@FLOW-001/M"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "main");
    await setupApprovedUser(request, uid);
    await signInAs(page, uid);

    await expect(page.getByTestId("empty-portfolio")).toBeVisible();

    // Create Brasil (BRL, 75%)
    await page.getByTestId("add-region-name").fill("Brasil");
    await page.getByTestId("add-region-currency").fill("BRL");
    await page.getByTestId("add-region-meta").fill("75");
    await page.getByTestId("add-region-submit").click();
    const brasil = nodeLocator(page, "region", "Brasil");
    await expect(brasil).toBeVisible();

    // Add Asset Class Ações (50%) -> Strategy Bucket Ações Dividendos (100%) -> ITUB4
    await brasil.getByRole("button", { name: "Add Asset Class" }).click();
    await brasil.getByPlaceholder("Asset class name").fill("Ações");
    await brasil.getByPlaceholder("Meta %").first().fill("50");
    await brasil.getByRole("button", { name: "Save Asset Class" }).click();
    const acoes = nodeLocator(page, "assetClass", "Ações");
    await expect(acoes).toBeVisible();

    await acoes.getByRole("button", { name: "Add Strategy Bucket" }).click();
    await acoes.getByPlaceholder("Strategy bucket name").fill("Ações Dividendos");
    await acoes.getByPlaceholder("Meta %").first().fill("100");
    await acoes.getByRole("button", { name: "Save Strategy Bucket" }).click();
    const bucketBr = nodeLocator(page, "strategyBucket", "Ações Dividendos");
    await expect(bucketBr).toBeVisible();

    await bucketBr.getByRole("button", { name: "Add Asset" }).click();
    await bucketBr.getByLabel("Ticker").fill("ITUB4");
    await bucketBr.getByLabel("Quantity").fill("100");
    await bucketBr.getByLabel("Initial Quote (optional)").fill("30");
    await bucketBr.getByLabel("Asset Meta %").fill("100");
    await bucketBr.getByRole("button", { name: "Save Asset" }).click();
    await expect(nodeLocator(page, "asset", "ITUB4")).toBeVisible();

    // Create EUA (USD, 25%) -> ETFs (100%) -> ETFs Base (100%) -> VOO
    await page.getByTestId("add-region-name").fill("EUA");
    await page.getByTestId("add-region-currency").fill("USD");
    await page.getByTestId("add-region-meta").fill("25");
    await page.getByTestId("add-region-submit").click();
    const eua = nodeLocator(page, "region", "EUA");
    await expect(eua).toBeVisible();

    await eua.getByRole("button", { name: "Add Asset Class" }).click();
    await eua.getByPlaceholder("Asset class name").fill("ETFs");
    await eua.getByPlaceholder("Meta %").first().fill("100");
    await eua.getByRole("button", { name: "Save Asset Class" }).click();
    const etfs = nodeLocator(page, "assetClass", "ETFs");
    await expect(etfs).toBeVisible();

    await etfs.getByRole("button", { name: "Add Strategy Bucket" }).click();
    await etfs.getByPlaceholder("Strategy bucket name").fill("ETFs Base");
    await etfs.getByPlaceholder("Meta %").first().fill("100");
    await etfs.getByRole("button", { name: "Save Strategy Bucket" }).click();
    const bucketUs = nodeLocator(page, "strategyBucket", "ETFs Base");
    await expect(bucketUs).toBeVisible();

    await bucketUs.getByRole("button", { name: "Add Asset" }).click();
    await bucketUs.getByLabel("Ticker").fill("VOO");
    await bucketUs.getByLabel("Quantity").fill("2");
    await bucketUs.getByLabel("Initial Quote (optional)").fill("500");
    await bucketUs.getByLabel("Asset Meta %").fill("100");
    await bucketUs.getByRole("button", { name: "Save Asset" }).click();
    await expect(nodeLocator(page, "asset", "VOO")).toBeVisible();

    // Set manual FX rate USDBRL = 5.00
    await page.getByTestId("fx-input-USD:BRL").fill("5");
    await page.getByTestId("fx-save-USD:BRL").click();

    await expect(page.getByTestId("portfolio-total")).toContainText("8,000.00 BRL");

    // Reload to confirm persistence
    await page.reload();
    await page.getByTestId("portfolio-workspace").waitFor({ state: "visible" });
    await expect(page.getByTestId("portfolio-total")).toContainText("8,000.00 BRL");
    await expect(
      nodeLocator(page, "region", "Brasil").getByTestId("node-atual").first(),
    ).toContainText("37.5%");
    await expect(
      nodeLocator(page, "region", "EUA").getByTestId("node-atual").first(),
    ).toContainText("62.5%");
    await expect(page.locator("body")).not.toContainText("NaN");
  },
);

test(
  "FLOW-001/A2 - empty portfolio can load editable BR/EUA starter template with 0 positions",
  { tag: ["@FLOW-001/A2"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "template");
    await setupApprovedUser(request, uid);
    await signInAs(page, uid);

    await expect(page.getByTestId("empty-portfolio")).toBeVisible();
    await page.getByTestId("load-starter-template-btn").click();

    await expect(nodeLocator(page, "region", "Brasil")).toBeVisible();
    await expect(nodeLocator(page, "region", "EUA")).toBeVisible();
    await expect(nodeLocator(page, "strategyBucket", "Ações Dividendos")).toBeVisible();
    await expect(nodeLocator(page, "strategyBucket", "ETFs Base")).toBeVisible();
    // 0 positions and no Caixa
    await expect(page.locator('[data-node-kind="asset"]')).toHaveCount(0);
    await expect(page.getByText(/caixa/i)).toHaveCount(0);

    // Rename a template Strategy Bucket
    const bucket = nodeLocator(page, "strategyBucket", "Ações Dividendos");
    await bucket.getByRole("button", { name: "Edit" }).first().click();
    await bucket.getByLabel("Edit name").fill("Dividendos BR");
    await bucket.getByRole("button", { name: "Save changes" }).click();
    await expect(nodeLocator(page, "strategyBucket", "Dividendos BR")).toBeVisible();

    // Delete a template Strategy Bucket
    const renamed = nodeLocator(page, "strategyBucket", "Dividendos BR");
    await renamed.getByRole("button", { name: "Delete" }).first().click();
    await expect(nodeLocator(page, "strategyBucket", "Dividendos BR")).toHaveCount(0);
  },
);

test(
  "FLOW-001/A3 - deleting non-empty strategy bucket requires explicit confirmation and cascades",
  { tag: ["@FLOW-001/A3"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "cascade");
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
      name: "Itaú Unibanco",
      quantity: 100,
      metaPercent: 100,
      initialQuote: 30,
    });

    await signInAs(page, uid);
    const bucket = nodeLocator(page, "strategyBucket", "Ações Dividendos");
    await expect(bucket).toBeVisible();
    await expect(nodeLocator(page, "asset", "ITUB4")).toBeVisible();

    // Cancel keeps both intact
    await bucket.getByRole("button", { name: "Delete" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Ações Dividendos");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(nodeLocator(page, "strategyBucket", "Ações Dividendos")).toBeVisible();
    await expect(nodeLocator(page, "asset", "ITUB4")).toBeVisible();

    // Confirm cascade-deletes both
    await bucket.getByRole("button", { name: "Delete" }).first().click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm delete" }).click();
    await expect(nodeLocator(page, "strategyBucket", "Ações Dividendos")).toHaveCount(0);
    await expect(nodeLocator(page, "asset", "ITUB4")).toHaveCount(0);
  },
);
