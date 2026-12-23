"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeCnpj, isValidCnpj, mapCompanyData, lookupCnpj } = require("./cnpj-lookup");

test("validates numeric CNPJs and rejects invalid check digits", () => {
  assert.equal(isValidCnpj("11.222.333/0001-81"), true);
  assert.equal(isValidCnpj("11.222.333/0001-80"), false);
  assert.equal(isValidCnpj("11.111.111/1111-11"), false);
});

test("validates the official alphanumeric CNPJ example without discarding invalid characters", () => {
  assert.equal(normalizeCnpj("12.abc.345/01de-35"), "12ABC34501DE35");
  assert.equal(isValidCnpj("12.abc.345/01de-35"), true);
  assert.equal(isValidCnpj("12.ABC.345/01DE-36"), false);
  assert.equal(isValidCnpj("12.ABC.345/01DE-3A"), false);
  assert.equal(isValidCnpj("12!ABC34501DE35"), false);
});

test("maps confirmed MEI or Simples status without guessing other regimes", () => {
  assert.equal(mapCompanyData({ opcao_pelo_mei: true, opcao_pelo_simples: true }).taxRegime, "mei");
  assert.equal(mapCompanyData({ opcao_pelo_mei: false, opcao_pelo_simples: true }).taxRegime, "simples-nacional");
  assert.equal(mapCompanyData({ opcao_pelo_mei: false, opcao_pelo_simples: false }).taxRegime, "");
});

test("returns the primary activity and state from the public CNPJ record", () => {
  assert.deepEqual(mapCompanyData({
    cnae_fiscal: 4781400,
    cnae_fiscal_descricao: "Comércio varejista de artigos do vestuário",
    uf: "SP",
    razao_social: "EMPRESA EXEMPLO LTDA",
    nome_fantasia: "Empresa Exemplo",
    descricao_situacao_cadastral: "ATIVA"
  }), {
    legalName: "EMPRESA EXEMPLO LTDA",
    tradeName: "Empresa Exemplo",
    companyName: "Empresa Exemplo",
    cnae: "4781400",
    cnaeDescription: "Comércio varejista de artigos do vestuário",
    state: "SP",
    address: { street: "", number: "", complement: "", district: "", city: "", postalCode: "" },
    taxRegime: "",
    registrationStatus: "ATIVA"
  });
});

test("maps the registration address without inventing missing fields", () => {
  const company = mapCompanyData({
    descricao_tipo_de_logradouro: " RUA ",
    logradouro: " DAS FLORES ",
    numero: " 25 ",
    complemento: null,
    bairro: "CENTRO",
    municipio: "SAO PAULO",
    cep: "01001000"
  });
  assert.deepEqual(company.address, {
    street: "RUA DAS FLORES",
    number: "25",
    complement: "",
    district: "CENTRO",
    city: "SAO PAULO",
    postalCode: "01001000"
  });
  assert.equal(mapCompanyData({ descricao_tipo_de_logradouro: "RUA" }).address.street, "");
});

test("looks up a validated CNPJ through BrasilAPI", async () => {
  let requestedUrl = "";
  const result = await lookupCnpj("11.222.333/0001-81", {
    fetchImpl: async (url) => {
      requestedUrl = url;
      return new Response(JSON.stringify({
        cnae_fiscal: 4781400,
        uf: "SP",
        opcao_pelo_mei: true,
        opcao_pelo_simples: true
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
  });
  assert.equal(requestedUrl, "https://brasilapi.com.br/api/cnpj/v1/11222333000181");
  assert.equal(result.cnae, "4781400");
  assert.equal(result.taxRegime, "mei");
});

test("prefers trade name for display and preserves legal name", () => {
  const company = mapCompanyData({
    razao_social: "EMPRESA EXEMPLO LTDA",
    nome_fantasia: "Empresa Exemplo"
  });
  assert.equal(company.legalName, "EMPRESA EXEMPLO LTDA");
  assert.equal(company.tradeName, "Empresa Exemplo");
  assert.equal(company.companyName, "Empresa Exemplo");
});

test("passes alphanumeric CNPJs to the provider in normalized form", async () => {
  let requestedUrl = "";
  await lookupCnpj("12.abc.345/01de-35", {
    fetchImpl: async (url) => {
      requestedUrl = url;
      return new Response("{}", { status: 200 });
    }
  });
  assert.equal(requestedUrl, "https://brasilapi.com.br/api/cnpj/v1/12ABC34501DE35");
});
