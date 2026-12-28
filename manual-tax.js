"use strict";

(function initializeManualTax(global) {
  function estimate({ price, contribution, rate }) {
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(contribution)) {
      return { status: "invalid-price" };
    }
    if (typeof rate !== "string" || rate.trim() === "") return { status: "missing-rate" };
    const percentage = Number(rate);
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      return { status: "invalid-rate" };
    }
    const tax = price * (percentage / 100);
    const afterTax = contribution - tax;
    const margin = afterTax / price * 100;
    if (![tax, afterTax, margin].every(Number.isFinite)) return { status: "invalid-price" };
    return { status: "estimated", percentage, tax, afterTax, margin };
  }

  const api = { estimate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.ManualTax = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
