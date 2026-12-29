"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { estimate } = require("./simples-comercio-2026");

const valid = {
  competence: "2026-12", regime: "simples-nacional", kind: "product",
  eligible: "yes", revenue12m: "180000.00", regularRevenue: "10000.00", stRevenue: "0"
};

test("estimates ordinary and ICMS-ST revenues separately", () => {
  const first = estimate({ ...valid, stRevenue: "5000" });
  assert.equal(first.bracket, 1);
  assert.equal(first.effectiveRate, 4);
  assert.equal(first.regularAmount, 400);
  assert.equal(first.stAmount, 132);
  assert.equal(first.amount, 532);
  const third = estimate({ ...valid, revenue12m: "420000", stRevenue: "5000" });
  assert.equal(third.bracket, 3);
  assert.ok(Math.abs(third.effectiveRate - 6.2) < 1e-10);
  assert.equal(third.regularAmount, 620);
  assert.equal(third.stAmount, 206.15);
  assert.equal(third.amount, 826.15);
  assert.equal(estimate({ ...valid, regularRevenue: "0", stRevenue: "10.13" }).amount, 0.27);
  assert.equal(estimate({ ...valid, regularRevenue: "0", stRevenue: "6.25" }).amount, 0.17);
});

test("selects each supported bracket at its boundaries", () => {
  for (const [revenue12m, bracket] of [
    ["0.01", 1], ["180000", 1], ["180000.01", 2], ["360000", 2],
    ["360000.01", 3], ["720000", 3], ["720000.01", 4],
    ["1800000", 4], ["1800000.01", 5], ["3600000", 5]
  ]) {
    assert.equal(estimate({ ...valid, revenue12m }).bracket, bracket, revenue12m);
  }
  assert.equal(estimate({ ...valid, revenue12m: "360000" }).regularAmount, 565);
  assert.equal(estimate({ ...valid, revenue12m: "1800000" }).regularAmount, 945);
  assert.equal(estimate({ ...valid, revenue12m: "3600000" }).regularAmount, 1187.5);
  assert.equal(estimate({ ...valid, revenue12m: "360000", stRevenue: "5000" }).stAmount, 186.45);
  assert.equal(estimate({ ...valid, revenue12m: "1800000", stRevenue: "5000" }).stAmount, 314.21);
  assert.equal(estimate({ ...valid, revenue12m: "3600000", stRevenue: "5000" }).stAmount, 394.84);
});

test("blocks unsupported periods, situations and invalid or missing segment revenues", () => {
  for (const change of [
    { competence: "2027-01" }, { competence: "2026-13" }, { competence: undefined },
    { regime: "mei" }, { kind: "service" }, { eligible: "" },
    { revenue12m: "3600000.01" }, { revenue12m: "0" },
    { regularRevenue: "3600000", stRevenue: "0.01" },
    { regularRevenue: "0", stRevenue: "0" }, { regularRevenue: "" }, { stRevenue: "" },
    { stRevenue: "1.999" }, { stRevenue: "-1" }
  ]) {
    assert.equal(estimate({ ...valid, ...change }).status, "unavailable", JSON.stringify(change));
  }
});

test("returns unavailable for missing, null, empty, and invalid input objects", () => {
  for (const input of [undefined, null, {}, [], "invalid"]) {
    assert.doesNotThrow(() => estimate(input));
    assert.equal(estimate(input).status, "unavailable");
    assert.match(estimate(input).message, /premissas válidas|competência|regime/);
  }
});
