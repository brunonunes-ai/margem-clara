"use strict";

(function initializeCnpjLookup(global) {
  const SIMPLE_CHECKSUM_WEIGHTS = [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  ];

  function normalizeCnpj(value) {
    return String(value || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  }

  function calculateDigit(value, weights) {
    const sum = [...value].reduce((total, character, index) =>
      total + (character.charCodeAt(0) - 48) * weights[index], 0);
    const remainder = sum % 11;
    return String(remainder < 2 ? 0 : 11 - remainder);
  }

  function isValidCnpj(value) {
    const cnpj = normalizeCnpj(value);
    if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;
    const firstDigit = calculateDigit(cnpj.slice(0, 12), SIMPLE_CHECKSUM_WEIGHTS[0]);
    const secondDigit = calculateDigit(cnpj.slice(0, 12) + firstDigit, SIMPLE_CHECKSUM_WEIGHTS[1]);
    return cnpj.endsWith(firstDigit + secondDigit);
  }

  function mapCompanyData(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("A base retornou dados inválidos para este CNPJ.");
    }

    const cnae = payload.cnae_fiscal == null ? "" : String(payload.cnae_fiscal);
    const state = typeof payload.uf === "string" && /^[A-Z]{2}$/.test(payload.uf) ? payload.uf : "";
    let taxRegime = "";
    if (payload.opcao_pelo_mei === true) taxRegime = "mei";
    else if (payload.opcao_pelo_simples === true) taxRegime = "simples-nacional";

    return {
      cnae,
      cnaeDescription: typeof payload.cnae_fiscal_descricao === "string" ? payload.cnae_fiscal_descricao : "",
      state,
      taxRegime,
      registrationStatus: typeof payload.descricao_situacao_cadastral === "string"
        ? payload.descricao_situacao_cadastral
        : ""
    };
  }

  async function lookupCnpj(value, options = {}) {
    const cnpj = normalizeCnpj(value);
    if (!isValidCnpj(cnpj)) throw new Error("Confira o CNPJ informado.");
    const fetchImpl = options.fetchImpl || global.fetch;
    const response = await fetchImpl(`https://brasilapi.com.br/api/cnpj/v1/${encodeURIComponent(cnpj)}`, {
      signal: options.signal
    });
    if (response.status === 404) throw new Error("CNPJ não encontrado na base consultada.");
    if (!response.ok) throw new Error("A consulta cadastral está indisponível. Tente novamente.");
    return mapCompanyData(await response.json());
  }

  const api = { normalizeCnpj, isValidCnpj, mapCompanyData, lookupCnpj };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.CnpjLookup = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
