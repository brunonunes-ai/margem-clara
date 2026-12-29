"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
  createTaxBackend,
  fetchOfficialPage,
  htmlToText,
  extractPdfLinks,
  extractDocumentText,
  isAllowedHost
} = require("./tax-backend");

const source = {
  id: "official-test",
  title: "Test regulation portal",
  publisher: "Ministério da Fazenda",
  url: "https://www.gov.br/test",
  role: "legal_source"
};
const companyProfile = {
  companyCnpj: "11222333000181",
  regime: "simples-nacional",
  activityCode: "4781400",
  itemKind: "product",
  itemCode: "12345678",
  originState: "SP",
  destinationState: "SP",
  channel: "consumer",
  originMunicipality: "3550308",
  destinationMunicipality: "3550308",
  revenue12m: 120000,
  payroll12m: 24000
};
const testOperation = {
  grossSale: 100,
  discounts: 0,
  freight: 0,
  returns: 0,
  nature: "domestic",
  buyerType: "b2c",
  date: "2026-12-16"
};
const testScope = {
  regime: companyProfile.regime,
  activityCode: companyProfile.activityCode,
  itemKind: companyProfile.itemKind,
  itemCode: companyProfile.itemCode,
  originState: companyProfile.originState,
  destinationState: companyProfile.destinationState,
  channel: companyProfile.channel,
  originMunicipality: companyProfile.originMunicipality,
  destinationMunicipality: companyProfile.destinationMunicipality,
  nature: testOperation.nature,
  buyerType: testOperation.buyerType
};
const testCalculation = {
  type: "operation_rate",
  base: "gross_sale",
  ratePercent: 5,
  rounding: { mode: "half-up", scale: 2 }
};

async function withBackend(options, run) {
  const dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "calculadora-reforma-tributaria-test-"));
  const backend = createTaxBackend({
    dataDirectory,
    sourceCatalog: [source],
    adminToken: "test-admin-token",
    now: () => new Date("2026-12-16T12:00:00.000Z"),
    calculationsEnabled: true,
    ...options
  });
  try {
    await backend.start();
    await new Promise((resolve) => backend.server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${backend.server.address().port}`;
    await run({ backend, baseUrl, dataDirectory });
  } finally {
    await new Promise((resolve) => backend.server.close(resolve));
    await fs.rm(dataDirectory, { recursive: true, force: true });
  }
}

test("HTML extraction ignores script and style payloads", () => {
  assert.equal(htmlToText("<h1>Regra</h1><script>alert(1)</script><style>.x{}</style> publicada"), "Regra publicada");
});

test("PDF links are restricted to allowed government portals", () => {
  const html = `
    <a href="https://www.gov.br/fazenda/arquivo.pdf">Oficial</a>
    <a href="https://example.com/falso.pdf">Falso</a>
  `;
  assert.deepEqual(
    extractPdfLinks(html, "https://www.gov.br/fazenda/pagina"),
    ["https://www.gov.br/fazenda/arquivo.pdf"]
  );
});

test("PDF text extraction supports an injectable parser", async () => {
  const pdfBytes = Buffer.from("%PDF-1.7");
  const text = await extractDocumentText(
    "application/pdf",
    pdfBytes,
    async () => ({ text: "Artigo 1 — Vigência em 2027." })
  );
  assert.equal(text, "Artigo 1 — Vigência em 2027.");
});

function assertPageFieldPositions(page) {
  const basicIds = ["item-name", "direct-cost", "extra-cost", "consumer-price", "machine-fee"];
  const companyIds = ["cnpj", "tax-regime", "revenue-12m"];
  const advancedIds = ["comparison-year", "ecommerce-fee", "reseller-price", "saved-versions"];
  const requiredIndex = (marker, from = 0) => {
    const index = page.indexOf(marker, from);
    assert.ok(index >= 0, `Missing required element: ${marker}`);
    return index;
  };
  const formStart = requiredIndex('<section class="card form-card"');
  const formEnd = requiredIndex("</section>", formStart) + "</section>".length;
  const banner = requiredIndex('class="lilas-banner"');
  const layout = requiredIndex('class="layout"');
  assert.ok(banner < layout);

  const stack = [];
  const elements = new Map();
  const voidTags = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  const tags = /<!--[\s\S]*?-->|<\/?[a-z][\w:-]*(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
  for (const match of page.slice(formStart, formEnd).matchAll(tags)) {
    const token = match[0];
    if (token.startsWith("<!--")) continue;
    const tag = token.match(/^<\/?([a-z][\w:-]*)/i)[1].toLowerCase();
    if (token.startsWith("</")) {
      const current = stack.pop();
      assert.equal(current?.tag, tag, `Unexpected closing tag: ${token}`);
      continue;
    }
    const element = { tag, ancestors: [...stack], position: match.index };
    const id = token.match(/\sid\s*=\s*["']([^"']+)["']/i)?.[1];
    if (id) {
      assert.ok(!elements.has(id), `Duplicate element: ${id}`);
      elements.set(id, element);
    }
    if (!voidTags.has(tag)) stack.push(element);
  }
  assert.equal(stack.length, 0, "Unclosed elements in the form");

  const requiredElement = (id) => {
    const element = elements.get(id);
    assert.ok(element, `Missing required element: ${id}`);
    return element;
  };
  const company = requiredElement("company-options");
  const advanced = requiredElement("advanced-fields");
  assert.equal(company.tag, "details");
  assert.equal(advanced.tag, "details");
  assert.ok(advanced.ancestors.includes(company), "Advanced section must be inside company options");

  const assertOrdered = (ids, expectedAncestors, excludedAncestor) => {
    let previous = -1;
    for (const id of ids) {
      const element = requiredElement(id);
      assert.ok(element.position > previous, `${id} is out of order`);
      assert.ok(expectedAncestors.every((ancestor) => element.ancestors.includes(ancestor)), `${id} is outside its section`);
      assert.ok(!excludedAncestor || !element.ancestors.includes(excludedAncestor), `${id} is in the wrong section`);
      previous = element.position;
    }
  };
  assertOrdered(basicIds, [], company);
  assertOrdered(companyIds, [company], advanced);
  assertOrdered(advancedIds, [company, advanced]);
  assert.ok(basicIds.every((id) => requiredElement(id).position < company.position));
  assert.ok(companyIds.every((id) => requiredElement(id).position < advanced.position));
}

test("page position checks reject missing required elements", async () => {
  const page = await fs.readFile(path.join(__dirname, "index.html"), "utf8");
  assertPageFieldPositions(page);
  const markers = [
    ...["item-name", "direct-cost", "extra-cost", "consumer-price", "machine-fee", "cnpj", "tax-regime",
      "revenue-12m", "comparison-year", "ecommerce-fee", "reseller-price", "saved-versions"].map((id) => `id="${id}"`),
    '<details id="company-options"', '<details id="advanced-fields"', "</details>",
    'class="lilas-banner"', 'class="layout"'
  ];
  for (const marker of markers) {
    assert.ok(page.includes(marker), `${marker} must exist before removal`);
    assert.throws(() => assertPageFieldPositions(page.replaceAll(marker, "")), undefined, `missing ${marker}`);
  }
});

const advancedBoundary = "</div>\n          </details>\n            </div>\n          </details>";
const structuralMutations = [
  ["missing advanced opening", (page) => page.replace('<details id="advanced-fields" class="field full advanced-options" open>', "")],
  ["missing only the advanced closing", (page) => page.replace(advancedBoundary, "</div>\n            </div>\n          </details>")],
  ["another section closing cannot substitute", (page) => page.replace(advancedBoundary, "</div>\n            </div>\n          </details>\n          </details>")],
  ["missing required field", (page) => page.replace('id="comparison-year"', "")],
  ["field outside its section", (page) => {
    const field = page.match(/<select id="comparison-year">[\s\S]*?<\/select>/)?.[0];
    assert.ok(field, "comparison-year select must exist");
    return page.replace(field, "").replace('<details id="advanced-fields"', `${field}<details id="advanced-fields"`);
  }],
  ["required fields out of order", (page) => page
    .replace('id="ecommerce-fee"', 'id="temporary-swap"')
    .replace('id="reseller-price"', 'id="ecommerce-fee"')
    .replace('id="temporary-swap"', 'id="reseller-price"')]
];

for (const [description, mutate] of structuralMutations) {
  test(`page structure rejects ${description}`, async () => {
    const page = await fs.readFile(path.join(__dirname, "index.html"), "utf8");
    const mutated = mutate(page);
    assert.notEqual(mutated, page, "the mutation must change the page");
    assert.throws(() => assertPageFieldPositions(mutated));
  });
}

test("serves the Pages entry point and the CNPJ lookup script with the required CSP", async () => {
  await withBackend({}, async ({ baseUrl }) => {
    const pageResponse = await fetch(baseUrl);
    assert.equal(pageResponse.status, 200);
    const page = await pageResponse.text();
    assert.match(page, /<title>Calculadora Nova Reforma \| Preço certo\. Decisão clara\.<\/title>/);
    assert.match(page, /<meta property="og:site_name" content="Calculadora Nova Reforma">/);
    assert.match(page, /<meta name="twitter:card" content="summary">/);
    assert.match(page, /id="margin-summary-price"/);
    assert.match(page, /id="margin-summary-cost"/);
    assert.match(page, /id="margin-summary-profit"/);
    assert.match(page, /id="margin-summary-margin"/);
    assertPageFieldPositions(page);
    assert.match(page, /<details id="company-options" class="field full advanced-options">/);
    assert.match(page, /<summary id="company-options-summary">Informações da empresa e tributação \(opcional\)<\/summary>/);
    assert.match(page, /<details id="monthly-estimates"/);
    assert.match(page, /Informação tributária/);
    assert.doesNotMatch(page, /Calculadora Reforma Tributária/);
    assert.match(page, /Os resultados apresentados são estimativas orientativas e não substituem a apuração fiscal realizada por profissional habilitado\./);
    assert.match(page, /Tributos por venda indisponíveis/);
    assert.match(page, /<aside class="lilas-banner" aria-labelledby="lilas-banner-title">/);
    assert.match(page, /Publicidade/);
    assert.match(page, /<img class="lilas-banner-logo" src="assets\/lilas-brechic-logo\.jpg" alt="Lila’s Brechic"/);
    assert.match(page, /Um novo conceito em Brechó!/);
    assert.match(page, /Compramos e vendemos roupas em perfeito estado\./);
    assert.match(page, /Moda Sustentável\./);
    assert.match(page, /Garimpos únicos, perfeitos e acessíveis\./);
    assert.match(page, /href="https:\/\/www\.instagram\.com\/lilasbrechic\/" target="_blank" rel="noopener noreferrer sponsored"/);
    assert.doesNotMatch(page, /https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/);
    assert.match(page, /<a href="\/privacidade\.html">Política de Privacidade<\/a>/);
    assert.match(page, /<script src="consent\.js"><\/script>/);
    assert.match(pageResponse.headers.get("content-security-policy"), /https:\/\/pagead2\.googlesyndication\.com/);
    assert.equal(await fs.readFile(path.join(__dirname, "CNAME"), "utf8"), "calculadoranovareforma.com.br\n");
    assert.match(pageResponse.headers.get("content-security-policy"), /https:\/\/brasilapi\.com\.br/);

    const bannerCss = await fetch(`${baseUrl}/lilas-brechic-banner.css`);
    assert.equal(bannerCss.status, 200);
    assert.match(bannerCss.headers.get("content-type"), /^text\/css/);
    assert.match(await bannerCss.text(), /prefers-reduced-motion/);

    const logoResponse = await fetch(`${baseUrl}/assets/lilas-brechic-logo.jpg`);
    assert.equal(logoResponse.status, 200);
    assert.equal(logoResponse.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await logoResponse.arrayBuffer()), await fs.readFile(path.join(__dirname, "assets/lilas-brechic-logo.jpg")));

    const scriptResponse = await fetch(`${baseUrl}/cnpj-lookup.js`);
    assert.equal(scriptResponse.status, 200);
    assert.match(await scriptResponse.text(), /lookupCnpj/);

    const meiResponse = await fetch(`${baseUrl}/das-mei-2026.js`);
    assert.equal(meiResponse.status, 200);
    assert.match(await meiResponse.text(), /estimateDasMei2026/);

    const simplesResponse = await fetch(`${baseUrl}/simples-comercio-2026.js`);
    assert.equal(simplesResponse.status, 200);
    assert.match(await simplesResponse.text(), /initializeSimplesComercio2026/);

    const historyResponse = await fetch(`${baseUrl}/premise-history.js`);
    assert.equal(historyResponse.status, 200);
    assert.match(await historyResponse.text(), /PremiseHistory/);

    const rulesResponse = await fetch(`${baseUrl}/tax-rules.json`);
    assert.equal(rulesResponse.status, 200);
    const rules = await rulesResponse.json();
    assert.equal(rules.status, "no-approved-rules");
    assert.equal(rules.rules.length, 0);

    const adsResponse = await fetch(`${baseUrl}/ads.txt`);
    assert.equal(adsResponse.status, 200);
    assert.equal(adsResponse.headers.get("content-type"), "text/plain; charset=utf-8");
    assert.equal(await adsResponse.text(), "google.com, pub-6675017048254567, DIRECT, f08c47fec0942fa0\n");

    const privacyResponse = await fetch(`${baseUrl}/privacidade.html`);
    assert.equal(privacyResponse.status, 200);
    const privacyText = await privacyResponse.text();
    assert.match(privacyText, /Política de Privacidade/);
    assert.match(privacyText, /BrasilAPI/);
    assert.match(privacyText, /Google AdSense/);

    const consentResponse = await fetch(`${baseUrl}/consent.js`);
    assert.equal(consentResponse.status, 200);
    assert.match(await consentResponse.text(), /ca-pub-6675017048254567/);
  });
});

test("source allowlist rejects unrelated and suffix-spoofed hosts", () => {
  assert.equal(isAllowedHost("fazenda.gov.br"), true);
  assert.equal(isAllowedHost("sebrae.com.br"), true);
  assert.equal(isAllowedHost("gov.br.attacker.example"), false);
  assert.equal(isAllowedHost("example.com"), false);
});

test("source monitor rejects redirects to domains outside the approved portals", async () => {
  let requests = 0;
  await assert.rejects(() => fetchOfficialPage(async () => {
    requests += 1;
    return new Response(null, { status: 302, headers: { location: "https://attacker.example/file" } });
  }, source.url), /lista permitida/);
  assert.equal(requests, 1);
});

test("sync stores an immutable source snapshot and keeps AI proposals pending", async () => {
  let aiCalls = 0;
  await withBackend({
    fetchImpl: async () => new Response("<html><h1>Norma nova</h1><p>Vigência em 2027.</p></html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" }
    }),
    summarizeDocument: async ({ document }) => {
      aiCalls += 1;
      assert.match(document.text, /Norma nova/);
      return {
        summary: "Resumo proposto para revisão.",
        changes: [{ statement: "Mudança indicada", effectiveFrom: "2027-01-01" }],
        proposals: [{
          version: "draft-1",
          tax: "TEST_TAX",
          scope: testScope,
          requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType"],
          calculation: testCalculation,
          effectiveFrom: "2027-01-01",
          source: { legalReference: "Art. 1º" }
        }]
      };
    }
  }, async ({ backend, dataDirectory }) => {
    const result = await backend.syncSources();
    assert.equal(result[0].status, "summarized");
    const state = backend.getState();
    assert.equal(state.rules.length, 0);
    assert.equal(state.proposals[0].status, "pending_review");
    assert.equal(state.proposals[0].rule.source.url, source.url);
    assert.equal(state.proposals[0].rule.source.documentId, state.documents[0].id);
    assert.equal(state.documents[0].analysis.summary, "Resumo proposto para revisão.");
    assert.equal(aiCalls, 1);
    const files = await fs.readdir(path.join(dataDirectory, "documents"));
    assert.equal(files.length, 1);
  });
});

test("sync extracts text from a direct PDF source", async () => {
  await withBackend({
    fetchImpl: async () => new Response(Buffer.from("%PDF-1.7"), {
      status: 200,
      headers: { "content-type": "application/pdf" }
    }),
    pdfExtractor: async () => ({ text: "Lei oficial publicada em 2027." }),
    summarizeDocument: async ({ document }) => {
      assert.equal(document.text, "Lei oficial publicada em 2027.");
      return { summary: "Resumo do PDF.", changes: [], proposals: [] };
    }
  }, async ({ backend, baseUrl }) => {
    const result = await backend.syncSources();
    assert.equal(result[0].status, "summarized");
    const state = backend.getState();
    assert.equal(state.documents[0].contentType, "application/pdf");
    assert.equal(state.documents[0].analysis.summary, "Resumo do PDF.");
    const rawResponse = await fetch(`${baseUrl}/api/documents/${state.documents[0].id}/raw`, {
      headers: { authorization: "Bearer test-admin-token" }
    });
    assert.equal(rawResponse.status, 200);
    assert.equal(rawResponse.headers.get("content-type"), "application/pdf");
    assert.equal(Buffer.from(await rawResponse.arrayBuffer()).toString("utf8"), "%PDF-1.7");
  });
});

test("an unavailable source is recorded as an error without creating a rule", async () => {
  await withBackend({
    fetchImpl: async () => { throw new Error("DNS lookup failed"); }
  }, async ({ backend }) => {
    const result = await backend.syncSources();
    assert.equal(result[0].status, "error");
    assert.equal(backend.getState().sources[0].connectionStatus, "error");
    assert.equal(backend.getState().rules.length, 0);
  });
});

test("retries failed AI analysis on an unchanged saved source", async () => {
  let aiAttempt = 0;
  await withBackend({
    fetchImpl: async () => new Response("<html><p>Published rule text</p></html>", {
      status: 200,
      headers: { "content-type": "text/html" }
    }),
    summarizeDocument: async () => {
      aiAttempt += 1;
      if (aiAttempt === 1) throw new Error("AI unavailable");
      return { summary: "Recovered summary", changes: [], proposals: [] };
    }
  }, async ({ backend }) => {
    const first = await backend.syncSources();
    assert.equal(first[0].status, "analysis_error");
    const second = await backend.syncSources();
    assert.equal(second[0].changed, false);
    assert.equal(second[0].status, "summarized");
    assert.equal(backend.getState().documents[0].analysis.summary, "Recovered summary");
    assert.equal(aiAttempt, 2);
  });
});

test("simulation returns no tax result until rules are manually approved", async () => {
  await withBackend({}, async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation: testOperation, profile: companyProfile })
    });
    const result = await response.json();
    assert.equal(result.status, "unavailable");
    assert.equal(result.current.status, "unavailable");
    assert.equal(result.future.status, "unavailable");
  });
});

test("simulation forwards operation and period inputs and separates their components", async () => {
  const operationRule = {
    id: "operation-tax",
    version: "1",
    tax: "OPERATION_TAX",
    status: "published",
    scope: testScope,
    requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType"],
    calculation: testCalculation,
    effectiveFrom: "2026-01-01",
    source: {
      url: "https://www.gov.br/test",
      title: "Test regulation",
      legalReference: "Art. 1º",
      retrievedAt: "2026-12-01"
    },
    review: { status: "approved", reviewer: "Test reviewer", reviewedAt: "2026-12-10" },
    validation: { testsPassed: true, testCases: ["test-only"] },
    coverage: {
      id: "test-scenario",
      scope: testScope,
      requiredTaxes: ["OPERATION_TAX", "PERIOD_TAX"],
      status: "approved",
      reviewer: "Test reviewer",
      reviewedAt: "2026-12-10",
      validation: { testsPassed: true, testCases: ["test-only"] }
    }
  };
  const periodRule = {
    ...operationRule,
    id: "period-allocation",
    tax: "PERIOD_TAX",
    requiredInputs: [
      "operation.grossSale",
      "operation.nature",
      "operation.buyerType",
      "period.type",
      "period.grossRevenue",
      "period.taxAmount"
    ],
    calculation: {
      type: "period_allocation",
      base: "gross_sale",
      allocationMethod: "gross_revenue_share",
      periodType: "month",
      rounding: { mode: "half-up", scale: 2 }
    },
    effectiveTo: "2028-12-31"
  };
  operationRule.effectiveTo = "2028-12-31";
  const futureOperationRule = {
    ...operationRule,
    id: "operation-tax-2029",
    version: "2",
    effectiveFrom: "2029-01-01",
    effectiveTo: null,
    calculation: { ...testCalculation, ratePercent: 7 }
  };
  const futurePeriodRule = {
    ...periodRule,
    id: "period-allocation-2029",
    version: "2",
    effectiveFrom: "2029-01-01",
    effectiveTo: null
  };
  await withBackend({ publishedRules: [operationRule, periodRule, futureOperationRule, futurePeriodRule] }, async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        grossSale: 100,
        operation: { ...testOperation, quantity: 2 },
        period: { type: "month", grossRevenue: 1000, taxAmount: 50 },
        profile: companyProfile,
        comparisonDate: "2029-01-01"
      })
    });
    const result = await response.json();
    assert.equal(result.status, "compared");
    assert.equal(result.current.operationAmount, 5);
    assert.equal(result.current.allocatedPeriodAmount, 5);
    assert.equal(result.current.amount, 10);
    assert.deepEqual(
      result.current.components.map((component) => component.componentType).sort(),
      ["operation_tax", "period_allocation"]
    );
    assert.equal(result.future.operationAmount, 7);
    assert.equal(result.future.allocatedPeriodAmount, 5);
    assert.equal(result.future.components.find((component) => component.tax === "OPERATION_TAX").effectiveFrom, "2029-01-01");
  });
});

test("disabled tax calculations hide published rules and block simulations and approval", async () => {
  const rule = {
    id: "review-pending-rule",
    version: "1",
    tax: "TEST_TAX",
    status: "published",
    scope: testScope,
    requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType"],
    calculation: testCalculation,
    effectiveFrom: "2026-01-01",
    source: {
      url: "https://www.gov.br/test",
      title: "Test regulation",
      legalReference: "Art. 1º",
      retrievedAt: "2026-12-01"
    },
    review: { status: "approved", reviewer: "Test reviewer", reviewedAt: "2026-12-10" },
    validation: { testsPassed: true, testCases: ["test-only"] }
  };
  await withBackend({
    calculationsEnabled: false,
    publishedRules: [rule]
  }, async ({ backend, baseUrl }) => {
    backend.getState().proposals.push({
      id: "pending-proposal",
      status: "pending_review",
      rule
    });

    const taxData = await fetch(`${baseUrl}/api/tax-data`).then((response) => response.json());
    assert.equal(taxData.calculationEnabled, false);
    assert.deepEqual(taxData.rules, []);

    const simulation = await fetch(`${baseUrl}/api/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation: testOperation, profile: companyProfile })
    }).then((response) => response.json());
    assert.equal(simulation.status, "unavailable");

    const approval = await fetch(`${baseUrl}/api/proposals/pending-proposal/approve`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-token"
      },
      body: JSON.stringify({
        reviewer: "Test reviewer",
        testCases: [{
          operation: testOperation,
          expectedComponents: [{
            tax: "TEST_TAX",
            amount: 5,
            componentType: "operation_tax"
          }],
          date: "2026-12-16",
          profile: companyProfile
        }]
      })
    });
    assert.equal(approval.status, 423);
    assert.equal(backend.getState().rules.length, 0);
  });
});

test("source sync endpoint requires administrator authorization", async () => {
  await withBackend({}, async ({ baseUrl }) => {
    const response = await fetch(`${baseUrl}/api/sources/sync`, { method: "POST" });
    assert.equal(response.status, 401);
  });
});

test("manual approval requires passing reviewer-provided rule test cases", async () => {
  const html = "<html><h1>Norma</h1></html>";
  await withBackend({
    fetchImpl: async () => new Response(html, { status: 200, headers: { "content-type": "text/html" } }),
    summarizeDocument: async () => ({
      summary: "Regra proposta.",
      changes: [],
      proposals: [{
        version: "draft-1",
        tax: "TEST_TAX",
        scope: testScope,
        requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType"],
        calculation: testCalculation,
        effectiveFrom: "2026-01-01",
        source: { legalReference: "Art. 1º" }
      }]
    })
  }, async ({ backend, baseUrl }) => {
    await backend.syncSources();
    const proposal = backend.getState().proposals[0];
    const response = await fetch(`${baseUrl}/api/proposals/${proposal.id}/approve`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer test-admin-token"
      },
      body: JSON.stringify({
        reviewer: "Contador revisor",
        testCases: [{
          operation: testOperation,
          expectedComponents: [{
            tax: "TEST_TAX",
            amount: 5,
            componentType: "operation_tax"
          }],
          date: "2026-12-16",
          profile: companyProfile
        }]
      })
    });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.status, "published");
    assert.equal(backend.getState().rules.length, 1);
    assert.equal(backend.getState().proposals[0].status, "approved");
  });
});
