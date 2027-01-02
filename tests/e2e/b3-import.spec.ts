import { expect, test } from "@playwright/test";
import {
  apiApplyB3Import,
  apiGetPortfolio,
  apiPreviewB3Import,
  createSingleBucketPath,
  getStubMarketDataCalls,
  mustAction,
  nodeLocator,
  resetUser,
  setupApprovedUser,
  signInAs,
  TEST_OWNER_UID,
  uniqueUid,
} from "./helpers";
import { buildB3EmprestimosRows, buildB3ListedRows, buildB3XlsxBuffer } from "./helpers/b3-xlsx";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

test(
  "FLOW-004/M FLOW-004/A3 RULE-006/E1 - previews without mutating, aggregates multi-broker BRL tickers, ignores prices/PII/non-listed sheets, and applies with zero API calls or quota",
  { tag: ["@FLOW-004/M", "@FLOW-004/A3", "@RULE-006/E1"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-main");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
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
      quantity: 50,
      metaPercent: 60,
      initialQuote: 31.5,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "manual",
      name: "Tesouro Selic",
      manualValue: 5000,
      metaPercent: 40,
    });

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows(
          [
            {
              produto: "ITUB4 - ITAU UNIBANCO",
              instituicao: "Broker A",
              conta: "12345",
              ticker: "ITUB4",
              quantidade: 60,
              quantidadeDisponivel: 50,
              quantidadeIndisponivel: 10,
              motivo: "Empréstimo",
              precoFechamento: 39.9,
              cpf: "111.222.333-44",
            },
            {
              produto: "ITUB4 - ITAU UNIBANCO",
              instituicao: "Broker B",
              conta: "67890",
              ticker: "itub4.sa",
              quantidade: 40,
              quantidadeDisponivel: 40,
              quantidadeIndisponivel: 0,
              precoFechamento: 39.9,
              cpf: "111.222.333-44",
            },
          ],
          { includeBlankRow: true, includeTotalRow: true },
        ),
      },
      {
        sheet: "Tesouro Direto",
        rows: [
          ["Produto", "Valor Atualizado"],
          ["Tesouro Selic 2029", 5200],
        ],
      },
      {
        sheet: "Renda Fixa",
        rows: [
          ["Produto", "Valor Atualizado"],
          ["CDB Banco X", 10000],
        ],
      },
    ]);

    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await expect(page.getByTestId("b3-import-modal")).toBeVisible();

    await page.getByTestId("b3-file-input").setInputFiles({
      name: "posicao-b3.xlsx",
      mimeType: XLSX_MIME,
      buffer,
    });
    await page.getByTestId("b3-preview-btn").click();

    await expect(page.getByTestId("b3-import-preview")).toBeVisible();
    const matchedRow = page.getByTestId("b3-matched-row-ITUB4");
    await expect(matchedRow).toContainText("50");
    await expect(matchedRow).toContainText("100");
    await expect(page.getByTestId("b3-ignored-sheets")).toContainText("Tesouro Direto");
    await expect(page.getByTestId("b3-ignored-sheets")).toContainText("Renda Fixa");

    // Verify preview did NOT mutate saved portfolio data
    const beforeRes = await apiGetPortfolio(request, uid, uid);
    expect(beforeRes.status()).toBe(200);
    const beforeBody = await beforeRes.json();
    const beforeItub =
      beforeBody.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets.find(
        (a: { ticker?: string }) => a.ticker === "ITUB4",
      );
    expect(beforeItub.quantity).toBe(50);

    await page.getByTestId("b3-apply-btn").click();
    await expect(page.getByTestId("b3-import-summary-banner")).toBeVisible();
    await expect(page.getByTestId("b3-import-modal")).toBeHidden();

    const afterRes = await apiGetPortfolio(request, uid, uid);
    expect(afterRes.status()).toBe(200);
    const afterBody = await afterRes.json();
    const assets = afterBody.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets;
    const afterItub = assets.find((a: { ticker?: string }) => a.ticker === "ITUB4");
    const afterTesouro = assets.find((a: { name: string }) => a.name === "Tesouro Selic");

    expect(afterItub.quantity).toBe(100);
    expect(afterItub.name).toBe("Itaú");
    expect(afterItub.metaPercent).toBe(60);
    expect(afterBody.portfolio.marketData.quotes.ITUB4).toBe(31.5);
    expect(afterTesouro.manualValue).toBe(5000);
    expect(afterBody.refreshQuota.used).toBe(0);

    // Zero external market-data calls
    expect(await getStubMarketDataCalls(request, uid)).toHaveLength(0);

    // Raw PII columns must never be persisted
    const serialized = JSON.stringify(afterBody.portfolio);
    expect(serialized).not.toContain("Broker A");
    expect(serialized).not.toContain("Broker B");
    expect(serialized).not.toContain("12345");
    expect(serialized).not.toContain("111.222.333-44");

    // Verify UI valuation reflects 100 * 31.50 + 5000 = 8,150.00 BRL
    await expect(page.getByTestId("portfolio-total")).toContainText("8,150.00 BRL");
    await expect(
      nodeLocator(page, "asset", "ITUB4").getByLabel("Unit quote for ITUB4"),
    ).toHaveValue("31.5");
  },
);

test(
  "FLOW-004/A1 RULE-006/E2 - prompts for BRL Strategy Bucket, Name, and Meta % on new tickers and allows Skip without auto-creating a bucket",
  { tag: ["@FLOW-004/A1", "@RULE-006/E2"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-new-tickers");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
      assetClassName: "Renda Variável",
      bucketName: "Ações Dividendos",
    });
    const fiisRes = await mustAction(request, uid, {
      type: "createStrategyBucket",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      name: "FIIs Tijolo",
      metaPercent: 0,
    });
    const fiisBucket = fiisRes.portfolio.regions[0].assetClasses[0].strategyBuckets.find(
      (sb: { name: string }) => sb.name === "FIIs Tijolo",
    );
    const itubRes = await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú",
      quantity: 50,
      metaPercent: 60,
    });
    const itubId = itubRes.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets[0].id;

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: 100, precoFechamento: 36 }]),
      },
      {
        sheet: "Fundo de Investimento",
        rows: buildB3ListedRows([
          {
            produto: "HGLG11 - CSHG LOGISTICA",
            ticker: "HGLG11",
            quantidade: 12,
            precoFechamento: 160,
          },
          {
            produto: "XPML11 - XP MALLS",
            ticker: "XPML11",
            quantidade: 8,
            precoFechamento: 110,
          },
        ]),
      },
      {
        sheet: "ETF",
        rows: buildB3ListedRows([
          {
            produto: "BOVA11 - ISHARES IBOV",
            ticker: "BOVA11",
            quantidade: 5,
            precoFechamento: 130,
          },
        ]),
      },
    ]);

    // API rejects invalid Meta % (105)
    const badMetaRes = await apiApplyB3Import(
      request,
      uid,
      {
        matchedUpdates: [{ assetId: itubId, ticker: "ITUB4", quantity: 100 }],
        newTickerDecisions: [
          {
            ticker: "HGLG11",
            action: "add",
            regionId: br.regionId,
            assetClassId: br.assetClassId,
            bucketId: fiisBucket.id,
            name: "CSHG Logística",
            quantity: 12,
            metaPercent: 105,
          },
          { ticker: "XPML11", action: "skip" },
          { ticker: "BOVA11", action: "skip" },
        ],
        absentAssetDecisions: [],
      },
      uid,
    );
    expect(badMetaRes.status()).toBe(400);

    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await page.getByTestId("b3-file-input").setInputFiles({
      name: "posicao-new.xlsx",
      mimeType: XLSX_MIME,
      buffer,
    });
    await page.getByTestId("b3-preview-btn").click();
    await expect(page.getByTestId("b3-import-preview")).toBeVisible();

    // Try applying with HGLG11 set to add but no bucket selected -> HTTP 400 error
    await page.getByTestId("b3-apply-btn").click();
    await expect(page.getByTestId("b3-import-error")).toBeVisible();

    // Assign HGLG11 to FIIs Tijolo, skip XPML11 and BOVA11
    await page
      .getByTestId("b3-new-bucket-HGLG11")
      .selectOption(`${br.regionId}::${br.assetClassId}::${fiisBucket.id}`);
    await page.getByTestId("b3-new-name-HGLG11").fill("CSHG Logística");
    await page.getByTestId("b3-new-meta-HGLG11").fill("25");
    await page.getByTestId("b3-new-action-XPML11").selectOption("skip");
    await page.getByTestId("b3-new-action-BOVA11").selectOption("skip");

    await page.getByTestId("b3-apply-btn").click();
    await expect(page.getByTestId("b3-import-summary-banner")).toBeVisible();

    const afterRes = await apiGetPortfolio(request, uid, uid);
    const afterBody = await afterRes.json();
    const buckets = afterBody.portfolio.regions[0].assetClasses[0].strategyBuckets;

    // No auto-created "Importado B3" bucket
    expect(
      buckets.some((sb: { name: string }) => sb.name.toLowerCase().includes("importado")),
    ).toBe(false);

    const acoesBucket = buckets.find((sb: { id: string }) => sb.id === br.bucketId);
    const updatedItub = acoesBucket.assets.find((a: { ticker?: string }) => a.ticker === "ITUB4");
    expect(updatedItub.quantity).toBe(100);
    expect(updatedItub.metaPercent).toBe(60);

    const updatedFiis = buckets.find((sb: { id: string }) => sb.id === fiisBucket.id);
    const addedHglg = updatedFiis.assets.find((a: { ticker?: string }) => a.ticker === "HGLG11");
    expect(addedHglg).toMatchObject({
      kind: "ticker",
      ticker: "HGLG11",
      name: "CSHG Logística",
      quantity: 12,
      metaPercent: 25,
    });
    expect(afterBody.portfolio.marketData.quotes.HGLG11).toBeUndefined();
    expect(afterBody.portfolio.marketData.apiQuotes?.HGLG11).toBeUndefined();

    // Skipped tickers were not added anywhere
    const allTickers = buckets.flatMap((sb: { assets: Array<{ ticker?: string }> }) =>
      sb.assets.map((a) => a.ticker).filter(Boolean),
    );
    expect(allTickers).not.toContain("XPML11");
    expect(allTickers).not.toContain("BOVA11");
    await expect(nodeLocator(page, "asset", "HGLG11").getByTestId("node-incomplete")).toBeVisible();
  },
);

test(
  "FLOW-004/A2 RULE-006/E3 - flags only absent BRL ticker assets with Qty > 0 and requires explicit Keep / Set Qty to 0 / Delete choices",
  { tag: ["@FLOW-004/A2", "@RULE-006/E3"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-absent");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 60,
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
      metaPercent: 20,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "PETR4",
      name: "Petrobras",
      quantity: 50,
      metaPercent: 20,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "BBAS3",
      name: "Banco do Brasil",
      quantity: 30,
      metaPercent: 20,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "VALE3",
      name: "Vale",
      quantity: 20,
      metaPercent: 10,
      initialQuote: 60,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "WEGE3",
      name: "WEG",
      quantity: 0,
      metaPercent: 10,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "manual",
      name: "Tesouro Selic",
      manualValue: 5000,
      metaPercent: 10,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "manual",
      name: "CDB Banco X",
      manualValue: 10000,
      metaPercent: 10,
    });

    const us = await createSingleBucketPath(request, uid, {
      regionName: "EUA",
      currency: "USD",
      regionMeta: 40,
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

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: 100 }]),
      },
    ]);

    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await page.getByTestId("b3-file-input").setInputFiles({
      name: "posicao-absent.xlsx",
      mimeType: XLSX_MIME,
      buffer,
    });
    await page.getByTestId("b3-preview-btn").click();

    await expect(page.getByTestId("b3-absent-brl-reminder")).toContainText(/BRL/i);
    const absentSection = page.getByTestId("b3-absent-section");
    await expect(absentSection.getByTestId("b3-absent-row-PETR4")).toBeVisible();
    await expect(absentSection.getByTestId("b3-absent-row-BBAS3")).toBeVisible();
    await expect(absentSection.getByTestId("b3-absent-row-VALE3")).toBeVisible();

    // Qty 0 planned assets, manual-value assets, and USD tickers must NOT be flagged
    await expect(absentSection.getByTestId("b3-absent-row-WEGE3")).toHaveCount(0);
    await expect(absentSection).not.toContainText("Tesouro Selic");
    await expect(absentSection).not.toContainText("CDB Banco X");
    await expect(absentSection).not.toContainText("VOO");

    // Trying to apply without deciding all 3 must fail
    await page.getByTestId("b3-apply-btn").click();
    await expect(page.getByTestId("b3-import-error")).toBeVisible();

    // Choose Keep / Set Qty to 0 / Delete asset
    await page.getByTestId("b3-absent-action-PETR4").selectOption("keep");
    await page.getByTestId("b3-absent-action-BBAS3").selectOption("zero");
    await page.getByTestId("b3-absent-action-VALE3").selectOption("delete");
    await page.getByTestId("b3-apply-btn").click();
    await expect(page.getByTestId("b3-import-summary-banner")).toBeVisible();

    const afterRes = await apiGetPortfolio(request, uid, uid);
    const afterBody = await afterRes.json();
    const brRegion = afterBody.portfolio.regions.find((r: { name: string }) => r.name === "Brasil");
    const brAssets = brRegion.assetClasses[0].strategyBuckets[0].assets;
    const usRegion = afterBody.portfolio.regions.find((r: { name: string }) => r.name === "EUA");
    const usAssets = usRegion.assetClasses[0].strategyBuckets[0].assets;

    expect(brAssets.find((a: { ticker?: string }) => a.ticker === "PETR4").quantity).toBe(50);
    const bbas = brAssets.find((a: { ticker?: string }) => a.ticker === "BBAS3");
    expect(bbas.quantity).toBe(0);
    expect(bbas.metaPercent).toBe(20);
    expect(brAssets.find((a: { ticker?: string }) => a.ticker === "VALE3")).toBeUndefined();
    expect(afterBody.portfolio.marketData.quotes.VALE3).toBeUndefined();
    expect(brAssets.find((a: { ticker?: string }) => a.ticker === "WEGE3").quantity).toBe(0);
    expect(brAssets.find((a: { name: string }) => a.name === "Tesouro Selic").manualValue).toBe(
      5000,
    );
    expect(brAssets.find((a: { name: string }) => a.name === "CDB Banco X").manualValue).toBe(
      10000,
    );
    expect(usAssets.find((a: { ticker?: string }) => a.ticker === "VOO").quantity).toBe(2);
  },
);

test(
  "RULE-006/E4 - parses only exchange-listed sheets and lists Tesouro Direto, Renda Fixa, and Opções as ignored",
  { tag: ["@RULE-006/E4"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-sheets");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "manual",
      name: "Tesouro Selic",
      manualValue: 5000,
      metaPercent: 100,
    });

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: 10 }]),
      },
      {
        sheet: "ETF",
        rows: buildB3ListedRows([{ ticker: "IVVB11", quantidade: 5 }]),
      },
      {
        sheet: "Tesouro Direto",
        rows: [
          ["Produto", "Valor Atualizado"],
          ["Tesouro Selic 2029", 5200],
        ],
      },
      {
        sheet: "Renda Fixa",
        rows: [
          ["Produto", "Valor Atualizado"],
          ["CDB 100% CDI", 10000],
        ],
      },
      {
        sheet: "Opções",
        rows: [
          ["Produto", "Quantidade"],
          ["ITUBD350", 100],
        ],
      },
    ]);

    const previewRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "posicao-sheets.xlsx", mimeType: XLSX_MIME, buffer },
      uid,
    );
    expect(previewRes.status()).toBe(200);
    const { preview } = await previewRes.json();
    expect(preview.newTickers.map((t: { ticker: string }) => t.ticker)).toEqual([
      "ITUB4",
      "IVVB11",
    ]);
    expect(preview.parsedSheets).toEqual(["Ações", "ETF"]);
    expect(preview.ignoredSheets).toEqual(["Tesouro Direto", "Renda Fixa", "Opções"]);

    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await page.getByTestId("b3-file-input").setInputFiles({
      name: "posicao-sheets.xlsx",
      mimeType: XLSX_MIME,
      buffer,
    });
    await page.getByTestId("b3-preview-btn").click();
    const ignored = page.getByTestId("b3-ignored-sheets");
    await expect(ignored).toContainText("Tesouro Direto");
    await expect(ignored).toContainText("Renda Fixa");
    await expect(ignored).toContainText("Opções");

    const afterRes = await apiGetPortfolio(request, uid, uid);
    const afterBody = await afterRes.json();
    expect(
      afterBody.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets[0].manualValue,
    ).toBe(5000);
  },
);

test(
  "FLOW-004/A4 RULE-006/E5 - flags non-BRL ticker conflicts and skips them while updating matched BRL tickers",
  { tag: ["@FLOW-004/A4", "@RULE-006/E5"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-conflict");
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
      ticker: "AAPL34",
      name: "Apple BDR US",
      quantity: 5,
      metaPercent: 100,
    });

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

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "BDR",
        rows: buildB3ListedRows([{ ticker: "AAPL34", quantidade: 20 }]),
      },
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: 15 }]),
      },
    ]);

    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await page.getByTestId("b3-file-input").setInputFiles({
      name: "posicao-conflict.xlsx",
      mimeType: XLSX_MIME,
      buffer,
    });
    await page.getByTestId("b3-preview-btn").click();

    await expect(page.getByTestId("b3-conflict-row-AAPL34")).toBeVisible();
    await expect(page.getByTestId("b3-matched-row-ITUB4")).toContainText("15");

    await page.getByTestId("b3-apply-btn").click();
    await expect(page.getByTestId("b3-import-summary-banner")).toBeVisible();

    const afterRes = await apiGetPortfolio(request, uid, uid);
    const afterBody = await afterRes.json();
    const usRegion = afterBody.portfolio.regions.find((r: { name: string }) => r.name === "EUA");
    const brRegion = afterBody.portfolio.regions.find((r: { name: string }) => r.name === "Brasil");
    expect(usRegion.assetClasses[0].strategyBuckets[0].assets[0].quantity).toBe(5);
    expect(brRegion.assetClasses[0].strategyBuckets[0].assets[0].quantity).toBe(15);
  },
);

test(
  "FLOW-004/A5 RULE-006/E6 - rejects non-.xlsx, corrupt, >5MB, unrecognized sheets, and negative or non-numeric quantities with HTTP 400 and zero mutations",
  { tag: ["@FLOW-004/A5", "@RULE-006/E6"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-invalid");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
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

    // 1. Non-.xlsx
    const csvRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "positions.csv", mimeType: "text/csv", buffer: Buffer.from("ticker,qty\nITUB4,10") },
      uid,
    );
    expect(csvRes.status()).toBe(400);

    // 2. Corrupt .xlsx
    const corruptBuffer = Buffer.from("not-a-valid-zip-xlsx-file");
    const corruptRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "corrupt.xlsx", mimeType: XLSX_MIME, buffer: corruptBuffer },
      uid,
    );
    expect(corruptRes.status()).toBe(400);

    // 3. Oversized > 5 MB
    const hugeBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0x41);
    const hugeRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "huge.xlsx", mimeType: XLSX_MIME, buffer: hugeBuffer },
      uid,
    );
    expect(hugeRes.status()).toBe(400);

    // 4. Valid .xlsx with no recognized listed B3 sheets/headers
    const unknownSheetBuf = await buildB3XlsxBuffer([
      {
        sheet: "Outros",
        rows: [
          ["Coluna A", "Coluna B"],
          ["Valor 1", 123],
        ],
      },
    ]);
    const unknownSheetRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "unknown.xlsx", mimeType: XLSX_MIME, buffer: unknownSheetBuf },
      uid,
    );
    expect(unknownSheetRes.status()).toBe(400);

    // 5. Negative quantity
    const negQtyBuf = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: -5 }]),
      },
    ]);
    const negQtyRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "neg-qty.xlsx", mimeType: XLSX_MIME, buffer: negQtyBuf },
      uid,
    );
    expect(negQtyRes.status()).toBe(400);

    // 6. Non-numeric quantity
    const nanQtyBuf = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: "abc" }]),
      },
    ]);
    const nanQtyRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "nan-qty.xlsx", mimeType: XLSX_MIME, buffer: nanQtyBuf },
      uid,
    );
    expect(nanQtyRes.status()).toBe(400);

    // Verify UI surfaces error cleanly on corrupt .xlsx upload
    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await page.getByTestId("b3-file-input").setInputFiles({
      name: "corrupt.xlsx",
      mimeType: XLSX_MIME,
      buffer: corruptBuffer,
    });
    await page.getByTestId("b3-preview-btn").click();
    await expect(page.getByTestId("b3-import-error")).toBeVisible();

    // Portfolio untouched
    const afterRes = await apiGetPortfolio(request, uid, uid);
    const afterBody = await afterRes.json();
    expect(
      afterBody.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets[0].quantity,
    ).toBe(10);
  },
);

test(
  "FLOW-004/A6 RULE-006/E7 - rejects unauthenticated (401), unapproved (403), and cross-user owner (403) requests to preview and apply",
  { tag: ["@FLOW-004/A6", "@RULE-006/E7"] },
  async ({ request }, testInfo) => {
    const carol = uniqueUid(testInfo, "carol");
    const bob = uniqueUid(testInfo, "bob");
    await setupApprovedUser(request, carol, `${carol}@test.local`);
    await resetUser(request, bob, `${bob}@test.local`);
    await resetUser(request, TEST_OWNER_UID, "owner@test.local");

    const br = await createSingleBucketPath(request, carol, {
      regionName: "Brasil",
      currency: "BRL",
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

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: 99 }]),
      },
    ]);
    const file = { name: "posicao.xlsx", mimeType: XLSX_MIME, buffer };
    const applyPayload = {
      matchedUpdates: [],
      newTickerDecisions: [],
      absentAssetDecisions: [],
    };

    // Unauthenticated -> 401
    expect((await apiPreviewB3Import(request, carol, file)).status()).toBe(401);
    expect((await apiApplyB3Import(request, carol, applyPayload)).status()).toBe(401);

    // Unapproved bob -> 403
    expect((await apiPreviewB3Import(request, carol, file, bob)).status()).toBe(403);
    expect((await apiApplyB3Import(request, carol, applyPayload, bob)).status()).toBe(403);

    // App Owner targeting carol -> 403
    expect((await apiPreviewB3Import(request, carol, file, TEST_OWNER_UID)).status()).toBe(403);
    expect((await apiApplyB3Import(request, carol, applyPayload, TEST_OWNER_UID)).status()).toBe(
      403,
    );

    const carolPortfolio = await (await apiGetPortfolio(request, carol, carol)).json();
    expect(
      carolPortfolio.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets[0].quantity,
    ).toBe(10);
    expect(await getStubMarketDataCalls(request, carol)).toHaveLength(0);
  },
);

test(
  "FLOW-004/A7 - surfaces clear notice when no BRL Strategy Bucket exists and blocks adding new tickers into non-BRL buckets",
  { tag: ["@FLOW-004/A7"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-no-brl");
    await setupApprovedUser(request, uid);

    const us = await createSingleBucketPath(request, uid, {
      regionName: "EUA",
      currency: "USD",
      regionMeta: 100,
    });

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "Ações",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: 100 }]),
      },
    ]);

    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await page.getByTestId("b3-file-input").setInputFiles({
      name: "posicao-no-brl.xlsx",
      mimeType: XLSX_MIME,
      buffer,
    });
    await page.getByTestId("b3-preview-btn").click();

    await expect(page.getByTestId("b3-new-row-ITUB4")).toBeVisible();
    await expect(page.getByTestId("b3-no-brl-bucket-notice")).toBeVisible();
    await expect(page.getByTestId("b3-new-action-ITUB4")).toHaveValue("skip");
    await expect(
      page.getByTestId("b3-new-action-ITUB4").locator('option[value="add"]'),
    ).toBeDisabled();

    // API also rejects attempting to add ITUB4 into a USD bucket
    const badBucketRes = await apiApplyB3Import(
      request,
      uid,
      {
        matchedUpdates: [],
        newTickerDecisions: [
          {
            ticker: "ITUB4",
            action: "add",
            regionId: us.regionId,
            assetClassId: us.assetClassId,
            bucketId: us.bucketId,
            name: "Itaú",
            quantity: 100,
            metaPercent: 0,
          },
        ],
        absentAssetDecisions: [],
      },
      uid,
    );
    expect(badBucketRes.status()).toBe(400);
  },
);

test(
  "RULE-006/E8 - parses Empréstimos (Doador) without Código de Negociação, sums with Acoes across contracts, handles lent-only tickers, and ignores Tomador rows",
  { tag: ["@RULE-006/E8"] },
  async ({ page, request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-emprestimos");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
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
      quantity: 50,
      metaPercent: 50,
    });
    await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "BBAS3",
      name: "Banco do Brasil",
      quantity: 10,
      metaPercent: 50,
    });

    const buffer = await buildB3XlsxBuffer([
      {
        sheet: "Acoes",
        rows: buildB3ListedRows([{ ticker: "ITUB4", quantidade: 40 }]),
      },
      {
        sheet: "Empréstimos",
        rows: buildB3EmprestimosRows(
          [
            { produto: "ITUB4 - ITAU UNIBANCO", natureza: "Doador", quantidade: 35 },
            { produto: "ITUB4 - ITAU UNIBANCO", natureza: "Doador", quantidade: 25 },
            { produto: "BBAS3 - BANCO DO BRASIL", natureza: "Doador", quantidade: 30 },
            { produto: "TAEE11 - TAESA", natureza: "Doador", quantidade: 15 },
            { produto: "PETR4 - PETROBRAS", natureza: "Tomador", quantidade: 50 },
          ],
          { includeSummaryRow: true },
        ),
      },
    ]);

    const previewRes = await apiPreviewB3Import(
      request,
      uid,
      { name: "posicao-emprestimos.xlsx", mimeType: XLSX_MIME, buffer },
      uid,
    );
    expect(previewRes.status()).toBe(200);
    const { preview } = await previewRes.json();

    expect(preview.parsedSheets).toEqual(["Acoes", "Empréstimos"]);
    expect(preview.ignoredSheets).toEqual([]);
    expect(preview.absentBrlAssets).toEqual([]);

    const matchedItub = preview.matched.find((m: { ticker: string }) => m.ticker === "ITUB4");
    const matchedBbas = preview.matched.find((m: { ticker: string }) => m.ticker === "BBAS3");
    expect(matchedItub.importedQuantity).toBe(100);
    expect(matchedBbas.importedQuantity).toBe(30);

    expect(preview.newTickers).toEqual([
      expect.objectContaining({
        ticker: "TAEE11",
        suggestedName: "TAESA",
        importedQuantity: 15,
      }),
    ]);

    // End-to-end UI apply
    await signInAs(page, uid);
    await page.getByTestId("open-b3-import-btn").click();
    await page.getByTestId("b3-file-input").setInputFiles({
      name: "posicao-emprestimos.xlsx",
      mimeType: XLSX_MIME,
      buffer,
    });
    await page.getByTestId("b3-preview-btn").click();

    await expect(page.getByTestId("b3-matched-row-ITUB4")).toContainText("100");
    await expect(page.getByTestId("b3-matched-row-BBAS3")).toContainText("30");
    await expect(page.getByTestId("b3-new-row-TAEE11")).toBeVisible();
    await expect(page.getByTestId("b3-new-row-PETR4")).toHaveCount(0);
    await expect(page.getByTestId("b3-absent-section")).toHaveCount(0);

    await page
      .getByTestId("b3-new-bucket-TAEE11")
      .selectOption(`${br.regionId}::${br.assetClassId}::${br.bucketId}`);
    await page.getByTestId("b3-apply-btn").click();
    await expect(page.getByTestId("b3-import-summary-banner")).toBeVisible();

    const afterBody = await (await apiGetPortfolio(request, uid, uid)).json();
    const assets = afterBody.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets;
    expect(assets.find((a: { ticker?: string }) => a.ticker === "ITUB4").quantity).toBe(100);
    expect(assets.find((a: { ticker?: string }) => a.ticker === "BBAS3").quantity).toBe(30);
    expect(assets.find((a: { ticker?: string }) => a.ticker === "TAEE11")).toMatchObject({
      ticker: "TAEE11",
      name: "TAESA",
      quantity: 15,
      metaPercent: 0,
    });
    expect(assets.find((a: { ticker?: string }) => a.ticker === "PETR4")).toBeUndefined();
  },
);

test(
  "RULE-001/E2 FLOW-004/A1 - B3 import allows distinct tickers with the same company display name in the same Strategy Bucket",
  { tag: ["@RULE-001/E2", "@FLOW-004/A1"] },
  async ({ request }, testInfo) => {
    const uid = uniqueUid(testInfo, "b3-same-name-tickers");
    await setupApprovedUser(request, uid);

    const br = await createSingleBucketPath(request, uid, {
      regionName: "Brasil",
      currency: "BRL",
      regionMeta: 100,
      assetClassName: "Renda Variável",
      bucketName: "Ações",
    });

    // Existing ticker ITUB4 named "Itaú Unibanco" in bucket "Ações"
    const itubRes = await mustAction(request, uid, {
      type: "createAsset",
      regionId: br.regionId,
      assetClassId: br.assetClassId,
      bucketId: br.bucketId,
      kind: "ticker",
      ticker: "ITUB4",
      name: "Itaú Unibanco",
      quantity: 50,
      metaPercent: 40,
    });
    const itubId = itubRes.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets[0].id;

    // Import adds two new share classes with identical company names (ITUB3 -> "Itaú Unibanco", TAEE4 & TAEE11 -> "TAESA")
    const applyRes = await apiApplyB3Import(
      request,
      uid,
      {
        matchedUpdates: [{ assetId: itubId, ticker: "ITUB4", quantity: 50 }],
        newTickerDecisions: [
          {
            ticker: "ITUB3",
            action: "add",
            regionId: br.regionId,
            assetClassId: br.assetClassId,
            bucketId: br.bucketId,
            name: "Itaú Unibanco",
            quantity: 10,
            metaPercent: 10,
          },
          {
            ticker: "TAEE4",
            action: "add",
            regionId: br.regionId,
            assetClassId: br.assetClassId,
            bucketId: br.bucketId,
            name: "TAESA",
            quantity: 20,
            metaPercent: 25,
          },
          {
            ticker: "TAEE11",
            action: "add",
            regionId: br.regionId,
            assetClassId: br.assetClassId,
            bucketId: br.bucketId,
            name: "TAESA",
            quantity: 15,
            metaPercent: 25,
          },
        ],
        absentAssetDecisions: [],
      },
      uid,
    );

    expect(applyRes.status()).toBe(200);
    const body = await applyRes.json();
    expect(body.importSummary.addedCount).toBe(3);

    const assets = body.portfolio.regions[0].assetClasses[0].strategyBuckets[0].assets;
    expect(assets).toHaveLength(4);
    expect(assets.map((a: { ticker?: string }) => a.ticker)).toEqual([
      "ITUB4",
      "ITUB3",
      "TAEE4",
      "TAEE11",
    ]);
  },
);
