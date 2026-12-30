import { expect, test } from "@playwright/test";
import { mustAction, nodeLocator, setupApprovedUser, signInAs, uniqueUid } from "./helpers";

test(
  "RULE-003/E1 - consolidates multi-currency regions and computes local Atual %",
  { tag: ["@RULE-003/E1"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r3e1");
    await setupApprovedUser(request, uid);

    const br = await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 50,
    });
    const brId = br.portfolio.regions[0].id;
    const acBr = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 100,
    });
    const acBrId = acBr.portfolio.regions[0].assetClasses[0].id;
    const sbBr = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId: acBrId,
      name: "Ações Dividendos",
      metaPercent: 100,
    });
    const sbBrId = sbBr.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acBrId,
      bucketId: sbBrId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 100,
      metaPercent: 50,
      initialQuote: 30,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acBrId,
      bucketId: sbBrId,
      kind: "ticker",
      ticker: "BBAS3",
      name: "Banco do Brasil",
      quantity: 50,
      metaPercent: 50,
      initialQuote: 20,
    });

    const us = await mustAction(request, uid, {
      type: "createRegion",
      name: "EUA",
      currency: "USD",
      metaPercent: 50,
    });
    const usId = us.portfolio.regions[1].id;
    const acUs = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: usId,
      name: "ETFs",
      metaPercent: 100,
    });
    const acUsId = acUs.portfolio.regions[1].assetClasses[0].id;
    const sbUs = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: usId,
      assetClassId: acUsId,
      name: "ETFs Base",
      metaPercent: 100,
    });
    const sbUsId = sbUs.portfolio.regions[1].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: usId,
      assetClassId: acUsId,
      bucketId: sbUsId,
      kind: "ticker",
      ticker: "VOO",
      name: "Vanguard S&P 500",
      quantity: 2,
      metaPercent: 100,
      initialQuote: 600,
    });
    await mustAction(request, uid, { type: "setFxRate", fromCurrency: "USD", rate: 5 });

    await signInAs(page, uid);
    await expect(page.getByTestId("portfolio-total")).toContainText("10,000.00 BRL");
    await expect(
      nodeLocator(page, "region", "Brasil").getByTestId("node-atual").first(),
    ).toContainText("40%");
    await expect(
      nodeLocator(page, "region", "EUA").getByTestId("node-atual").first(),
    ).toContainText("60%");
    await expect(
      nodeLocator(page, "strategyBucket", "Ações Dividendos").getByTestId("node-total").first(),
    ).toContainText("4,000.00 BRL");
    await expect(nodeLocator(page, "asset", "ITUB4").getByTestId("node-atual")).toContainText(
      "75%",
    );
    await expect(nodeLocator(page, "asset", "BBAS3").getByTestId("node-atual")).toContainText(
      "25%",
    );
    await expect(
      nodeLocator(page, "strategyBucket", "ETFs Base").getByTestId("node-total").first(),
    ).toContainText("1,200.00 USD");
    await expect(
      nodeLocator(page, "strategyBucket", "ETFs Base").getByTestId("node-converted-total").first(),
    ).toContainText("6,000.00 BRL");
    await expect(nodeLocator(page, "asset", "VOO").getByTestId("node-atual")).toContainText("100%");
  },
);

test(
  "RULE-003/E2 - combines ticker-quoted and manual-value assets under one bucket",
  { tag: ["@RULE-003/E2"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r3e2");
    await setupApprovedUser(request, uid);

    const br = await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 100,
    });
    const brId = br.portfolio.regions[0].id;
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Renda Fixa",
      metaPercent: 100,
    });
    const acId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId: acId,
      name: "Pós-Fixado",
      metaPercent: 100,
    });
    const sbId = sb.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acId,
      bucketId: sbId,
      kind: "ticker",
      ticker: "LFTB11",
      name: "ETF Selic",
      quantity: 10,
      metaPercent: 50,
      initialQuote: 100,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acId,
      bucketId: sbId,
      kind: "manual",
      name: "Tesouro Selic",
      manualValue: 3000,
      metaPercent: 50,
    });

    await signInAs(page, uid);
    await expect(
      nodeLocator(page, "strategyBucket", "Pós-Fixado").getByTestId("node-total").first(),
    ).toContainText("4,000.00 BRL");
    await expect(nodeLocator(page, "asset", "LFTB11").getByTestId("node-atual")).toContainText(
      "25%",
    );
    await expect(
      nodeLocator(page, "asset", "Tesouro Selic").getByTestId("node-atual"),
    ).toContainText("75%");
  },
);

test(
  "RULE-003/E3 - missing FX rate isolates incomplete state without NaN",
  { tag: ["@RULE-003/E3"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r3e3");
    await setupApprovedUser(request, uid);

    const br = await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 50,
    });
    const brId = br.portfolio.regions[0].id;
    const acBr = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Renda Fixa",
      metaPercent: 100,
    });
    const acBrId = acBr.portfolio.regions[0].assetClasses[0].id;
    const sbBr = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId: acBrId,
      name: "Caixa Fixa",
      metaPercent: 100,
    });
    const sbBrId = sbBr.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acBrId,
      bucketId: sbBrId,
      kind: "manual",
      name: "Tesouro Selic",
      manualValue: 4000,
      metaPercent: 100,
    });

    const us = await mustAction(request, uid, {
      type: "createRegion",
      name: "EUA",
      currency: "USD",
      metaPercent: 50,
    });
    const usId = us.portfolio.regions[1].id;
    const acUs = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: usId,
      name: "ETFs",
      metaPercent: 100,
    });
    const acUsId = acUs.portfolio.regions[1].assetClasses[0].id;
    const sbUs = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: usId,
      assetClassId: acUsId,
      name: "ETFs Base",
      metaPercent: 100,
    });
    const sbUsId = sbUs.portfolio.regions[1].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: usId,
      assetClassId: acUsId,
      bucketId: sbUsId,
      kind: "ticker",
      ticker: "VOO",
      name: "Vanguard S&P 500",
      quantity: 2,
      metaPercent: 100,
      initialQuote: 600,
    });

    await signInAs(page, uid);
    await expect(page.locator("body")).not.toContainText("NaN");
    await expect(
      nodeLocator(page, "region", "Brasil").getByTestId("node-total").first(),
    ).toContainText("4,000.00 BRL");
    await expect(
      nodeLocator(page, "region", "EUA").getByTestId("node-total").first(),
    ).toContainText("1,200.00 USD");
    await expect(nodeLocator(page, "asset", "VOO").getByTestId("node-atual")).toContainText("100%");
    await expect(page.getByTestId("portfolio-incomplete-badge")).toContainText(/incomplete/i);
    await expect(
      nodeLocator(page, "region", "Brasil").getByTestId("node-atual").first(),
    ).toContainText(/incomplete/i);
    await expect(
      nodeLocator(page, "region", "EUA").getByTestId("node-atual").first(),
    ).toContainText(/incomplete/i);
  },
);

test(
  "RULE-003/E4 - missing ticker quote isolates incomplete state while unaffected values remain readable",
  { tag: ["@RULE-003/E4"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r3e4");
    await setupApprovedUser(request, uid);

    const br = await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 50,
    });
    const brId = br.portfolio.regions[0].id;
    const acBr = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 100,
    });
    const acBrId = acBr.portfolio.regions[0].assetClasses[0].id;
    const sbBr = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId: acBrId,
      name: "Ações Dividendos",
      metaPercent: 100,
    });
    const sbBrId = sbBr.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acBrId,
      bucketId: sbBrId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 100,
      metaPercent: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acBrId,
      bucketId: sbBrId,
      kind: "ticker",
      ticker: "BBAS3",
      name: "Banco do Brasil",
      quantity: 50,
      metaPercent: 50,
      initialQuote: 20,
    });

    const us = await mustAction(request, uid, {
      type: "createRegion",
      name: "EUA",
      currency: "USD",
      metaPercent: 50,
    });
    const usId = us.portfolio.regions[1].id;
    const acUs = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: usId,
      name: "ETFs",
      metaPercent: 100,
    });
    const acUsId = acUs.portfolio.regions[1].assetClasses[0].id;
    const sbUs = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: usId,
      assetClassId: acUsId,
      name: "ETFs Base",
      metaPercent: 100,
    });
    const sbUsId = sbUs.portfolio.regions[1].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: usId,
      assetClassId: acUsId,
      bucketId: sbUsId,
      kind: "ticker",
      ticker: "VOO",
      name: "Vanguard S&P 500",
      quantity: 2,
      metaPercent: 100,
      initialQuote: 600,
    });
    await mustAction(request, uid, { type: "setFxRate", fromCurrency: "USD", rate: 5 });

    await signInAs(page, uid);
    await expect(page.locator("body")).not.toContainText("NaN");
    await expect(nodeLocator(page, "asset", "ITUB4").getByTestId("node-incomplete")).toContainText(
      /ITUB4|missing quote/i,
    );
    await expect(
      nodeLocator(page, "strategyBucket", "Ações Dividendos")
        .getByTestId("node-incomplete")
        .first(),
    ).toContainText(/ITUB4/i);
    await expect(
      nodeLocator(page, "region", "Brasil").getByTestId("node-incomplete").first(),
    ).toContainText(/ITUB4/i);
    await expect(page.getByTestId("portfolio-incomplete-badge")).toContainText(/ITUB4/i);

    await expect(nodeLocator(page, "asset", "BBAS3").getByTestId("node-total")).toContainText(
      "1,000.00 BRL",
    );
    await expect(
      nodeLocator(page, "region", "EUA").getByTestId("node-total").first(),
    ).toContainText("1,200.00 USD");
    await expect(
      nodeLocator(page, "region", "EUA").getByTestId("node-converted-total").first(),
    ).toContainText("6,000.00 BRL");
  },
);

test(
  "RULE-003/E5 - zero parent total yields 0% local Atual % without NaN",
  { tag: ["@RULE-003/E5"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "r3e5");
    await setupApprovedUser(request, uid);

    const br = await mustAction(request, uid, {
      type: "createRegion",
      name: "Brasil",
      currency: "BRL",
      metaPercent: 100,
    });
    const brId = br.portfolio.regions[0].id;
    const ac = await mustAction(request, uid, {
      type: "createAssetClass",
      regionId: brId,
      name: "Ações",
      metaPercent: 100,
    });
    const acId = ac.portfolio.regions[0].assetClasses[0].id;
    const sb = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: brId,
      assetClassId: acId,
      name: "Ações Dividendos",
      metaPercent: 100,
    });
    const sbId = sb.portfolio.regions[0].assetClasses[0].strategyBuckets[0].id;
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acId,
      bucketId: sbId,
      kind: "ticker",
      ticker: "WEGE3",
      name: "WEG",
      quantity: 0,
      metaPercent: 50,
      initialQuote: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: brId,
      assetClassId: acId,
      bucketId: sbId,
      kind: "ticker",
      ticker: "TAEE11",
      name: "Taesa",
      quantity: 0,
      metaPercent: 50,
      initialQuote: 35,
    });

    await signInAs(page, uid);
    await expect(page.locator("body")).not.toContainText("NaN");
    await expect(
      nodeLocator(page, "strategyBucket", "Ações Dividendos").getByTestId("node-total").first(),
    ).toContainText("0.00 BRL");
    await expect(nodeLocator(page, "asset", "WEGE3").getByTestId("node-atual")).toContainText("0%");
    await expect(nodeLocator(page, "asset", "TAEE11").getByTestId("node-atual")).toContainText(
      "0%",
    );
  },
);
