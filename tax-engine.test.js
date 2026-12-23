"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateSale, comparePeriods, publishRule } = require("./tax-engine");

const today = "2026-12-16";
const profile = {
  regime: "simples-nacional",
  activityCode: "4781400",
  itemKind: "product",
  itemCode: "12345678",
  originState: "SP",
  destinationState: "SP",
  channel: "consumer",
  originMunicipality: "3550308",
  destinationMunicipality: "3550308",
  companyCnpj: "11222333000181",
  revenue12m: 120000,
  payroll12m: 24000
};
const operation = {
  grossSale: 100,
  discounts: 0,
  freight: 0,
  returns: 0,
  nature: "domestic",
  buyerType: "b2c"
};

function approvedRule(overrides = {}) {
  return {
    id: "test-rule-1",
    version: "1",
    tax: "TEST_TAX",
    status: "published",
    scope: {
      regime: profile.regime,
      activityCode: profile.activityCode,
      itemKind: profile.itemKind,
      itemCode: profile.itemCode,
      originState: profile.originState,
      destinationState: profile.destinationState,
      channel: profile.channel,
      originMunicipality: profile.originMunicipality,
      destinationMunicipality: profile.destinationMunicipality,
      nature: operation.nature,
      buyerType: operation.buyerType
    },
    requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType"],
    calculation: {
      type: "operation_rate",
      base: "gross_sale",
      ratePercent: 5,
      rounding: { mode: "half-up", scale: 2 }
    },
    effectiveFrom: "2026-01-01",
    source: {
      url: "https://official.example.invalid/law",
      title: "Test-only legal source",
      legalReference: "Test provision",
      retrievedAt: "2026-12-01"
    },
    review: { status: "approved", reviewer: "Test reviewer", reviewedAt: "2026-12-10" },
    validation: { testsPassed: true, testCases: ["test-only"] },
    ...overrides
  };
}

test("does not calculate when no validated rule covers the scenario", () => {
  const result = calculateSale({ grossSale: 100, profile, rules: [], date: today });
  assert.equal(result.status, "unavailable");
  assert.match(result.message, /Não foi calculada uma alíquota/);
});

test("a scoped operation rule does not require unrelated profile inputs", () => {
  const scopedRule = approvedRule({
    scope: {
      regime: profile.regime,
      activityCode: "ANY",
      itemKind: profile.itemKind,
      itemCode: "ANY",
      originState: "ANY",
      destinationState: "ANY",
      channel: "ANY",
      originMunicipality: "ANY",
      destinationMunicipality: "ANY",
      nature: operation.nature,
      buyerType: operation.buyerType
    }
  });
  const result = calculateSale({
    grossSale: 100,
    operation,
    profile: { regime: profile.regime, itemKind: profile.itemKind },
    rules: [scopedRule],
    date: today
  });
  assert.equal(result.status, "calculated");
  assert.equal(result.amount, 5);
});

test("a rule with a specific scope still requires that scope to be provided", () => {
  const result = calculateSale({
    grossSale: 100,
    operation,
    profile: {},
    rules: [approvedRule()],
    date: today
  });
  assert.equal(result.status, "incomplete");
  assert.ok(result.missing.includes("regime"));
});

test("does not apply an AI draft or a rule missing its legal source", () => {
  const draft = approvedRule({ status: "proposed" });
  const noSource = approvedRule({ source: null });
  const result = calculateSale({ grossSale: 100, operation, profile, rules: [draft, noSource], date: today });
  assert.equal(result.status, "unavailable");
});

test("calculates only a validated, in-force exact-scope rule and returns its source", () => {
  const result = calculateSale({ grossSale: 100, operation, profile, rules: [approvedRule()], date: today });
  assert.equal(result.status, "calculated");
  assert.equal(result.ratePercent, 5);
  assert.equal(result.amount, 5);
  assert.equal(result.components[0].source, "https://official.example.invalid/law");
});

test("blocks publication when review or tests are missing", () => {
  const result = publishRule(approvedRule({
    status: "proposed",
    review: { status: "pending" },
    validation: { testsPassed: false, testCases: [] }
  }));
  assert.equal(result.published, false);
  assert.ok(result.errors.length > 0);
});

test("blocks ambiguous duplicate rules for the same tax", () => {
  const result = calculateSale({
    grossSale: 100,
    operation,
    profile,
    rules: [approvedRule(), approvedRule({ id: "test-rule-2" })],
    date: today
  });
  assert.equal(result.status, "ambiguous");
});

test("does not apply rules outside their effective period", () => {
  const result = calculateSale({
    grossSale: 100,
    operation,
    profile,
    rules: [approvedRule({ effectiveTo: "2026-12-01" })],
    date: today
  });
  assert.equal(result.status, "unavailable");
});

test("compares today's rules with 2027 rules and returns the tax impact", () => {
  const currentRule = approvedRule({ id: "current" });
  const futureRule = approvedRule({
    id: "future",
    calculation: {
      type: "operation_rate",
      base: "gross_sale",
      ratePercent: 7,
      rounding: { mode: "half-up", scale: 2 }
    }
  });
  const result = comparePeriods({
    grossSale: 100,
    operation,
    profile,
    currentRules: [currentRule],
    futureRules: [futureRule],
    currentDate: today,
    futureDate: "2027-01-01"
  });
  assert.equal(result.status, "compared");
  assert.equal(result.rateDifferencePercentagePoints, 2);
  assert.equal(result.taxAmountDifference, 2);
});

test("does not claim a period comparison when either rule base is missing", () => {
  const result = comparePeriods({
    grossSale: 100,
    operation,
    profile,
    currentRules: [approvedRule()],
    futureRules: [],
    currentDate: today,
    futureDate: "2027-01-01"
  });
  assert.equal(result.status, "unavailable");
});

test("public catalog has no published rates until validated rules are added", () => {
  const catalog = require("./tax-rules.json");
  assert.equal(catalog.status, "no-approved-rules");
  assert.equal(catalog.calculationEnabled, false);
  assert.deepEqual(catalog.rules, []);
});

test("requires explicit regime scope, required inputs, calculation type, and rounding", () => {
  const legacyRule = approvedRule({
    calculation: { type: "percentage", base: "gross_sale", ratePercent: 5 }
  });
  assert.equal(publishRule(legacyRule).published, false);
  assert.ok(publishRule(legacyRule).errors.some((error) => /não suportado/.test(error)));

  const wildcardRule = approvedRule({
    scope: { ...approvedRule().scope, regime: "ANY" }
  });
  assert.equal(publishRule(wildcardRule).published, false);
});

test("net sale rules declare discounts, freight, and returns instead of defaulting them to zero", () => {
  const missingRuleInputs = approvedRule({
    calculation: { ...approvedRule().calculation, base: "net_sale" }
  });
  assert.equal(publishRule(missingRuleInputs).published, false);
  assert.ok(publishRule(missingRuleInputs).errors.some((error) => /operation\.discounts/.test(error)));

  const completeRule = approvedRule({
    calculation: { ...approvedRule().calculation, base: "net_sale" },
    requiredInputs: [
      "operation.grossSale",
      "operation.nature",
      "operation.buyerType",
      "operation.discounts",
      "operation.freight",
      "operation.returns"
    ]
  });
  const missingValues = calculateSale({
    grossSale: 100,
    operation: { ...operation, discounts: null, freight: null, returns: null },
    profile,
    rules: [completeRule],
    date: today
  });
  assert.equal(missingValues.status, "incomplete");
  assert.ok(missingValues.missing.includes("operation.discounts"));
});

test("calculates a progressive effective rate from an explicitly scoped table", () => {
  const rule = approvedRule({
    calculation: {
      type: "effective_revenue_rate",
      base: "gross_sale",
      brackets: [
        { upTo: 100000, nominalRatePercent: 5, deductionAmount: 0 },
        { upTo: 200000, nominalRatePercent: 8, deductionAmount: 3000 }
      ],
      rounding: { mode: "half-up", scale: 2 }
    },
    requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType", "profile.revenue12m"]
  });
  const result = calculateSale({ grossSale: 100, operation, profile, rules: [rule], date: today, datasetVersion: "test-v2" });
  assert.equal(result.status, "calculated");
  assert.equal(result.components[0].ratePercent, 5.5);
  assert.equal(result.components[0].amount, 5.5);
  assert.equal(result.components[0].formula.includes("parcela a deduzir"), true);
  assert.equal(result.components[0].inputs["profile.revenue12m"], profile.revenue12m);
  assert.equal(result.datasetVersion, "test-v2");
});

test("keeps period allocations separate from taxes calculated on the sale", () => {
  const rule = approvedRule({
    calculation: {
      type: "period_allocation",
      base: "gross_sale",
      allocationMethod: "gross_revenue_share",
      periodType: "month",
      rounding: { mode: "half-up", scale: 2 }
    },
    requiredInputs: [
      "operation.grossSale",
      "operation.nature",
      "operation.buyerType",
      "period.type",
      "period.grossRevenue",
      "period.taxAmount"
    ]
  });
  const result = calculateSale({
    grossSale: 100,
    operation,
    period: { type: "month", grossRevenue: 1000, taxAmount: 50 },
    profile,
    rules: [rule],
    date: today
  });
  assert.equal(result.status, "calculated");
  assert.equal(result.operationAmount, 0);
  assert.equal(result.allocatedPeriodAmount, 5);
  assert.equal(result.components[0].componentType, "period_allocation");
  assert.equal(result.ratePercent, null);
});

test("blocks invalid sale bases and reports missing required operation data", () => {
  const invalid = calculateSale({
    grossSale: 100,
    operation: { ...operation, discounts: 120 },
    profile,
    rules: [approvedRule()],
    date: today
  });
  assert.equal(invalid.status, "invalid");

  const negativeInput = calculateSale({
    grossSale: 100,
    operation,
    profile: { ...profile, revenue12m: -1 },
    rules: [approvedRule()],
    date: today
  });
  assert.equal(negativeInput.status, "invalid");

  const incomplete = calculateSale({
    grossSale: 100,
    operation: { ...operation, buyerType: "" },
    profile,
    rules: [approvedRule()],
    date: today
  });
  assert.equal(incomplete.status, "incomplete");
  assert.ok(incomplete.missing.includes("buyerType"));

  const missingQuantity = calculateSale({
    grossSale: 100,
    operation: { ...operation, quantity: null },
    profile,
    rules: [approvedRule({
      requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType", "operation.quantity"]
    })],
    date: today
  });
  assert.equal(missingQuantity.status, "incomplete");
  assert.ok(missingQuantity.missing.includes("operation.quantity"));
});

test("selects separately versioned rules by operation date across transition years", () => {
  const rules = [
    approvedRule({ id: "2026", effectiveFrom: "2026-01-01", effectiveTo: "2026-12-31" }),
    approvedRule({
      id: "2027",
      version: "2",
      effectiveFrom: "2027-01-01",
      effectiveTo: "2028-12-31",
      calculation: {
        type: "operation_rate",
        base: "gross_sale",
        ratePercent: 7,
        rounding: { mode: "half-up", scale: 2 }
      }
    }),
    approvedRule({
      id: "2029",
      version: "3",
      effectiveFrom: "2029-01-01",
      calculation: {
        type: "operation_rate",
        base: "gross_sale",
        ratePercent: 9,
        rounding: { mode: "half-up", scale: 2 }
      }
    })
  ];
  const years = ["2026-06-01", "2027-06-01", "2029-06-01", "2032-06-01", "2033-06-01"];
  const results = years.map((date) => calculateSale({ grossSale: 100, operation, profile, rules, date }));
  assert.deepEqual(results.map((result) => result.status), ["calculated", "calculated", "calculated", "calculated", "calculated"]);
  assert.deepEqual(results.map((result) => result.amount), [5, 7, 9, 9, 9]);
});
