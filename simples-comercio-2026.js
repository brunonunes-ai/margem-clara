"use strict";

(function initializeSimplesComercio2026(global) {
  function cents(value) {
    if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
    const [whole, fraction = ""] = value.split(".");
    const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return Number.isSafeInteger(result) ? result : null;
  }

  function estimate(input) {
    if (typeof input.competence !== "string" || !/^2026-(0[1-9]|1[0-2])$/.test(input.competence)) {
      return { status: "unavailable", message: "Selecione uma competência de 2026." };
    }
    if (input.regime !== "simples-nacional" || input.kind !== "product" || input.eligible !== "yes") {
      return { status: "unavailable", message: "Confirme o regime, o produto e todas as condições do recorte." };
    }
    const revenue12m = cents(input.revenue12m);
    const monthlyRevenue = cents(input.monthlyRevenue);
    if (revenue12m === null || revenue12m <= 0 || revenue12m > 18000000 ||
        monthlyRevenue === null || monthlyRevenue <= 0 || monthlyRevenue > 18000000) {
      return { status: "unavailable", message: "Informe receitas positivas, com até dois centavos, limitadas a R$ 180.000,00." };
    }
    return {
      status: "estimated",
      competence: input.competence,
      rate: 4,
      amount: Math.round(monthlyRevenue * 4 / 100) / 100
    };
  }

  const api = { estimate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SimplesComercio2026 = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
