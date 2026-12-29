"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateSale, comparePeriods, publishRule, roundAmount } = require("./tax-engine");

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
    coverage: {
      id: "test-scenario",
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
      requiredTaxes: ["TEST_TAX"],
      status: "approved",
      reviewer: "Test reviewer",
      reviewedAt: "2026-12-10",
      validation: { testsPassed: true, testCases: ["test-only"] }
    },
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
    },
    coverage: {
      ...approvedRule().coverage,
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
    }
  });
  const result = calculateSale({
    grossSale: 100,
    operation,
    profile: { regime: profile.regime, itemKind: profile.itemKind },
    rules: [scopedRule],
    date: today
  });
  assert.equal(result.status, "complete");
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
  assert.equal(result.status, "complete");
  assert.equal(result.ratePercent, 5);
  assert.equal(result.amount, 5);
  assert.equal(result.components[0].source, "https://official.example.invalid/law");
});

test("exposes a calculated tax component but blocks the operation total without validated coverage", () => {
  const result = calculateSale({
    grossSale: 100,
    operation,
    profile,
    rules: [approvedRule({ coverage: undefined })],
    date: today
  });
  assert.equal(result.status, "partial");
  assert.equal(result.components[0].status, "calculated");
  assert.equal(result.components[0].amount, 5);
  assert.equal(result.amount, undefined);
  assert.equal(result.coverage.status, "undefined");
});

test("blocks totals when an approved coverage declaration names an uncalculated tax", () => {
  const rule = approvedRule({
    coverage: {
      ...approvedRule().coverage,
      requiredTaxes: ["TEST_TAX", "OTHER_TAX"]
    }
  });
  const result = calculateSale({ grossSale: 100, operation, profile, rules: [rule], date: today });
  assert.equal(result.status, "partial");
  assert.deepEqual(result.coverage.missingTaxes, ["OTHER_TAX"]);
  assert.equal(result.amount, undefined);
});

test("blocks totals when the declared coverage scope differs from the matched rule scenario", () => {
  const wildcardScope = {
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
  };
  const rule = approvedRule({
    scope: wildcardScope,
    coverage: { ...approvedRule().coverage, scope: { ...wildcardScope, channel: "ecommerce" } }
  });
  const result = calculateSale({
    grossSale: 100,
    operation,
    profile: { regime: profile.regime, itemKind: profile.itemKind },
    rules: [rule],
    date: today
  });
  assert.equal(result.status, "partial");
  assert.equal(result.coverage.status, "scope-mismatch");
  assert.equal(result.amount, undefined);
});

test("rejects malformed or unreviewed tax coverage declarations", () => {
  for (const coverage of [
    { ...approvedRule().coverage, requiredTaxes: ["TEST_TAX", "TEST_TAX"] },
    { ...approvedRule().coverage, requiredTaxes: ["OTHER_TAX"] },
    { ...approvedRule().coverage, status: "pending" },
    { ...approvedRule().coverage, validation: { testsPassed: false, testCases: [] } }
  ]) {
    assert.equal(publishRule(approvedRule({ status: "proposed", coverage })).published, false);
  }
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

test("does not compare periods when component rules lack validated coverage", () => {
  const noCoverage = approvedRule({ coverage: undefined });
  const result = comparePeriods({
    grossSale: 100,
    operation,
    profile,
    currentRules: [noCoverage],
    futureRules: [approvedRule({ id: "future", coverage: undefined })],
    currentDate: today,
    futureDate: "2027-01-01"
  });
  assert.equal(result.status, "unavailable");
  assert.equal(result.current.status, "partial");
  assert.equal(result.future.status, "partial");
  assert.equal(result.current.amount, undefined);
  assert.equal(result.taxAmountDifference, undefined);
});

test("public catalog has no published rates until validated rules are added", () => {
  const catalog = require("./tax-rules.json");
  assert.equal(catalog.status, "no-approved-rules");
  assert.equal(catalog.calculationEnabled, false);
  assert.equal(catalog.autopublish, false);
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
  assert.equal(result.status, "complete");
  assert.equal(result.components[0].ratePercent, 5.5);
  assert.equal(result.components[0].amount, 5.5);
  assert.equal(result.components[0].formula.includes("parcela a deduzir"), true);
  assert.equal(result.components[0].inputs["profile.revenue12m"], profile.revenue12m);
  assert.equal(result.datasetVersion, "test-v2");
});

test("uses contiguous explicit progressive range boundaries", () => {
  const rule = approvedRule({
    calculation: {
      type: "effective_revenue_rate",
      base: "gross_sale",
      brackets: [
        { from: 0, upTo: 100000, nominalRatePercent: 5, deductionAmount: 0 },
        { from: 100000, upTo: 200000, nominalRatePercent: 8, deductionAmount: 3000 }
      ],
      rounding: { mode: "half-up", scale: 2 }
    },
    requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType", "profile.revenue12m"]
  });
  const atBoundary = calculateSale({
    grossSale: 100,
    operation,
    profile: { ...profile, revenue12m: 100000 },
    rules: [rule],
    date: today
  });
  const aboveBoundary = calculateSale({
    grossSale: 100,
    operation,
    profile: { ...profile, revenue12m: 100000.01 },
    rules: [rule],
    date: today
  });
  assert.equal(atBoundary.components[0].ratePercent, 5);
  assert.ok(Math.abs(aboveBoundary.components[0].ratePercent - (8 - 300000 / 100000.01)) < 1e-10);
});

test("rejects progressive brackets with invalid bounds, gaps, or unordered limits", () => {
  for (const brackets of [
    [{ from: 0, upTo: 100000, nominalRatePercent: 5, deductionAmount: 0 },
      { from: 110000, upTo: 200000, nominalRatePercent: 8, deductionAmount: 3000 }],
    [{ from: 0, upTo: 100000, nominalRatePercent: 5, deductionAmount: 0 },
      { from: 100000, upTo: 90000, nominalRatePercent: 8, deductionAmount: 3000 }],
    [{ from: -1, upTo: 100000, nominalRatePercent: 5, deductionAmount: 0 }],
    [null]
  ]) {
    const rule = approvedRule({
      status: "proposed",
      calculation: {
        type: "effective_revenue_rate",
        base: "gross_sale",
        brackets,
        rounding: { mode: "half-up", scale: 2 }
      },
      requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType", "profile.revenue12m"]
    });
    assert.equal(publishRule(rule).published, false);
    assert.ok(publishRule(rule).errors.some((error) => /faixas progressivas/.test(error)));
  }
});

test("rounds positive and negative exact ties half-up at scales zero through four", () => {
  for (let scale = 0; scale <= 4; scale += 1) {
    const midpoint = 1 + 0.5 / (10 ** scale);
    const expected = 1 + 1 / (10 ** scale);
    assert.equal(roundAmount(midpoint, scale), expected);
    assert.equal(roundAmount(-midpoint, scale), -expected);
  }
  assert.equal(roundAmount(1.005, 2), 1.01);
  assert.equal(roundAmount(-1.005, 2), -1.01);
  assert.equal(roundAmount(1.23454, 4), 1.2345);
  assert.equal(roundAmount(-1.23454, 4), -1.2345);
});

function decimalTotalRules(rates, scales = [3, 3], includeCoverage = true) {
  const taxes = ["TAX_A", "TAX_B"];
  const coverage = includeCoverage ? { ...approvedRule().coverage, requiredTaxes: taxes } : undefined;
  return taxes.map((tax, index) => approvedRule({
    id: `decimal-${index}`,
    tax,
    coverage,
    calculation: {
      type: "operation_rate",
      base: "gross_sale",
      ratePercent: rates[index],
      rounding: { mode: "half-up", scale: scales[index] }
    }
  }));
}

for (const [rates, expected] of [
  [[1.005, 1.01], 2.02],
  [[0.105, 0.105], 0.21],
  [[0.004, 0.004], 0.01],
  [[1.005, 1.005], 2.01]
]) {
  test(`sums components ${rates.join(" + ")} before rounding the subtotal`, () => {
    const result = calculateSale({ grossSale: 100, operation, profile, rules: decimalTotalRules(rates), date: today });
    assert.equal(result.status, "complete");
    assert.deepEqual(result.components.map((component) => component.amount), rates);
    assert.equal(result.operationAmount, expected);
    assert.equal(result.amount, expected);
  });
}

test("sums large components with different decimal scales exactly", () => {
  const result = calculateSale({
    grossSale: 1000000000,
    operation: { ...operation, grossSale: 1000000000 },
    profile,
    rules: decimalTotalRules([12.3456, 0.0000000005], [2, 4]),
    date: today
  });
  assert.equal(result.status, "complete");
  assert.deepEqual(result.components.map((component) => component.amount), [123456000, 0.005]);
  assert.equal(result.amount, 123456000.01);
});

test("keeps decimal component totals blocked without approved coverage", () => {
  const result = calculateSale({
    grossSale: 100, operation, profile, rules: decimalTotalRules([1.005, 1.01], [3, 3], false), date: today
  });
  assert.equal(result.status, "partial");
  assert.deepEqual(result.components.map((component) => component.amount), [1.005, 1.01]);
  assert.equal(result.amount, undefined);
  assert.equal(result.operationAmount, undefined);
});

test("sums period allocations exactly and preserves separate subtotal rounding", () => {
  const coverage = { ...approvedRule().coverage, requiredTaxes: ["SALE", "PERIOD_A", "PERIOD_B"] };
  const sale = approvedRule({ tax: "SALE", coverage, calculation: {
    type: "operation_rate", base: "gross_sale", ratePercent: 0.005, rounding: { mode: "half-up", scale: 3 }
  } });
  const periodRules = ["gross_sale", "net_sale"].map((base, index) => approvedRule({
    id: `period-${index}`, tax: `PERIOD_${index ? "B" : "A"}`, coverage,
    calculation: {
      type: "period_allocation", base, allocationMethod: "gross_revenue_share",
      periodType: "month", rounding: { mode: "half-up", scale: 3 }
    },
    requiredInputs: ["operation.grossSale", "operation.nature", "operation.buyerType",
      "operation.discounts", "operation.freight", "operation.returns",
      "period.type", "period.grossRevenue", "period.taxAmount"]
  }));
  const result = calculateSale({
    grossSale: 100, operation: { ...operation, discounts: 0.5 }, profile, rules: [sale, ...periodRules], date: today,
    period: { type: "month", grossRevenue: 100, taxAmount: 1.01 }
  });
  assert.equal(result.status, "complete");
  assert.deepEqual(result.components.map((component) => component.amount), [0.005, 1.01, 1.005]);
  assert.equal(result.operationAmount, 0.01);
  assert.equal(result.allocatedPeriodAmount, 2.02);
  assert.equal(result.amount, 2.03);
});

test("blocks malformed numeric inputs instead of coercing or defaulting them", () => {
  for (const input of [
    undefined,
    null,
    {},
    { grossSale: "100", operation: { ...operation, grossSale: undefined }, profile, rules: [approvedRule()], date: today },
    { grossSale: 100, operation: { ...operation, freight: "not-a-number" }, profile, rules: [approvedRule()], date: today },
    { grossSale: 100, operation, profile: { ...profile, revenue12m: "120000" }, rules: [approvedRule()], date: today }
  ]) {
    assert.doesNotThrow(() => calculateSale(input));
    assert.notEqual(calculateSale(input).status, "complete");
  }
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
  assert.equal(result.status, "complete");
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
  assert.deepEqual(results.map((result) => result.status), ["complete", "complete", "complete", "complete", "complete"]);
  assert.deepEqual(results.map((result) => result.amount), [5, 7, 9, 9, 9]);
});
