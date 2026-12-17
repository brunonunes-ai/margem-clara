"use strict";

const REQUIRED_SCOPE_FIELDS = [
  "regime",
  "activityCode",
  "itemKind",
  "itemCode",
  "originState",
  "destinationState",
  "channel"
];

const SUPPORTED_CALCULATION = {
  type: "percentage",
  base: "gross_sale"
};

const SIMPLE_COMMERCE_ANNEX_I = [
  { maximumRevenue: 180000, nominalRate: 4, deduction: 0 },
  { maximumRevenue: 360000, nominalRate: 7.3, deduction: 5940 },
  { maximumRevenue: 720000, nominalRate: 9.5, deduction: 13860 },
  { maximumRevenue: 1800000, nominalRate: 10.7, deduction: 22500 },
  { maximumRevenue: 3600000, nominalRate: 14.3, deduction: 87300 }
];

const SIMPLE_COMMERCE_SOURCE = {
  url: "https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm",
  title: "Lei Complementar nº 123/2006",
  legalReference: "Lei Complementar nº 123/2006, art. 18 e Anexo I",
  effectiveFrom: "2018-01-01",
  effectiveTo: "2026-12-31"
};

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function validateRule(rule) {
  const errors = [];
  if (!rule || typeof rule !== "object") {
    return ["A regra precisa ser um objeto."];
  }

  for (const field of ["id", "version", "tax", "effectiveFrom"]) {
    if (!isNonEmptyString(rule[field])) errors.push(`Campo obrigatório ausente: ${field}.`);
  }
  if (rule.effectiveFrom && !isISODate(rule.effectiveFrom)) errors.push("Data inicial de vigência inválida.");
  if (rule.effectiveTo && !isISODate(rule.effectiveTo)) errors.push("Data final de vigência inválida.");

  if (!rule.scope || typeof rule.scope !== "object") {
    errors.push("Escopo fiscal ausente.");
  } else {
    for (const field of REQUIRED_SCOPE_FIELDS) {
      if (!isNonEmptyString(rule.scope[field])) errors.push(`Escopo sem ${field}.`);
    }
  }

  if (
    !rule.calculation ||
    rule.calculation.type !== SUPPORTED_CALCULATION.type ||
    rule.calculation.base !== SUPPORTED_CALCULATION.base ||
    !Number.isFinite(rule.calculation.ratePercent) ||
    rule.calculation.ratePercent < 0 ||
    rule.calculation.ratePercent > 100
  ) {
    errors.push("Fórmula ausente ou não suportada pelo protótipo do motor.");
  }

  const source = rule.source;
  let validSourceUrl = false;
  try {
    validSourceUrl = new URL(source?.url).protocol === "https:";
  } catch {
    validSourceUrl = false;
  }
  if (!validSourceUrl) {
    errors.push("A regra precisa de uma URL HTTPS da fonte.");
  }
  for (const field of ["title", "legalReference", "retrievedAt"]) {
    if (!isNonEmptyString(source?.[field])) errors.push(`Referência da fonte sem ${field}.`);
  }
  if (source?.retrievedAt && !isISODate(source.retrievedAt)) errors.push("Data de consulta da fonte inválida.");

  if (rule.effectiveTo && rule.effectiveTo < rule.effectiveFrom) {
    errors.push("A vigência final não pode anteceder a vigência inicial.");
  }

  if (rule.status === "published") {
    if (rule.review?.status !== "approved") errors.push("Regra publicada sem aprovação registrada.");
    if (!isNonEmptyString(rule.review?.reviewer)) errors.push("Revisor responsável não informado.");
    if (!isNonEmptyString(rule.review?.reviewedAt)) errors.push("Data da revisão não informada.");
    if (rule.review?.reviewedAt && !isISODate(rule.review.reviewedAt)) errors.push("Data da revisão inválida.");
    if (rule.validation?.testsPassed !== true) errors.push("Testes da regra não aprovados.");
    if (!Array.isArray(rule.validation?.testCases) || rule.validation.testCases.length === 0) {
      errors.push("A regra precisa ter casos de teste registrados.");
    }
  }

  return errors;
}

function publishRule(rule) {
  const candidate = { ...rule, status: "published" };
  const errors = validateRule(candidate);
  if (errors.length > 0) {
    return { published: false, errors };
  }
  return { published: true, rule: candidate };
}

function calculateSimpleCommerce({
  grossSale,
  revenue12m,
  ordinarySaleConfirmed,
  date,
  regime,
  itemKind,
  companyRegimeConfirmed,
  activityCode
}) {
  if (!Number.isFinite(grossSale) || grossSale < 0) {
    return {
      status: "invalid",
      message: "O valor da venda precisa ser um número igual ou maior que zero."
    };
  }

  if (!isNonEmptyString(date) || !isISODate(date)) {
    return {
      status: "incomplete",
      message: "Informe uma data válida para selecionar a tabela do Simples Nacional."
    };
  }

  if (date < SIMPLE_COMMERCE_SOURCE.effectiveFrom || date > SIMPLE_COMMERCE_SOURCE.effectiveTo) {
    return {
      status: "unavailable",
      message: "A tabela do Anexo I publicada aqui só cobre operações de 2018 a 2026."
    };
  }

  if (regime !== "simples-nacional" || itemKind !== "product") {
    return {
      status: "unavailable",
      message: "Esta etapa cobre somente venda de produtos por empresa do Simples Nacional."
    };
  }

  if (companyRegimeConfirmed !== true || !isNonEmptyString(activityCode)) {
    return {
      status: "incomplete",
      message: "Consulte o CNPJ para confirmar o Simples Nacional e preencher o CNAE principal.",
      missing: ["confirmação do regime pelo CNPJ", "CNAE"]
    };
  }

  if (!Number.isFinite(revenue12m) || revenue12m <= 0) {
    return {
      status: "incomplete",
      message: "Informe a receita bruta acumulada nos 12 meses anteriores (RBT12), conforme o PGDAS-D.",
      missing: ["RBT12"]
    };
  }

  if (revenue12m > SIMPLE_COMMERCE_ANNEX_I[4].maximumRevenue) {
    return {
      status: "unavailable",
      message: "A RBT12 ultrapassa R$ 3.600.000; o sublimite de ICMS pode exigir recolhimento fora do DAS."
    };
  }

  if (ordinarySaleConfirmed !== true) {
    return {
      status: "incomplete",
      message: "Confirme que esta venda não está sujeita a ST, tributação monofásica ou antecipação com encerramento.",
      missing: ["confirmação de venda sem ST/monofásico"]
    };
  }

  const bracket = SIMPLE_COMMERCE_ANNEX_I.find((row) => revenue12m <= row.maximumRevenue);
  const ratePercent = bracket.nominalRate - bracket.deduction / revenue12m * 100;
  const amount = Math.round((grossSale * ratePercent / 100 + Number.EPSILON) * 100) / 100;

  return {
    status: "calculated",
    basis: grossSale,
    ratePercent,
    amount,
    method: "simple-national-annex-i",
    bracket: {
      maximumRevenue: bracket.maximumRevenue,
      nominalRatePercent: bracket.nominalRate,
      deduction: bracket.deduction
    },
    components: [{
      tax: "DAS Simples Nacional — Anexo I",
      ruleId: "lc-123-2006-annex-i",
      version: "LC 123/2006, Anexo I",
      ratePercent,
      amount,
      source: SIMPLE_COMMERCE_SOURCE.url,
      legalReference: SIMPLE_COMMERCE_SOURCE.legalReference,
      effectiveFrom: SIMPLE_COMMERCE_SOURCE.effectiveFrom,
      effectiveTo: SIMPLE_COMMERCE_SOURCE.effectiveTo
    }],
    disclaimer: "Valor proporcional estimado para esta venda com a alíquota efetiva do Anexo I; não substitui a apuração mensal no PGDAS-D. Exclusões e exceções não estão cobertas."
  };
}

function isInForce(rule, date) {
  return rule.status === "published" &&
    rule.effectiveFrom <= date &&
    (!rule.effectiveTo || rule.effectiveTo >= date);
}

function matchesScope(rule, profile) {
  return REQUIRED_SCOPE_FIELDS.every((field) => {
    const ruleValue = rule.scope[field];
    return ruleValue === "ANY" || ruleValue === profile[field];
  });
}

function calculateSale({ grossSale, profile, rules, date }) {
  if (!Number.isFinite(grossSale) || grossSale < 0) {
    return {
      status: "invalid",
      message: "O valor bruto da venda precisa ser um número igual ou maior que zero."
    };
  }

  if (!isNonEmptyString(date)) {
    return {
      status: "incomplete",
      message: "Informe a data da operação para selecionar as regras vigentes."
    };
  }

  const candidates = (Array.isArray(rules) ? rules : []).filter((rule) =>
    validateRule(rule).length === 0 &&
    isInForce(rule, date)
  );

  if (candidates.length === 0) {
    return {
      status: "unavailable",
      message: "Não há regra publicada e validada para este cenário. Não foi calculada uma alíquota.",
      missing: ["regra fiscal aprovada para o escopo e a data informados"]
    };
  }

  const applicable = candidates.filter((rule) => matchesScope(rule, profile || {}));
  if (applicable.length === 0) {
    const missingProfile = [...new Set(candidates.flatMap((rule) =>
      REQUIRED_SCOPE_FIELDS.filter((field) =>
        rule.scope[field] !== "ANY" && !isNonEmptyString(profile?.[field])
      )
    ))];
    if (missingProfile.length > 0) {
      return {
        status: "incomplete",
        message: "Faltam dados do perfil exigidos pelas regras disponíveis.",
        missing: missingProfile
      };
    }
    return {
      status: "unavailable",
      message: "As regras publicadas não correspondem ao escopo informado.",
      missing: ["regra fiscal aprovada para o escopo e a data informados"]
    };
  }

  const byTax = new Map();
  for (const rule of applicable) {
    if (byTax.has(rule.tax)) {
      return {
        status: "ambiguous",
        message: `Há mais de uma regra vigente para ${rule.tax}; o cálculo foi bloqueado.`,
        ruleIds: applicable.filter((candidate) => candidate.tax === rule.tax).map((candidate) => candidate.id)
      };
    }
    byTax.set(rule.tax, rule);
  }

  const components = [...byTax.values()].map((rule) => ({
    tax: rule.tax,
    ruleId: rule.id,
    version: rule.version,
    ratePercent: rule.calculation.ratePercent,
    amount: grossSale * rule.calculation.ratePercent / 100,
    source: rule.source.url,
    legalReference: rule.source.legalReference,
    effectiveFrom: rule.effectiveFrom,
    effectiveTo: rule.effectiveTo || null,
    sourceRetrievedAt: rule.source.retrievedAt,
    sourceDocumentId: rule.source.documentId || null
  }));
  const ratePercent = components.reduce((total, component) => total + component.ratePercent, 0);
  const amount = components.reduce((total, component) => total + component.amount, 0);

  return {
    status: "calculated",
    basis: grossSale,
    ratePercent,
    amount,
    components,
    disclaimer: "Resultado orientativo restrito às regras publicadas e à fórmula suportada. Confirme com contador especializado."
  };
}

function comparePeriods({ grossSale, profile, currentRules, futureRules, currentDate, futureDate }) {
  const current = calculateSale({ grossSale, profile, rules: currentRules, date: currentDate });
  const future = calculateSale({ grossSale, profile, rules: futureRules, date: futureDate });
  if (current.status !== "calculated" || future.status !== "calculated") {
    return {
      status: "unavailable",
      current,
      future,
      message: "A comparação exige regras publicadas e validadas para os dois períodos."
    };
  }

  return {
    status: "compared",
    current,
    future,
    rateDifferencePercentagePoints: future.ratePercent - current.ratePercent,
    taxAmountDifference: future.amount - current.amount
  };
}

const taxEngine = {
  calculateSale,
  calculateSimpleCommerce,
  comparePeriods,
  publishRule,
  validateRule
};

if (typeof module !== "undefined" && module.exports) module.exports = taxEngine;
if (typeof globalThis !== "undefined") globalThis.CalculadoraReformaTributariaTaxEngine = taxEngine;
