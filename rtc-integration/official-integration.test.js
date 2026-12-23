"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createGateway } = require("./gateway");
const { operation, result } = require("./ui");
const { createPublicEdge } = require("./public-edge");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");
const { execFileSync } = require("node:child_process");

test("passes documented examples through the actual official offline engines", async () => {
  const gateway = createGateway({ regularPort: 18080, simplesPort: 18082 });
  await new Promise((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${gateway.address().port}/api/rtc`;
  async function simulate(path, body) {
    const response = await fetch(`${base}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    assert.equal(response.status, 200);
    return response.json();
  }
  try {
    const regular = await simulate("regime-regular", {
      id: "teste", versao: "1.0.0", dhFatoGerador: "2026-06-01T10:00:00-03:00",
      municipio: 4314902, uf: "RS",
      itens: [{ numero: 1, ncm: "10063021", cst: "200", cClassTrib: "200003",
        baseCalculo: 100, quantidade: 20, unidade: "KG" }]
    });
    assert.equal(regular.versaoAplicacao, "1.7.3");
    assert.equal(regular.versaoBase, "V0074");
    assert.equal(regular.resultado.objetos[0].estadoItem, "CALCULADO");
    assert.equal(regular.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.gCBS.vCBS, "0.00");
    assert.match(regular.resultado.objetos[0].tribCalc.IBSCBS.memoriaCalculo.cbs, /Art\. 125/);

    const simulated = await simulate("regime-regular", {
      id: "teste", versao: "1.0.0", dhFatoGerador: "2027-03-10T10:00:00-03:00",
      municipio: 4314902, uf: "RS",
      itens: [
        { numero: 3, nbs: "122011200", cst: "200", cClassTrib: "200028", baseCalculo: 1200,
          aliquotasNominais: { cbs: 8.8, ibsEstadual: 0.05, ibsMunicipal: 0.05 } },
        { numero: 4, ncm: "02013000", cst: "200", cClassTrib: "200035", baseCalculo: 80,
          aliquotasNominais: { cbs: 8.8, ibsEstadual: 0.05, ibsMunicipal: 0.05 } }
      ]
    });
    assert.ok(simulated.avisoDadosSimulados);
    assert.equal(simulated.resultado.objetos[0].estadoItem, "CALCULO_SIMULADO");
    assert.equal(simulated.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.gCBS.vCBS, "42.24");
    assert.equal(simulated.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.vIBS, "0.48");
    assert.equal(simulated.resultado.objetos[1].estadoItem, "INCONSISTENCIA_ENTRADA");
    assert.equal(simulated.resultado.objetos[1].erros[0].code, "REG-011");

    const formFields = {
      regime: "regular", kind: "servico", datetime: "2027-03-10T10:00", offset: "-03:00",
      uf: "RS", municipio: "4314902", code: "122011200", cst: "200", classification: "200028",
      value: "1200.00", base: "1200.00", cbs: "8.8", ufRate: "0.05", cityRate: "0.05", confirmed: true, destinationConfirmed: true
    };
    const fromForm = await simulate("regime-regular", operation(formFields));
    const displayed = result(fromForm, formFields);
    assert.match(displayed, /CALCULO_SIMULADO/);
    assert.match(displayed, /CBS: R\$ 42\.24; IBS estadual: R\$ 0\.24; IBS municipal: R\$ 0\.24/);
    assert.match(displayed, /Soma destes componentes: R\$ 42\.72/);
    assert.match(displayed, /Art\. 129/);
    const productFields = { ...formFields, kind: "produto", code: "10063021", classification: "200003",
      datetime: "2026-06-01T10:00", value: "100.00", base: "100.00" };
    const product = await simulate("regime-regular", operation(productFields));
    assert.match(result(product, productFields), /CBS: R\$ 0\.00; IBS estadual: R\$ 0\.00; IBS municipal: R\$ 0\.00/);
    assert.match(result(product, productFields), /Art\. 125/);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-e2e-tls-"));
    const keyFile = path.join(dir, "test-key.pem");
    const certFile = path.join(dir, "test-cert.pem");
    let edge;
    try {
      execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
        "-subj", "/CN=localhost", "-keyout", keyFile, "-out", certFile], { stdio: "ignore" });
      edge = createPublicEdge({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile),
        origin: "https://calculadoranovareforma.com.br", gatewayPort: gateway.address().port });
      await new Promise((resolve) => edge.listen(0, "127.0.0.1", resolve));
      const secureResult = await new Promise((resolve, reject) => {
        const request = https.request({ host: "127.0.0.1", port: edge.address().port,
          path: "/api/rtc/regime-regular", method: "POST", rejectUnauthorized: false,
          headers: { origin: "https://calculadoranovareforma.com.br", "content-type": "application/json" } }, (response) => {
          const chunks = [];
          response.on("data", (chunk) => chunks.push(chunk));
          response.on("end", () => {
            try { assert.equal(response.statusCode, 200); resolve(JSON.parse(Buffer.concat(chunks).toString())); }
            catch (error) { reject(error); }
          });
        });
        request.on("error", reject);
        request.end(JSON.stringify({ operacao: operation(formFields),
          premissas: { destinoLocalTributario: true, semISOuGruposEspeciais: true } }));
      });
      assert.match(result(secureResult, formFields), /Soma destes componentes: R\$ 42\.72/);
    } finally {
      if (edge) { edge.closeAllConnections(); await new Promise((resolve) => edge.close(resolve)); }
      for (const file of [keyFile, certFile]) if (fs.existsSync(file)) fs.unlinkSync(file);
      fs.rmdirSync(dir);
    }

    const simples = await simulate("simples-nacional", {
      id: "teste", versao: "3.0.0", data: "2027-03-15", tpDoc: "55", CRT: "1",
      tpRegimeIBSCBS: "1",
      itens: [{ numero: 1, cClassTrib: "000001", baseCalculo: "1000.00", valorImpostoSeletivo: "0.00" }]
    });
    assert.equal(simples.versaoAplicacao, "1.0.2");
    assert.equal(simples.versaoBase, "V0074");
    assert.equal(simples.resultado.objetos[0].estadoItem, "NAO_CALCULADO");
    assert.equal(simples.resultado.objetos[0].motivoEstado.codigo, "REGIME_SOMENTE_RECEITA");
  } finally {
    gateway.closeAllConnections();
    await new Promise((resolve) => gateway.close(resolve));
  }
});
