"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { estimate } = require("./simples-comercio-2026");

const valid = {
  competence: "2026-12", regime: "simples-nacional", kind: "product",
  eligible: "yes", revenue12m: "180000.00", monthlyRevenue: "10000.00"
};

test("estimates monthly unified DAS at 4% within the explicit first-band scope", () => {
  assert.deepEqual(estimate(valid), { status: "estimated", competence: "2026-12", rate: 4, amount: 400 });
  assert.equal(estimate({ ...valid, monthlyRevenue: "10.13" }).amount, 0.41);
});

test("blocks unsupported periods, situations and malformed or out-of-scope revenues", () => {
  for (const change of [
    { competence: "2027-01" }, { competence: "2026-13" }, { competence: undefined },
    { regime: "mei" }, { kind: "service" }, { eligible: "" },
    { revenue12m: "180000.01" }, { revenue12m: "0" },
    { monthlyRevenue: "180000.01" }, { monthlyRevenue: "" },
    { monthlyRevenue: "1.999" }, { monthlyRevenue: "-1" }
  ]) {
    assert.equal(estimate({ ...valid, ...change }).status, "unavailable", JSON.stringify(change));
  }
});
