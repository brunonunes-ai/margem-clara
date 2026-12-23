"use strict";

const DAS_MEI_2026_SOURCE = "https://www8.receita.fazenda.gov.br/SimplesNacional/Noticias/NoticiaCompleta.aspx?id=c3b2044c-ff97-432a-b33c-ecf2a3df6dc3";

function estimateDasMei2026({ competence, meiActive, activity, ordinarySituation } = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence || "")) {
    return { status: "unavailable", message: "Informe uma competência mensal válida." };
  }
  if (!competence.startsWith("2026-")) {
    return { status: "unavailable", message: "Há valores de referência apenas para competências de 2026." };
  }
  if (meiActive !== "yes") {
    return { status: "unavailable", message: "Confirme o enquadramento como MEI durante a competência." };
  }
  if (!["commerce", "service", "both"].includes(activity)) {
    return { status: "unavailable", message: "Informe a incidência de ICMS e/ou ISS na atividade; o MEI caminhoneiro não está disponível nesta simulação." };
  }
  if (ordinarySituation !== "yes") {
    return { status: "unavailable", message: "Confirme que não se aplicam isenções, remissão, afastamento ou outra situação especial." };
  }

  const inss = 8105;
  const icms = activity === "service" ? 0 : 100;
  const iss = activity === "commerce" ? 0 : 500;
  return {
    status: "estimated",
    competence,
    version: "DAS-MEI-geral-2026.1",
    components: [
      { name: "INSS", amount: inss / 100, formula: "R$ 1.621,00 × 5%" },
      { name: "ICMS", amount: icms / 100, formula: icms ? "valor fixo: R$ 1,00" : "não informado como incidente" },
      { name: "ISS", amount: iss / 100, formula: iss ? "valor fixo: R$ 5,00" : "não informado como incidente" }
    ],
    total: (inss + icms + iss) / 100,
    legalReference: "Decreto nº 12.797/2025 e Lei Complementar nº 123/2006, art. 18-A",
    source: DAS_MEI_2026_SOURCE
  };
}

if (typeof module !== "undefined" && module.exports) module.exports = { estimateDasMei2026 };
if (typeof globalThis !== "undefined") globalThis.DasMei2026 = { estimateDasMei2026 };
