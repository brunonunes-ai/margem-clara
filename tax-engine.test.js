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
  companyCnpj: "11222333000181",
  revenue12m: 120000,
  payroll12m: 24000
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
      channel: profile.channel
    },
    calculation: { type: "percentage", base: "gross_sale", ratePercent: 5 },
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

test("generic public rules calculate without requiring irrelevant company details", () => {
  const genericRule = approvedRule({
    scope: {
      regime: "ANY",
      activityCode: "ANY",
      itemKind: "ANY",
      itemCode: "ANY",
      originState: "ANY",
      destinationState: "ANY",
      channel: "ANY"
    }
  });
  const result = calculateSale({
    grossSale: 100,
    profile: {},
    rules: [genericRule],
    date: today
  });
  assert.equal(result.status, "calculated");
  assert.equal(result.amount, 5);
});

test("a rule with a specific scope still requires that scope to be provided", () => {
  const result = calculateSale({
    grossSale: 100,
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
  const result = calculateSale({ grossSale: 100, profile, rules: [draft, noSource], date: today });
  assert.equal(result.status, "unavailable");
});

test("calculates only a validated, in-force exact-scope rule and returns its source", () => {
  const result = calculateSale({ grossSale: 100, profile, rules: [approvedRule()], date: today });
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
    profile,
    rules: [approvedRule(), approvedRule({ id: "test-rule-2" })],
    date: today
  });
  assert.equal(result.status, "ambiguous");
});

test("does not apply rules outside their effective period", () => {
  const result = calculateSale({
    grossSale: 100,
    profile,
    rules: [approvedRule({ effectiveTo: "2026-12-01" })],
    date: today
  });
  assert.equal(result.status, "unavailable");
});

test("compares today's rules with 2027 rules and returns the tax impact", () => {
  const currentRule = approvedRule({ id: "current", calculation: { type: "percentage", base: "gross_sale", ratePercent: 5 } });
  const futureRule = approvedRule({ id: "future", calculation: { type: "percentage", base: "gross_sale", ratePercent: 7 } });
  const result = comparePeriods({
    grossSale: 100,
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
    profile,
    currentRules: [approvedRule()],
    futureRules: [],
    currentDate: today,
    futureDate: "2027-01-01"
  });
  assert.equal(result.status, "unavailable");
});

test("compares provisional public CBS and IBS rates for 2026 and 2027", () => {
  const catalog = require("./tax-rules.json");
  const result = comparePeriods({
    grossSale: 100,
    profile,
    currentRules: catalog.rules,
    futureRules: catalog.rules,
    currentDate: "2026-12-17",
    futureDate: "2027-01-01"
  });
  assert.equal(result.status, "compared");
  assert.equal(result.current.ratePercent, 1);
  assert.equal(result.future.ratePercent, 0.9);
});
