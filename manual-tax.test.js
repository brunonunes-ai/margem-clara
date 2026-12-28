"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { estimate } = require("./manual-tax");

test("estimates tax and contribution using the entered rate and selected sale price", () => {
  const result = estimate({ price: 100, contribution: 40, rate: "12.5" });
  assert.equal(result.status, "estimated");
  assert.equal(result.tax, 12.5);
  assert.equal(result.afterTax, 27.5);
  assert.ok(Math.abs(result.margin - 27.5) < 1e-10);
  assert.equal(estimate({ price: 100, contribution: 40, rate: "0" }).tax, 0);
  assert.equal(estimate({ price: 100, contribution: 10, rate: "100" }).afterTax, -90);
});

test("does not turn blank, invalid or out-of-range values into a tax estimate", () => {
  assert.equal(estimate({ price: 100, contribution: 40, rate: "" }).status, "missing-rate");
  for (const rate of ["-1", "101", "abc", "Infinity"]) {
    assert.equal(estimate({ price: 100, contribution: 40, rate }).status, "invalid-rate");
  }
  for (const price of [0, -1, NaN, Infinity]) {
    assert.equal(estimate({ price, contribution: 40, rate: "10" }).status, "invalid-price");
  }
  assert.equal(estimate({ price: 100, contribution: NaN, rate: "10" }).status, "invalid-price");
  assert.equal(estimate({ price: 1e308, contribution: -1e308, rate: "100" }).status, "invalid-price");
});
