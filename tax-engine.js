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
const NUMERIC_INPUTS = new Set([
  "profile.revenue12m",
  "profile.payroll12m",
  "operation.grossSale",
  "operation.discounts",
  "operation.freight",
  "operation.returns",
  "operation.quantity",
  "period.grossRevenue",
  "period.taxAmount"
]);

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function decimalFraction(value) {
  if (!Number.isFinite(value)) return null;
  const [mantissa, exponentText = "0"] = value.toString().split("e");
  const exponent = Number(exponentText);
  const negative = mantissa.startsWith("-");
  const unsigned = negative ? mantissa.slice(1) : mantissa;
  const [whole, fraction = ""] = unsigned.split(".");
  let numerator = BigInt(`${whole}${fraction}`);
  const scale = fraction.length - exponent;
  let denominator = 1n;
  if (scale > 0) denominator = 10n ** BigInt(scale);
  else if (scale < 0) numerator *= 10n ** BigInt(-scale);
  if (negative) numerator = -numerator;
  return { numerator, denominator };
}

function multiplyFractions(left, right) {
  return { numerator: left.numerator * right.numerator, denominator: left.denominator * right.denominator };
}

function divideFractions(left, right) {
  if (right.numerator === 0n) return null;
  const sign = right.numerator < 0n ? -1n : 1n;
  return {
    numerator: left.numerator * right.denominator * sign,
    denominator: left.denominator * (right.numerator * sign)
  };
}

function addFractions(left, right) {
  return {
    numerator: left.numerator * right.denominator + right.numerator * left.denominator,
    denominator: left.denominator * right.denominator
  };
}

function subtractFractions(left, right) {
  return addFractions(left, { numerator: -right.numerator, denominator: right.denominator });
}

function fractionToNumber(value) {
  return Number(value.numerator) / Number(value.denominator);
}

function roundFractionValue(value, scale) {
  const scaledNumerator = value.numerator * 10n ** BigInt(scale);
  const negative = scaledNumerator < 0n;
  const absolute = negative ? -scaledNumerator : scaledNumerator;
  let rounded = absolute / value.denominator;
  if ((absolute % value.denominator) * 2n >= value.denominator) rounded += 1n;
  const signed = negative ? -rounded : rounded;
  return { numerator: signed, denominator: 10n ** BigInt(scale) };
}

function roundFraction(value, scale) {
  return fractionToNumber(roundFractionValue(value, scale));
}

function roundAmount(value, scale) {
  if (!Number.isInteger(scale) || scale < 0 || scale > 6) return NaN;
  const fraction = decimalFraction(value);
  return fraction ? roundFraction(fraction, scale) : NaN;
}

function getInputValue(input, profile, operation, period) {
  const [group, field] = input.split(".");
  return ({ profile, operation, period })[group]?.[field];
}

function inputIsProvided(input, profile, operation, period) {
  const value = getInputValue(input, profile, operation, period);
  if (NUMERIC_INPUTS.has(input)) return Number.isFinite(value) && value >= 0;
  if (typeof value === "string") return value.trim().length > 0;
  return false;
}

function getSaleBaseFraction(base, operation) {
  const grossSale = decimalFraction(operation.grossSale);
  if (!grossSale) return null;
  if (base === "gross_sale") return grossSale;
  const freight = decimalFraction(operation.freight ?? 0);
  const discounts = decimalFraction(operation.discounts ?? 0);
  const returns = decimalFraction(operation.returns ?? 0);
  if (!freight || !discounts || !returns) return null;
  return subtractFractions(addFractions(grossSale, freight), addFractions(discounts, returns));
}

function validateCoverageDeclaration(coverage, tax) {
  const errors = [];
  if (coverage === undefined) return errors;
  if (!coverage || typeof coverage !== "object" || Array.isArray(coverage)) {
    return ["A declaração de cobertura tributária precisa ser um objeto."];
  }
  if (!isNonEmptyString(coverage.id)) errors.push("A cobertura tributária precisa de um identificador.");
  if (!coverage.scope || typeof coverage.scope !== "object" || Array.isArray(coverage.scope)) {
    errors.push("A cobertura tributária precisa declarar o escopo do cenário.");
  } else {
    for (const field of REQUIRED_SCOPE_FIELDS) {
      if (!isNonEmptyString(coverage.scope[field])) errors.push(`Escopo da cobertura sem ${field}.`);
    }
    if (coverage.scope.regime === "ANY") errors.push("A cobertura precisa identificar o regime tributário.");
  }
  if (!Array.isArray(coverage.requiredTaxes) || coverage.requiredTaxes.length === 0 ||
      coverage.requiredTaxes.some((requiredTax) => !isNonEmptyString(requiredTax))) {
    errors.push("A cobertura tributária precisa declarar os tributos exigidos.");
  } else {
    if (new Set(coverage.requiredTaxes).size !== coverage.requiredTaxes.length) {
      errors.push("A lista de tributos exigidos pela cobertura contém duplicatas.");
    }
    if (!coverage.requiredTaxes.includes(tax)) {
      errors.push("A cobertura tributária precisa incluir o tributo da regra.");
    }
  }
  if (coverage.status !== "approved" || !isNonEmptyString(coverage.reviewer) ||
      !isISODate(coverage.reviewedAt)) {
    errors.push("A cobertura tributária precisa de aprovação e revisão registradas.");
  }
  if (coverage.validation?.testsPassed !== true || !Array.isArray(coverage.validation?.testCases) ||
      coverage.validation.testCases.length === 0) {
    errors.push("A cobertura tributária precisa de casos de teste aprovados.");
  }
  return errors;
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
  errors.push(...validateCoverageDeclaration(rule.coverage, rule.tax));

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
        const hasExplicitLowerBounds = calculation.brackets.some((bracket) =>
          bracket && typeof bracket === "object" && bracket.from !== undefined
        );
        for (const bracket of calculation.brackets) {
          if (!bracket || typeof bracket !== "object" || Array.isArray(bracket) ||
              !Number.isFinite(bracket.upTo) || bracket.upTo <= previousUpperBound ||
              (hasExplicitLowerBounds && (!Number.isFinite(bracket.from) || bracket.from !== previousUpperBound)) ||
              !Number.isFinite(bracket.nominalRatePercent) || bracket.nominalRatePercent < 0 || bracket.nominalRatePercent > 100 ||
              !Number.isFinite(bracket.deductionAmount) || bracket.deductionAmount < 0) {
            errors.push("As faixas progressivas são inválidas, não estão em ordem crescente ou contêm lacunas.");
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
  const baseFraction = getSaleBaseFraction(calculation.base, operation);
  if (!baseFraction || baseFraction.numerator < 0n) {
    return {
      status: "unavailable",
      message: "A base de cálculo da regra é inválida ou negativa."
    };
  }
  const baseAmount = fractionToNumber(baseFraction);
  if (!Number.isFinite(baseAmount)) {
    return { status: "unavailable", message: "A base de cálculo excede o intervalo numérico suportado." };
  }
  const scale = calculation.rounding.scale;
  let ratePercent = null;
  let amountFraction;
  let componentType = "operation_tax";
  let formula;

  if (calculation.type === "operation_rate") {
    ratePercent = calculation.ratePercent;
    const rateFraction = decimalFraction(ratePercent);
    const percentageAmount = divideFractions(
      multiplyFractions(baseFraction, rateFraction),
      { numerator: 100n, denominator: 1n }
    );
    amountFraction = roundFractionValue(percentageAmount, scale);
    formula = `${calculation.base} × ${ratePercent}%`;
  } else if (calculation.type === "effective_revenue_rate") {
    const revenue12m = decimalFraction(profile.revenue12m);
    if (!revenue12m || revenue12m.numerator <= 0n) {
      return {
        status: "unavailable",
        message: "A receita acumulada é zero ou não permite selecionar uma faixa; não foi estimada uma alíquota."
      };
    }
    const revenue12mAmount = fractionToNumber(revenue12m);
    const bracket = calculation.brackets.find((candidate) =>
      revenue12mAmount > (candidate.from ?? 0) && revenue12mAmount <= candidate.upTo
    );
    if (!bracket) {
      return {
        status: "unavailable",
        message: "A receita acumulada está fora das faixas aprovadas; não foi estimada uma alíquota."
      };
    }
    const nominalRate = decimalFraction(bracket.nominalRatePercent);
    const deduction = decimalFraction(bracket.deductionAmount);
    const deductionRate = divideFractions(
      multiplyFractions(deduction, { numerator: 100n, denominator: 1n }),
      revenue12m
    );
    const effectiveRate = subtractFractions(nominalRate, deductionRate);
    if (effectiveRate.numerator < 0n) {
      return {
        status: "unavailable",
        message: "A faixa selecionada produz uma alíquota efetiva negativa."
      };
    }
    ratePercent = fractionToNumber(effectiveRate);
    amountFraction = roundFractionValue(
      divideFractions(multiplyFractions(baseFraction, effectiveRate), { numerator: 100n, denominator: 1n }),
      scale
    );
    formula = `(RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12; venda × alíquota efetiva`;
  } else {
    if (period.type !== calculation.periodType || !Number.isFinite(period.grossRevenue) ||
        !Number.isFinite(period.taxAmount) || period.grossRevenue <= 0 ||
        period.taxAmount < 0 || baseAmount > period.grossRevenue) {
      return {
        status: "unavailable",
        message: "Os dados do período não permitem ratear o tributo de forma válida."
      };
    }
    const periodTax = decimalFraction(period.taxAmount);
    const periodRevenue = decimalFraction(period.grossRevenue);
    componentType = "period_allocation";
    amountFraction = roundFractionValue(
      divideFractions(multiplyFractions(periodTax, baseFraction), periodRevenue),
      scale
    );
    formula = `tributo do período × ${calculation.base} ÷ receita bruta do período`;
  }
  const amount = fractionToNumber(amountFraction);
  if (!Number.isFinite(amount) || amount < 0) {
    return {
      status: "unavailable",
      message: "O resultado da regra excede o intervalo numérico suportado ou é inválido."
    };
  }

  return {
    status: "calculated",
    amountFraction,
    component: {
      status: "calculated",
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

function calculateSale(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { status: "invalid", message: "Os dados da operação precisam ser informados em um objeto válido." };
  }
  const { grossSale, profile, rules, date, datasetVersion = null } = input;
  const operation = input.operation ?? {};
  const period = input.period ?? {};
  if (!operation || typeof operation !== "object" || Array.isArray(operation) ||
      !period || typeof period !== "object" || Array.isArray(period) ||
      (profile !== undefined && profile !== null && (typeof profile !== "object" || Array.isArray(profile)))) {
    return { status: "invalid", message: "Perfil, operação e período precisam ser objetos válidos." };
  }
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
  const saleProfile = profile || {};
  const salePeriod = period || {};
  for (const inputName of NUMERIC_INPUTS) {
    const value = getInputValue(inputName, saleProfile, saleOperation, salePeriod);
    if (value !== undefined && value !== null && (!Number.isFinite(value) || value < 0)) {
      return {
        status: "invalid",
        message: `${inputName} deve ser um número igual ou maior que zero.`
      };
    }
  }
  const netSaleBase = getSaleBaseFraction("net_sale", saleOperation);
  if (!netSaleBase || !Number.isFinite(fractionToNumber(netSaleBase))) {
    return {
      status: "invalid",
      message: "A base líquida da venda não pode ser calculada com os valores informados."
    };
  }
  if (netSaleBase.numerator < 0n) {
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
  const componentAmounts = [];
  const appliedRules = [];
  for (const rule of byTax.values()) {
    const result = calculateComponent(rule, saleProfile, saleOperation, salePeriod);
    if (result.status !== "calculated") return result;
    components.push(result.component);
    componentAmounts.push({ type: result.component.componentType, amount: result.amountFraction });
    appliedRules.push(rule);
  }
  const declarations = appliedRules.map((rule) => rule.coverage);
  const declaration = declarations[0];
  const sameCoverage = declaration && declarations.every((candidate) =>
    candidate &&
    candidate.id === declaration.id &&
    [...candidate.requiredTaxes].sort().join("\u0000") === [...declaration.requiredTaxes].sort().join("\u0000") &&
    REQUIRED_SCOPE_FIELDS.every((field) => candidate.scope[field] === declaration.scope[field])
  );
  const coverageScope = sameCoverage
    ? matchScope({ scope: declaration.scope }, saleProfile, saleOperation)
    : null;
  const requiredTaxes = sameCoverage ? [...declaration.requiredTaxes] : [];
  const calculatedTaxes = components.map((component) => component.tax);
  const missingTaxes = sameCoverage
    ? requiredTaxes.filter((tax) => !byTax.has(tax))
    : [];
  if (!sameCoverage || !coverageScope?.matches || missingTaxes.length > 0 ||
      calculatedTaxes.some((tax) => !requiredTaxes.includes(tax))) {
    return {
      status: "partial",
      components,
      coverage: {
        status: !sameCoverage ? "undefined" : !coverageScope?.matches ? "scope-mismatch" : "incomplete",
        requiredTaxes,
        calculatedTaxes,
        missingTaxes,
        message: sameCoverage
          ? coverageScope?.matches
            ? "A cobertura aprovada não está completa para esta operação; o total foi bloqueado."
            : "O escopo da cobertura aprovada não corresponde à operação; o total foi bloqueado."
          : "Não há uma definição de cobertura tributária aprovada e consistente; o total da operação foi bloqueado."
      },
      message: sameCoverage
        ? coverageScope?.matches
          ? "Há tributo(s) aplicável(is) sem regra calculada; somente os componentes individuais são exibidos."
          : "A declaração de cobertura não corresponde ao cenário; somente os componentes individuais são exibidos."
        : "Há componentes individuais calculados, mas o conjunto de tributos aplicáveis não está validado."
    };
  }
  const subtotal = (type) => roundFractionValue(componentAmounts
    .filter((component) => component.type === type)
    .reduce((total, component) => addFractions(total, component.amount), { numerator: 0n, denominator: 1n }), 2);
  const operationFraction = subtotal("operation_tax");
  const allocatedPeriodFraction = subtotal("period_allocation");
  const operationAmount = fractionToNumber(operationFraction);
  const allocatedPeriodAmount = fractionToNumber(allocatedPeriodFraction);
  const amount = roundFraction(addFractions(operationFraction, allocatedPeriodFraction), 2);
  if (![operationAmount, allocatedPeriodAmount, amount].every(Number.isFinite)) {
    return {
      status: "unavailable",
      message: "O total excede o intervalo numérico suportado."
    };
  }
  const ratePercent = allocatedPeriodAmount === 0 && saleOperation.grossSale > 0
    ? operationAmount / saleOperation.grossSale * 100
    : null;

  return {
    status: "complete",
    basis: saleOperation.grossSale,
    ratePercent,
    operationAmount,
    allocatedPeriodAmount,
    amount,
    components,
    coverage: { status: "complete", id: declaration.id, requiredTaxes, calculatedTaxes },
    datasetVersion,
    disclaimer: "Resultado orientativo restrito às regras publicadas e à fórmula suportada. Confirme com contador especializado."
  };
}

function comparePeriods(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      status: "unavailable",
      current: { status: "invalid", message: "Os dados da comparação precisam ser informados em um objeto válido." },
      future: { status: "invalid", message: "Os dados da comparação precisam ser informados em um objeto válido." },
      message: "A comparação exige dados válidos e regras publicadas e validadas para os dois períodos."
    };
  }
  const { grossSale, profile, currentRules, futureRules, currentDate, futureDate, operation, period, datasetVersion } = input;
  const current = calculateSale({ grossSale, profile, rules: currentRules, date: currentDate, operation, period, datasetVersion });
  const future = calculateSale({ grossSale, profile, rules: futureRules, date: futureDate, operation, period, datasetVersion });
  if (current.status !== "complete" || future.status !== "complete") {
    const hasPartial = current.status === "partial" || future.status === "partial";
    return {
      status: "unavailable",
      current,
      future,
      message: hasPartial
        ? "A comparação exige cobertura tributária completa e validada nos dois períodos; totais parciais foram bloqueados."
        : "A comparação exige regras publicadas e validadas para os dois períodos."
    };
  }

  return {
    status: "compared",
    current,
    future,
    rateDifferencePercentagePoints: Number.isFinite(current.ratePercent) && Number.isFinite(future.ratePercent)
      ? roundAmount(future.ratePercent - current.ratePercent, 6)
      : null,
    operationAmountDifference: roundAmount(future.operationAmount - current.operationAmount, 2),
    allocatedPeriodAmountDifference: roundAmount(future.allocatedPeriodAmount - current.allocatedPeriodAmount, 2),
    taxAmountDifference: roundAmount(future.amount - current.amount, 2)
  };
}

const taxEngine = {
  calculateSale,
  comparePeriods,
  isISODate,
  publishRule,
  roundAmount,
  validateRule
};

if (typeof module !== "undefined" && module.exports) module.exports = taxEngine;
if (typeof globalThis !== "undefined") globalThis.CalculadoraReformaTributariaTaxEngine = taxEngine;
