"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { operation, result, apiEndpoint } = require("./ui");

const fields = {
  regime: "regular", kind: "servico", datetime: "2027-03-10T10:00", offset: "-03:00",
  uf: "RS", municipio: "4314902", code: "122011200", cst: "200", classification: "200028",
  value: "1200.00", base: "1200.00", cbs: "8.8", ufRate: "0.05", cityRate: "0.05", confirmed: true, destinationConfirmed: true
};

function response() {
  return {
    versaoAplicacao: "1.7.3", versaoBase: "V0074", avisoDadosSimulados: "Alíquotas informadas",
    resultado: { objetos: [{ estadoItem: "CALCULO_SIMULADO", tribCalc: {
      IBSCBS: { gIBSCBS: { vBC: "1200.00", vIBS: "0.48",
        gCBS: { pCBS: "8.80", vCBS: "42.24", gRed: { pRedAliq: "60.00", pAliqEfet: "3.52" } },
        gIBSUF: { pIBSUF: "0.05", vIBSUF: "0.24" },
        gIBSMun: { pIBSMun: "0.05", vIBSMun: "0.24" }
      }, memoriaCalculo: { cbs: "Fundamento: Art. 129", ibsUF: "Art. 129", ibsMun: "Art. 129" } }
    } }] }
  };
}

test("forms an official request with explicit decimal rates and no inferred classifications", () => {
  const payload = operation(fields);
  assert.equal(payload.dhFatoGerador, "2027-03-10T10:00:00-03:00");
  assert.equal(payload.itens[0].nbs, "122011200");
  assert.equal(payload.itens[0].aliquotasNominais.cbs, "8.8");
  const in2026 = operation({ ...fields, datetime: "2026-03-10T10:00" });
  assert.equal(in2026.itens[0].aliquotasNominais, undefined);
  assert.equal(operation({ ...fields, kind: "produto", code: "10063021" }).itens[0].ncm, "10063021");
});

test("accepts only a configured HTTPS API origin", () => {
  assert.equal(apiEndpoint(""), "/api/rtc/regime-regular");
  assert.equal(apiEndpoint("https://api.example.com"), "https://api.example.com/api/rtc/regime-regular");
  assert.throws(() => apiEndpoint("http://api.example.com"));
  assert.throws(() => apiEndpoint("https://api.example.com/path"));
});

test("blocks invalid, incomplete and unsupported operations", () => {
  for (const patch of [
    { regime: "simples" }, { regime: "mei" }, { confirmed: false }, { destinationConfirmed: false }, { cbs: "" }, { uf: "SP" },
    { base: "1.999" }, { base: "-1" }, { code: "123" }, { cst: "" },
    { datetime: "2026-02-31T10:00" }, { datetime: "2028-01-01T10:00" }, { offset: "" }
  ]) assert.throws(() => operation({ ...fields, ...patch }));
});

test("renders only complete motor results and sums decimal amounts without floating point rounding", () => {
  const text = result(response(), fields);
  assert.match(text, /CALCULO_SIMULADO/);
  assert.match(text, /R\$ 42\.72/);
  assert.match(text, /Art\. 129/);
  const large = response();
  large.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.gCBS.vCBS = "9999999999999.99";
  assert.match(result(large, fields), /R\$ 10000000000000\.47/);
});

test("does not display errors, partial calculations or missing versions as totals", () => {
  const error = response();
  error.resultado.objetos[0].estadoItem = "INCONSISTENCIA_ENTRADA";
  error.resultado.objetos[0].erros = [{ detail: "NCM não vinculada" }];
  assert.throws(() => result(error, fields), /NCM não vinculada/);
  const missing = response();
  delete missing.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.gCBS.vCBS;
  assert.throws(() => result(missing, fields), /não retornou todos/);
  const partial = response();
  partial.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.gCBS.gDif = { vDif: "1.00" };
  assert.throws(() => result(partial, fields), /grupos tributários/);
  const inconsistent = response();
  inconsistent.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.vIBS = "0.49";
  assert.throws(() => result(inconsistent, fields), /inconsistentes/);
  const noMemory = response();
  delete noMemory.resultado.objetos[0].tribCalc.IBSCBS.memoriaCalculo.ibsUF;
  assert.throws(() => result(noMemory, fields), /memória/);
  const noVersion = response();
  noVersion.versaoBase = null;
  assert.throws(() => result(noVersion, fields), /versão/);
  const updatedVersion = response();
  updatedVersion.versaoBase = "V0075";
  assert.throws(() => result(updatedVersion, fields), /não testada/);
  const selective = response();
  selective.resultado.objetos[0].tribCalc.IS = {};
  assert.throws(() => result(selective, fields), /Imposto Seletivo/);
  for (const state of ["NAO_IMPLEMENTADO", "FALHA_TECNICA"]) {
    const unavailable = response();
    unavailable.resultado.objetos[0].estadoItem = state;
    unavailable.resultado.objetos[0].erros = [{ detail: "informação interna" }];
    assert.throws(() => result(unavailable, fields), (error) =>
      error.message.includes(state) && (state !== "FALHA_TECNICA" || !error.message.includes("informação interna")));
  }
});
