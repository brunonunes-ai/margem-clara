"use strict";

const REQUIRED_SCOPE_FIELDS = [
  "regime",
  "activityCode",
  "itemKind",
  "itemCode",
  "originState",
  "destinationState",
  "channel",
  "originMunicipality",
  "destinationMunicipality",
  "nature",
  "buyerType"
];

const SUPPORTED_INPUTS = new Set([
  ...REQUIRED_SCOPE_FIELDS.filter((field) => !["nature", "buyerType"].includes(field)).map((field) => `profile.${field}`),
  "profile.revenue12m",
  "profile.payroll12m",
  "operation.grossSale",
  "operation.discounts",
  "operation.freight",
  "operation.returns",
  "operation.nature",
  "operation.buyerType",
  "operation.quantity",
  "period.type",
  "period.grossRevenue",
  "period.taxAmount"
]);

const SALE_BASES = new Set(["gross_sale", "net_sale"]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function roundAmount(value, scale) {
  const factor = 10 ** scale;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function getInputValue(input, profile, operation, period) {
  const [group, field] = input.split(".");
  return ({ profile, operation, period })[group]?.[field];
}

function inputIsProvided(input, profile, operation, period) {
  const value = getInputValue(input, profile, operation, period);
  if (typeof value === "string") return value.trim().length > 0;
  return Number.isFinite(value) && value >= 0;
}

function getSaleBase(base, operation) {
  if (base === "gross_sale") return operation.grossSale;
  return operation.grossSale + operation.freight - operation.discounts - operation.returns;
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
    if (rule.scope.regime === "ANY") errors.push("A regra precisa identificar o regime tributário.");
  }

  if (!Array.isArray(rule.requiredInputs) || rule.requiredInputs.length === 0) {
    errors.push("A regra precisa declarar os dados de entrada obrigatórios.");
  } else {
    if (new Set(rule.requiredInputs).size !== rule.requiredInputs.length) {
      errors.push("A lista de dados obrigatórios contém duplicatas.");
    }
    for (const input of rule.requiredInputs) {
      if (!SUPPORTED_INPUTS.has(input)) errors.push(`Dado obrigatório não suportado: ${input}.`);
    }
    if (!rule.requiredInputs.includes("operation.grossSale")) {
      errors.push("A regra precisa declarar a venda bruta como dado obrigatório.");
    }
    if (rule.calculation?.base === "net_sale") {
      for (const input of ["operation.discounts", "operation.freight", "operation.returns"]) {
        if (!rule.requiredInputs.includes(input)) {
          errors.push(`A base líquida da venda precisa declarar ${input}.`);
        }
      }
    }
  }

  const calculation = rule.calculation;
  if (!calculation || typeof calculation !== "object") {
    errors.push("Fórmula ausente.");
  } else {
    if (!SALE_BASES.has(calculation.base)) errors.push("Base de cálculo por venda ausente ou não suportada.");
    if (!Number.isInteger(calculation.rounding?.scale) || calculation.rounding.scale < 0 || calculation.rounding.scale > 4 ||
        calculation.rounding?.mode !== "half-up") {
      errors.push("A regra precisa declarar arredondamento half-up com escala de 0 a 4 casas.");
    }

    if (calculation.type === "operation_rate") {
      if (!Number.isFinite(calculation.ratePercent) || calculation.ratePercent < 0 || calculation.ratePercent > 100) {
        errors.push("Percentual da regra por operação inválido.");
      }
    } else if (calculation.type === "effective_revenue_rate") {
      if (!rule.requiredInputs?.includes("profile.revenue12m")) {
        errors.push("A regra progressiva precisa declarar a receita bruta dos últimos 12 meses.");
      }
      if (!Array.isArray(calculation.brackets) || calculation.brackets.length === 0) {
        errors.push("A regra progressiva precisa ter faixas explícitas.");
      } else {
        let previousUpperBound = 0;
        for (const bracket of calculation.brackets) {
          if (!Number.isFinite(bracket.upTo) || bracket.upTo <= previousUpperBound ||
              !Number.isFinite(bracket.nominalRatePercent) || bracket.nominalRatePercent < 0 || bracket.nominalRatePercent > 100 ||
              !Number.isFinite(bracket.deductionAmount) || bracket.deductionAmount < 0) {
            errors.push("As faixas progressivas são inválidas ou não estão em ordem crescente.");
            break;
          }
          previousUpperBound = bracket.upTo;
        }
      }
    } else if (calculation.type === "period_allocation") {
      if (calculation.allocationMethod !== "gross_revenue_share") {
        errors.push("Método de rateio periódico ausente ou não suportado.");
      }
      for (const input of ["period.type", "period.grossRevenue", "period.taxAmount"]) {
        if (!rule.requiredInputs?.includes(input)) errors.push(`O rateio periódico precisa declarar ${input}.`);
      }
      if (!["month", "quarter", "year"].includes(calculation.periodType)) {
        errors.push("Periodicidade do rateio ausente ou não suportada.");
      }
    } else {
      errors.push("Tipo de cálculo ausente ou não suportado pelo motor.");
    }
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

function isInForce(rule, date) {
  return rule.status === "published" &&
    rule.effectiveFrom <= date &&
    (!rule.effectiveTo || rule.effectiveTo >= date);
}

function getScopeValue(field, profile, operation) {
  if (field === "nature" || field === "buyerType") return operation[field];
  return profile[field];
}

function matchScope(rule, profile, operation) {
  const missing = [];
  for (const field of REQUIRED_SCOPE_FIELDS) {
    const ruleValue = rule.scope[field];
    if (ruleValue === "ANY") continue;
    const value = getScopeValue(field, profile, operation);
    if (!isNonEmptyString(value)) missing.push(field);
    else if (ruleValue !== value) return { matches: false, missing: [] };
  }
  return { matches: missing.length === 0, missing };
}

function calculateComponent(rule, profile, operation, period) {
  const calculation = rule.calculation;
  const baseAmount = getSaleBase(calculation.base, operation);
  const scale = calculation.rounding.scale;
  let ratePercent = null;
  let amount;
  let componentType = "operation_tax";
  let formula;

  if (calculation.type === "operation_rate") {
    ratePercent = calculation.ratePercent;
    amount = roundAmount(baseAmount * ratePercent / 100, scale);
    formula = `${calculation.base} × ${ratePercent}%`;
  } else if (calculation.type === "effective_revenue_rate") {
    const revenue12m = profile.revenue12m;
    if (!Number.isFinite(revenue12m) || revenue12m <= 0) {
      return {
        status: "unavailable",
        message: "A receita acumulada é zero ou não permite selecionar uma faixa; não foi estimada uma alíquota."
      };
    }
    const bracket = calculation.brackets.find((candidate) => revenue12m <= candidate.upTo);
    if (!bracket) {
      return {
        status: "unavailable",
        message: "A receita acumulada está fora das faixas aprovadas; não foi estimada uma alíquota."
      };
    }
    ratePercent = Math.max(0, bracket.nominalRatePercent - bracket.deductionAmount * 100 / revenue12m);
    amount = roundAmount(baseAmount * ratePercent / 100, scale);
    formula = `(RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12; venda × alíquota efetiva`;
  } else {
    if (period.type !== calculation.periodType || period.grossRevenue <= 0 ||
        period.taxAmount < 0 || baseAmount > period.grossRevenue) {
      return {
        status: "unavailable",
        message: "Os dados do período não permitem ratear o tributo de forma válida."
      };
    }
    componentType = "period_allocation";
    amount = roundAmount(period.taxAmount * baseAmount / period.grossRevenue, scale);
    formula = `tributo do período × ${calculation.base} ÷ receita bruta do período`;
  }

  return {
    status: "calculated",
    component: {
      tax: rule.tax,
      ruleId: rule.id,
      version: rule.version,
      componentType,
      calculationType: calculation.type,
      base: calculation.base,
      baseAmount,
      ratePercent,
      amount,
      formula,
      inputs: Object.fromEntries(rule.requiredInputs.map((input) => [
        input,
        getInputValue(input, profile, operation, period)
      ])),
      rounding: { mode: calculation.rounding.mode, scale },
      source: rule.source.url,
      legalReference: rule.source.legalReference,
      effectiveFrom: rule.effectiveFrom,
      effectiveTo: rule.effectiveTo || null,
      sourceRetrievedAt: rule.source.retrievedAt,
      sourceDocumentId: rule.source.documentId || null
    }
  };
}

function calculateSale({ grossSale, profile, rules, date, operation = {}, period = {}, datasetVersion = null }) {
  const saleOperation = { ...operation, grossSale: operation.grossSale ?? grossSale };
  if (!Number.isFinite(saleOperation.grossSale) || saleOperation.grossSale < 0 ||
      ["discounts", "freight", "returns"].some((field) =>
        saleOperation[field] !== undefined &&
        saleOperation[field] !== null &&
        (!Number.isFinite(saleOperation[field]) || saleOperation[field] < 0)
      )) {
    return {
      status: "invalid",
      message: "Venda e descontos, frete e devoluções informados devem ser números iguais ou maiores que zero."
    };
  }
  if (saleOperation.quantity !== undefined && saleOperation.quantity !== null &&
      (!Number.isFinite(saleOperation.quantity) || saleOperation.quantity <= 0)) {
    return {
      status: "invalid",
      message: "A quantidade da operação precisa ser maior que zero."
    };
  }
  const numericInputs = [
    "profile.revenue12m",
    "profile.payroll12m",
    "period.grossRevenue",
    "period.taxAmount"
  ];
  for (const input of numericInputs) {
    const value = getInputValue(input, profile || {}, saleOperation, period || {});
    if (value !== undefined && value !== null && (!Number.isFinite(value) || value < 0)) {
      return {
        status: "invalid",
        message: `${input} deve ser um número igual ou maior que zero.`
      };
    }
  }
  if (getSaleBase("net_sale", saleOperation) < 0) {
    return {
      status: "invalid",
      message: "Descontos e devoluções não podem superar a venda bruta somada ao frete."
    };
  }

  if (!isISODate(date)) {
    return {
      status: "incomplete",
      message: "Informe uma data válida para selecionar as regras vigentes.",
      missing: ["date"]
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

  const saleProfile = profile || {};
  const salePeriod = period || {};
  const applicable = [];
  const missingInputs = new Set();
  for (const rule of candidates) {
    const scope = matchScope(rule, saleProfile, saleOperation);
    if (!scope.matches && scope.missing.length === 0) continue;
    scope.missing.forEach((field) => missingInputs.add(field));
    for (const input of rule.requiredInputs) {
      if (!inputIsProvided(input, saleProfile, saleOperation, salePeriod)) missingInputs.add(input);
    }
    if (scope.matches && rule.requiredInputs.every((input) =>
      inputIsProvided(input, saleProfile, saleOperation, salePeriod)
    )) applicable.push(rule);
  }
  if (missingInputs.size > 0) {
    return {
      status: "incomplete",
      message: "Faltam dados exigidos pelas regras fiscais aplicáveis.",
      missing: [...missingInputs]
    };
  }

  if (applicable.length === 0) {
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

  const components = [];
  for (const rule of byTax.values()) {
    const result = calculateComponent(rule, saleProfile, saleOperation, salePeriod);
    if (result.status !== "calculated") return result;
    components.push(result.component);
  }
  const operationAmount = roundAmount(components
    .filter((component) => component.componentType === "operation_tax")
    .reduce((total, component) => total + component.amount, 0), 2);
  const allocatedPeriodAmount = roundAmount(components
    .filter((component) => component.componentType === "period_allocation")
    .reduce((total, component) => total + component.amount, 0), 2);
  const amount = roundAmount(operationAmount + allocatedPeriodAmount, 2);
  const ratePercent = allocatedPeriodAmount === 0 && saleOperation.grossSale > 0
    ? operationAmount / saleOperation.grossSale * 100
    : null;

  return {
    status: "calculated",
    basis: saleOperation.grossSale,
    ratePercent,
    operationAmount,
    allocatedPeriodAmount,
    amount,
    components,
    datasetVersion,
    disclaimer: "Resultado orientativo restrito às regras publicadas e à fórmula suportada. Confirme com contador especializado."
  };
}

function comparePeriods({ grossSale, profile, currentRules, futureRules, currentDate, futureDate, operation, period, datasetVersion }) {
  const current = calculateSale({ grossSale, profile, rules: currentRules, date: currentDate, operation, period, datasetVersion });
  const future = calculateSale({ grossSale, profile, rules: futureRules, date: futureDate, operation, period, datasetVersion });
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
    rateDifferencePercentagePoints: Number.isFinite(current.ratePercent) && Number.isFinite(future.ratePercent)
      ? roundAmount(future.ratePercent - current.ratePercent, 6)
      : null,
    operationAmountDifference: future.operationAmount - current.operationAmount,
    allocatedPeriodAmountDifference: future.allocatedPeriodAmount - current.allocatedPeriodAmount,
    taxAmountDifference: future.amount - current.amount
  };
}

const taxEngine = {
  calculateSale,
  comparePeriods,
  isISODate,
  publishRule,
  validateRule
};

if (typeof module !== "undefined" && module.exports) module.exports = taxEngine;
if (typeof globalThis !== "undefined") globalThis.CalculadoraReformaTributariaTaxEngine = taxEngine;
