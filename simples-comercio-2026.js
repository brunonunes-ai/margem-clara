"use strict";

(function initializeSimplesComercio2026(global) {
  const brackets = [
    { limit: 18000000, rateBasisPoints: 400, deduction: 0, icmsBasisPoints: 3400 },
    { limit: 36000000, rateBasisPoints: 730, deduction: 594000, icmsBasisPoints: 3400 },
    { limit: 72000000, rateBasisPoints: 950, deduction: 1386000, icmsBasisPoints: 3350 },
    { limit: 180000000, rateBasisPoints: 1070, deduction: 2250000, icmsBasisPoints: 3350 },
    { limit: 360000000, rateBasisPoints: 1430, deduction: 8730000, icmsBasisPoints: 3350 }
  ];

  function cents(value) {
    if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
    const [whole, fraction = ""] = value.split(".");
    const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return Number.isSafeInteger(result) ? result : null;
  }

  function estimate(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { status: "unavailable", message: "Informe as premissas válidas para estimar o DAS." };
    }
    if (typeof input.competence !== "string" || !/^2026-(0[1-9]|1[0-2])$/.test(input.competence)) {
      return { status: "unavailable", message: "Selecione uma competência de 2026." };
    }
    if (input.regime !== "simples-nacional" || input.kind !== "product" || input.eligible !== "yes") {
      return { status: "unavailable", message: "Confirme o regime, o produto e todas as condições do recorte." };
    }
    const revenue12m = cents(input.revenue12m);
    const regularRevenue = cents(input.regularRevenue);
    const stRevenue = cents(input.stRevenue);
    if (revenue12m === null || revenue12m <= 0 || revenue12m > 360000000 ||
        regularRevenue === null || stRevenue === null ||
        regularRevenue + stRevenue <= 0 || regularRevenue + stRevenue > 360000000) {
      return { status: "unavailable", message: "Informe a receita dos 12 meses anteriores e as duas receitas mensais, com até dois centavos. A receita de 12 meses e a soma mensal devem ser positivas e de até R$ 3.600.000,00; informe zero quando não houver receita em um segmento." };
    }
    const index = brackets.findIndex((bracket) => revenue12m <= bracket.limit);
    const bracket = brackets[index];
    const numerator = BigInt(revenue12m) * BigInt(bracket.rateBasisPoints) - BigInt(bracket.deduction) * 10000n;
    const denominator = BigInt(revenue12m) * 10000n;
    const roundRatio = (value, divisor) => (value * 2n + divisor) / (divisor * 2n);
    const regularCents = roundRatio(BigInt(regularRevenue) * numerator, denominator);
    const stCents = roundRatio(
      BigInt(stRevenue) * numerator * BigInt(10000 - bracket.icmsBasisPoints),
      denominator * 10000n
    );
    return {
      status: "estimated",
      competence: input.competence,
      bracket: index + 1,
      nominalRate: bracket.rateBasisPoints / 100,
      deduction: bracket.deduction / 100,
      effectiveRate: Number(numerator) / Number(denominator) * 100,
      icmsShare: bracket.icmsBasisPoints / 100,
      regularAmount: Number(regularCents) / 100,
      stAmount: Number(stCents) / 100,
      amount: Number(regularCents + stCents) / 100
    };
  }

  const api = { estimate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.SimplesComercio2026 = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
