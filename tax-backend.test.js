"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createTaxBackend, fetchOfficialPage, htmlToText, isAllowedHost } = require("./tax-backend");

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
  revenue12m: 120000,
  payroll12m: 24000
};

async function withBackend(options, run) {
  const dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "margem-clara-test-"));
  const backend = createTaxBackend({
    dataDirectory,
    sourceCatalog: [source],
    adminToken: "test-admin-token",
    now: () => new Date("2026-12-16T12:00:00.000Z"),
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
          scope: {
            regime: companyProfile.regime,
            activityCode: companyProfile.activityCode,
            itemKind: companyProfile.itemKind,
            itemCode: companyProfile.itemCode,
            originState: companyProfile.originState,
            destinationState: companyProfile.destinationState,
            channel: companyProfile.channel
          },
          calculation: { type: "percentage", base: "gross_sale", ratePercent: 5 },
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
      body: JSON.stringify({ grossSale: 100, profile: companyProfile })
    });
    const result = await response.json();
    assert.equal(result.status, "unavailable");
    assert.equal(result.current.status, "unavailable");
    assert.equal(result.future.status, "unavailable");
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
        scope: {
          regime: companyProfile.regime,
          activityCode: companyProfile.activityCode,
          itemKind: companyProfile.itemKind,
          itemCode: companyProfile.itemCode,
          originState: companyProfile.originState,
          destinationState: companyProfile.destinationState,
          channel: companyProfile.channel
        },
        calculation: { type: "percentage", base: "gross_sale", ratePercent: 5 },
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
          grossSale: 100,
          expectedRatePercent: 5,
          expectedAmount: 5,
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
