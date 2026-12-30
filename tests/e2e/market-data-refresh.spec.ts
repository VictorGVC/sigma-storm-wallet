import { expect, test } from "@playwright/test";
import {
  apiGetPortfolio,
  apiRefreshMarketData,
  configureStubMarketData,
  createSingleBucketPath,
  getStubMarketDataCalls,
  mustAction,
  nodeLocator,
  resetStubMarketDataCalls,
  resetUser,
  setupApprovedUser,
  signInAs,
  TEST_OWNER_UID,
  uniqueUid,
} from "./helpers";

test(
  "FLOW-003/M RULE-005/E1 - refreshes eligible BRL, USD, and FX values while leaving manual assets untouched",
  { tag: ["@FLOW-003/M", "@RULE-005/E1"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "mkt-main");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 50,
      assetClassName: "Ações",
      bucketName: "Dividendos",
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 100,
      metaPercent: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "WEGE3.SA",
      name: "WEG",
      quantity: 0,
      metaPercent: 0,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "manual",
      name: "Tesouro Selic",
      manualValue: 3000,
      metaPercent: 50,
    });

    const us = await createSingleBucketPath(request, uid, {
      regionName: "EUA",
      currency: "USD",
      regionMeta: 50,
      assetClassName: "ETFs",
      bucketName: "ETFs Base",
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: us.regionId,
      assetClassId: us.assetClassId,
      bucketId: us.bucketId,
      kind: "ticker",
      ticker: "VOO",
      name: "Vanguard S&P 500",
      quantity: 2,
      metaPercent: 100,
    });

    await configureStubMarketData(request, uid, {
      quotes: {
        ITUB4: 34.5,
        WEGE3: 50,
        VOO: 610,
      },
      fxRates: {
        "USD:BRL": 5.5,
      },
    });

    await signInAs(page, uid);
    await expect(page.getByTestId("portfolio-incomplete-badge")).toBeVisible();
    // Initial load makes zero external API calls
    expect(await getStubMarketDataCalls(request, uid)).toHaveLength(0);

    await page.getByTestId("refresh-market-data-btn").click();
    await expect(page.getByTestId("refresh-summary-banner")).toBeVisible();

    // 100 * 34.50 + 3000 + (2 * 610 * 5.50) = 3450 + 3000 + 6710 = 13,160.00 BRL
    await expect(page.getByTestId("portfolio-total")).toContainText("13,160.00 BRL");
    await expect(
      nodeLocator(page, "asset", "Tesouro Selic").getByTestId("node-total"),
    ).toContainText("3,000.00 BRL");

    const itubRow = nodeLocator(page, "asset", "ITUB4");
    await expect(itubRow.getByTestId("quote-source-badge")).toContainText(/API/i);
    await expect(itubRow.getByTestId("quote-fetched-at")).toBeVisible();
    await expect(itubRow.getByLabel("Unit quote for ITUB4")).toHaveValue("34.5");

    const vooRow = nodeLocator(page, "asset", "VOO");
    await expect(vooRow.getByTestId("quote-source-badge")).toContainText(/API/i);
    await expect(vooRow.getByTestId("quote-fetched-at")).toBeVisible();
    await expect(vooRow.getByLabel("Unit quote for VOO")).toHaveValue("610");

    await expect(page.getByTestId("fx-source-USD:BRL")).toContainText(/API/i);
    await expect(page.getByTestId("fx-fetched-at-USD:BRL")).toBeVisible();
    await expect(page.getByTestId("fx-input-USD:BRL")).toHaveValue("5.5");

    // Verify routing and .SA stripping
    const calls = await getStubMarketDataCalls(request, uid);
    expect(calls).toHaveLength(1);
    expect(calls[0].tickers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ticker: "ITUB4", querySymbol: "ITUB4", provider: "brapi" }),
        expect.objectContaining({ ticker: "WEGE3.SA", querySymbol: "WEGE3", provider: "brapi" }),
        expect.objectContaining({ ticker: "VOO", querySymbol: "VOO", provider: "finnhub" }),
      ]),
    );
    expect(calls[0].fxPairs).toEqual([
      expect.objectContaining({ pair: "USD:BRL", provider: "frankfurter" }),
    ]);

    // Reload persists values with zero additional external API calls
    await resetStubMarketDataCalls(request, uid);
    await page.reload();
    await page.getByTestId("portfolio-workspace").waitFor({ state: "visible" });
    await expect(page.getByTestId("portfolio-total")).toContainText("13,160.00 BRL");
    expect(await getStubMarketDataCalls(request, uid)).toHaveLength(0);
  },
);

test(
  "RULE-005/E2 - load and routine edits make zero external calls and flag quotes older than 24h as Stale",
  { tag: ["@RULE-005/E2"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "mkt-stale");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
    });

    // T0: fetch ITUB4 (30h before T2)
    await configureStubMarketData(request, uid, { quotes: { ITUB4: 34.5 } });
    const r1 = await apiRefreshMarketData(request, uid, uid, {
      "x-test-now": "2026-12-28T12:00:00Z",
    });
    expect(r1.status()).toBe(200);

    // Add VOO and fetch VOO at T1 (2h before T2) while ITUB4 fails so ITUB4 keeps T0 timestamp
    const us = await createSingleBucketPath(request, uid, {
      regionName: "EUA",
      currency: "USD",
      regionMeta: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: us.regionId,
      assetClassId: us.assetClassId,
      bucketId: us.bucketId,
      kind: "ticker",
      ticker: "VOO",
      name: "VOO",
      quantity: 1,
      metaPercent: 100,
    });
    await configureStubMarketData(request, uid, {
      quotes: {
        ITUB4: { error: "HTTP 503" },
        VOO: 610,
      },
      fxRates: {
        "USD:BRL": 5.5,
      },
    });
    const r2 = await apiRefreshMarketData(request, uid, uid, {
      "x-test-now": "2026-12-29T16:00:00Z",
    });
    expect(r2.status()).toBe(200);

    // Reset call log and load + edit at T2
    await resetStubMarketDataCalls(request, uid);
    await page.setExtraHTTPHeaders({ "x-test-now": "2026-12-29T18:00:00Z" });
    await signInAs(page, uid);

    const itubRow = nodeLocator(page, "asset", "ITUB4");
    const vooRow = nodeLocator(page, "asset", "VOO");
    await expect(itubRow.getByTestId("quote-stale-badge")).toBeVisible();
    await expect(itubRow.getByTestId("quote-fetched-at")).toBeVisible();
    await expect(vooRow.getByTestId("quote-stale-badge")).toHaveCount(0);

    // Routine hierarchy rename makes zero external API calls
    const brasilNode = nodeLocator(page, "region", "Brasil");
    await brasilNode.getByRole("button", { name: "Edit" }).first().click();
    await brasilNode.getByLabel("Edit name").fill("Brasil Core");
    await brasilNode.getByRole("button", { name: "Save changes" }).click();
    await expect(nodeLocator(page, "region", "Brasil Core")).toBeVisible();

    const getRes = await apiGetPortfolio(request, uid, uid, {
      "x-test-now": "2026-12-29T18:00:00Z",
    });
    expect(getRes.status()).toBe(200);
    expect(await getStubMarketDataCalls(request, uid)).toHaveLength(0);
  },
);

test(
  "FLOW-003/A1 RULE-005/E3 - manual overrides win until cleared and clearing reverts to persisted API quote",
  { tag: ["@FLOW-003/A1", "@RULE-005/E3"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "mkt-override");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
    });

    const us = await createSingleBucketPath(request, uid, {
      regionName: "EUA",
      currency: "USD",
      regionMeta: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: us.regionId,
      assetClassId: us.assetClassId,
      bucketId: us.bucketId,
      kind: "ticker",
      ticker: "VOO",
      name: "VOO",
      quantity: 1,
      metaPercent: 100,
    });

    // Seed initial persisted API quote ITUB4 = 34.50 on day 1
    await configureStubMarketData(request, uid, {
      quotes: { ITUB4: 34.5, VOO: 600 },
      fxRates: { "USD:BRL": 5 },
    });
    const seedRes = await apiRefreshMarketData(request, uid, uid, {
      "x-test-now": "2026-12-29T12:00:00Z",
    });
    expect(seedRes.status()).toBe(200);

    // Apply Manual Overrides on ITUB4 (31.50) and USD:BRL (5.25)
    await mustAction(request, uid, { type: "setManualQuote", ticker: "ITUB4", quote: 31.5 });
    await mustAction(request, uid, {
      type: "setFxRate",
      fromCurrency: "USD",
      toCurrency: "BRL",
      rate: 5.25,
    });

    await configureStubMarketData(request, uid, {
      quotes: { ITUB4: 36, VOO: 620 },
      fxRates: { "USD:BRL": 5.6 },
    });
    await resetStubMarketDataCalls(request, uid);

    await page.setExtraHTTPHeaders({ "x-test-now": "2026-12-30T12:00:00Z" });
    await signInAs(page, uid);

    const itubRow = nodeLocator(page, "asset", "ITUB4");
    const vooRow = nodeLocator(page, "asset", "VOO");
    await expect(itubRow.getByTestId("quote-source-badge")).toContainText(/Manual/i);
    await expect(page.getByTestId("fx-source-USD:BRL")).toContainText(/Manual/i);

    // First refresh skips overridden ITUB4 and USD:BRL while updating VOO
    await page.getByTestId("refresh-market-data-btn").click();
    await expect(vooRow.getByLabel("Unit quote for VOO")).toHaveValue("620");
    await expect(itubRow.getByLabel("Unit quote for ITUB4")).toHaveValue("31.5");
    await expect(itubRow.getByTestId("quote-source-badge")).toContainText(/Manual/i);
    await expect(page.getByTestId("fx-input-USD:BRL")).toHaveValue("5.25");
    await expect(page.getByTestId("fx-source-USD:BRL")).toContainText(/Manual/i);

    const firstCalls = await getStubMarketDataCalls(request, uid);
    expect(firstCalls).toHaveLength(1);
    expect(firstCalls[0].tickers.map((t) => t.ticker)).toEqual(["VOO"]);
    expect(firstCalls[0].fxPairs).toEqual([]);

    // Clear manual override on ITUB4 -> reverts to persisted API quote 34.50
    await itubRow.getByRole("button", { name: "Clear quote" }).click();
    await expect(itubRow.getByTestId("quote-source-badge")).toContainText(/API/i);
    await expect(itubRow.getByLabel("Unit quote for ITUB4")).toHaveValue("34.5");

    // Second refresh now fetches ITUB4 and updates it to 36.00
    await page.getByTestId("refresh-market-data-btn").click();
    await expect(itubRow.getByLabel("Unit quote for ITUB4")).toHaveValue("36");
    await expect(itubRow.getByTestId("quote-source-badge")).toContainText(/API/i);
  },
);

test(
  "FLOW-003/A2 RULE-005/E4 - partial failures and non-positive API quotes preserve last-known values without NaN",
  { tag: ["@FLOW-003/A2", "@RULE-005/E4"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "mkt-partial");
    await setupApprovedUser(request, uid);

    const us = await createSingleBucketPath(request, uid, {
      regionName: "EUA",
      currency: "USD",
      regionMeta: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: us.regionId,
      assetClassId: us.assetClassId,
      bucketId: us.bucketId,
      kind: "ticker",
      ticker: "VOO",
      name: "VOO",
      quantity: 2,
      metaPercent: 100,
    });

    // Seed VOO = 600.00 at T0
    await configureStubMarketData(request, uid, {
      quotes: { VOO: 600 },
      fxRates: { "USD:BRL": 5 },
    });
    const seedRes = await apiRefreshMarketData(request, uid, uid, {
      "x-test-now": "2026-12-28T12:00:00Z",
    });
    expect(seedRes.status()).toBe(200);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "UNKNOWN99",
      name: "Unknown",
      quantity: 5,
      metaPercent: 50,
    });

    // At T1 (30h later): ITUB4 succeeds, UNKNOWN99 returns 404, VOO returns c: 0
    await configureStubMarketData(request, uid, {
      quotes: {
        ITUB4: 35,
        UNKNOWN99: { error: "HTTP 404 Not Found" },
        VOO: 0,
      },
      fxRates: {
        "USD:BRL": 5,
      },
    });

    await page.setExtraHTTPHeaders({ "x-test-now": "2026-12-29T18:00:00Z" });
    await signInAs(page, uid);
    await page.getByTestId("refresh-market-data-btn").click();

    const banner = page.getByTestId("refresh-summary-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(/UNKNOWN99/);
    await expect(banner).toContainText(/VOO/);

    await expect(page.locator("body")).not.toContainText("NaN");
    await expect(
      nodeLocator(page, "asset", "ITUB4").getByLabel("Unit quote for ITUB4"),
    ).toHaveValue("35");
    const vooRow = nodeLocator(page, "asset", "VOO");
    await expect(vooRow.getByLabel("Unit quote for VOO")).toHaveValue("600");
    await expect(vooRow.getByTestId("quote-stale-badge")).toBeVisible();

    await expect(
      nodeLocator(page, "asset", "UNKNOWN99").getByTestId("node-incomplete"),
    ).toBeVisible();

    // Non-owner quota consumed 1 slot on partial refresh
    await expect(page.getByTestId("refresh-quota-badge")).toContainText("1 / 2");
  },
);

test(
  "FLOW-003/A5 RULE-005/E5 - unsupported equity currencies and unconfigured providers are skipped gracefully",
  { tag: ["@FLOW-003/A5", "@RULE-005/E5"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "mkt-eur");
    await setupApprovedUser(request, uid);

    const eu = await createSingleBucketPath(request, uid, {
      regionName: "Europa",
      currency: "EUR",
      regionMeta: 100,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: eu.regionId,
      assetClassId: eu.assetClassId,
      bucketId: eu.bucketId,
      kind: "ticker",
      ticker: "ASML",
      name: "ASML",
      quantity: 1,
      metaPercent: 100,
    });
    await configureStubMarketData(request, uid, {
      fxRates: { "EUR:BRL": 6.1 },
    });

    await signInAs(page, uid);
    await page.getByTestId("refresh-market-data-btn").click();
    await expect(page.getByTestId("fx-input-EUR:BRL")).toHaveValue("6.1");
    await expect(page.getByTestId("refresh-summary-banner")).toContainText(/ASML/);
    await expect(nodeLocator(page, "asset", "ASML").getByTestId("node-incomplete")).toBeVisible();

    // Separate user with unconfigured brapi provider key
    const uidNoKey = uniqueUid(testInfo, "mkt-nokey");
    await setupApprovedUser(request, uidNoKey);
    const br = await createSingleBucketPath(request, uidNoKey, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
    });
    await mustAction(request, uidNoKey, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
    });
    await configureStubMarketData(request, uidNoKey, {
      capabilities: { brapi: false, finnhub: true, frankfurter: true },
    });
    const noKeyRes = await apiRefreshMarketData(request, uidNoKey, uidNoKey);
    expect(noKeyRes.status()).toBe(200);
    const noKeyBody = await noKeyRes.json();
    expect(noKeyBody.refreshSummary.skipped).toEqual(
      expect.arrayContaining([expect.objectContaining({ symbol: "ITUB4" })]),
    );
    expect(noKeyBody.refreshSummary.consumedQuota).toBe(false);
    expect(noKeyBody.refreshQuota.remaining).toBe(2);
    expect(await getStubMarketDataCalls(request, uidNoKey)).toHaveLength(0);
  },
);

test(
  "FLOW-003/A3 FLOW-003/A4 RULE-005/E6 - non-owner 2/UTC-day quota, zero-slot no-op, retry counting, UTC reset, and unlimited owner",
  { tag: ["@FLOW-003/A3", "@FLOW-003/A4", "@RULE-005/E6"] },
  async ({ page, request }, testInfo) => {
    const carol = uniqueUid(testInfo, "mkt-carol");
    await setupApprovedUser(request, carol);
    const br = await createSingleBucketPath(request, carol, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
    });
    await mustAction(request, carol, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
      initialQuote: 30,
    });

    await page.setExtraHTTPHeaders({ "x-test-now": "2026-12-30T10:00:00Z" });
    await signInAs(page, carol);
    await expect(page.getByTestId("refresh-quota-badge")).toContainText("2 / 2");

    // A4: all items are manual overrides -> 0 calls, 0 quota consumed
    await page.getByTestId("refresh-market-data-btn").click();
    await expect(page.getByTestId("refresh-summary-banner")).toContainText(/no eligible/i);
    await expect(page.getByTestId("refresh-quota-badge")).toContainText("2 / 2");
    expect(await getStubMarketDataCalls(request, carol)).toHaveLength(0);

    // Clear override so ITUB4 becomes eligible
    await nodeLocator(page, "asset", "ITUB4").getByRole("button", { name: "Clear quote" }).click();

    // Refresh #1: provider fails for all items -> STILL consumes slot 1
    await configureStubMarketData(request, carol, {
      quotes: { ITUB4: { error: "HTTP 503 Unavailable" } },
    });
    await page.getByTestId("refresh-market-data-btn").click();
    await expect(page.getByTestId("refresh-summary-banner")).toContainText(/ITUB4/);
    await expect(page.getByTestId("refresh-quota-badge")).toContainText("1 / 2");

    // Refresh #2: succeeds -> consumes slot 2
    await configureStubMarketData(request, carol, { quotes: { ITUB4: 35 } });
    await page.getByTestId("refresh-market-data-btn").click();
    await expect(
      nodeLocator(page, "asset", "ITUB4").getByLabel("Unit quote for ITUB4"),
    ).toHaveValue("35");
    await expect(page.getByTestId("refresh-quota-badge")).toContainText("0 / 2");

    // A3: Refresh #3 on same UTC day -> HTTP 429, zero extra calls, saved value intact
    const callsBeforeLimit = (await getStubMarketDataCalls(request, carol)).length;
    await page.getByTestId("refresh-market-data-btn").click();
    await expect(page.getByTestId("error-alert")).toContainText(/limit|2 refreshes/i);
    expect(await getStubMarketDataCalls(request, carol)).toHaveLength(callsBeforeLimit);
    await expect(
      nodeLocator(page, "asset", "ITUB4").getByLabel("Unit quote for ITUB4"),
    ).toHaveValue("35");

    const api429 = await apiRefreshMarketData(request, carol, carol, {
      "x-test-now": "2026-12-30T23:59:00Z",
    });
    expect(api429.status()).toBe(429);
    const body429 = await api429.json();
    expect(body429.code).toBe("REFRESH_LIMIT_REACHED");
    expect(await getStubMarketDataCalls(request, carol)).toHaveLength(callsBeforeLimit);

    // Next UTC day resets quota to 2 / 2
    await configureStubMarketData(request, carol, { quotes: { ITUB4: 37 } });
    const nextDayRes = await apiRefreshMarketData(request, carol, carol, {
      "x-test-now": "2026-12-31T00:05:00Z",
    });
    expect(nextDayRes.status()).toBe(200);
    const nextDayBody = await nextDayRes.json();
    expect(nextDayBody.refreshQuota.remaining).toBe(1);
    expect(
      nextDayBody.evaluation.regions[br.regionId].assetClasses[br.assetClassId].strategyBuckets[
        br.bucketId
      ].assets[nextDayBody.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets[0].id]
        .unitQuote,
    ).toBe(37);

    // App Owner is unlimited on the same UTC day
    await resetUser(request, TEST_OWNER_UID, "owner@test.local");
    const ownerBr = await createSingleBucketPath(request, TEST_OWNER_UID, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
    });
    await mustAction(request, TEST_OWNER_UID, {
      type: "createAsset",
      regionId: ownerBr.regionId,
      assetClassId: ownerBr.assetClassId,
      bucketId: ownerBr.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 1,
      metaPercent: 100,
    });
    await configureStubMarketData(request, TEST_OWNER_UID, { quotes: { ITUB4: 38 } });
    for (let i = 0; i < 3; i += 1) {
      const ownerRes = await apiRefreshMarketData(request, TEST_OWNER_UID, TEST_OWNER_UID, {
        "x-test-now": "2026-12-30T10:00:00Z",
      });
      expect(ownerRes.status()).toBe(200);
      const ownerBody = await ownerRes.json();
      expect(ownerBody.refreshQuota.unlimited).toBe(true);
    }
  },
);

test(
  "RULE-005/E7 - refresh endpoint enforces 401 unauthenticated, 403 unapproved, and 403 cross-user isolation with zero external calls",
  { tag: ["@RULE-005/E7"] },
  async ({ request }, testInfo) => {
    const carol = uniqueUid(testInfo, "mkt-sec-carol");
    const bob = uniqueUid(testInfo, "mkt-sec-bob");
    await setupApprovedUser(request, carol);
    await resetUser(request, bob, `${bob}@test.local`);

    const br = await createSingleBucketPath(request, carol, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
    });
    await mustAction(request, carol, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 10,
      metaPercent: 100,
    });
    await configureStubMarketData(request, carol, { quotes: { ITUB4: 40 } });

    const anonRes = await apiRefreshMarketData(request, carol);
    expect(anonRes.status()).toBe(401);

    const bobRes = await apiRefreshMarketData(request, carol, bob);
    expect(bobRes.status()).toBe(403);

    const ownerCrossRes = await apiRefreshMarketData(request, carol, TEST_OWNER_UID);
    expect(ownerCrossRes.status()).toBe(403);

    expect(await getStubMarketDataCalls(request, carol)).toHaveLength(0);
    const carolView = await (await apiGetPortfolio(request, carol, carol)).json();
    expect(carolView.refreshQuota.remaining).toBe(2);
    expect(carolView.evaluation.incomplete).toBe(true);
  },
);
