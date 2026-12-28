"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createPublicEdge, validatePayload, validateRequest } = require("./public-edge");
const { operation } = require("./ui");

const valid = operation({
  regime: "regular", kind: "servico", datetime: "2027-03-10T10:00", offset: "-03:00",
  uf: "RS", municipio: "4314902", code: "122011200", cst: "200", classification: "200028",
  value: "1200.00", base: "1200.00", cbs: "8.8", ufRate: "0.05", cityRate: "0.05",
  confirmed: true, destinationConfirmed: true
});
const envelope = (operacao) => ({ operacao, premissas: { destinoLocalTributario: true, semISOuGruposEspeciais: true } });

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

test("HTTPS edge enforces origin, scope, validation, limits and redacts technical failures", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rtc-tls-test-"));
  const keyFile = path.join(dir, "test-key.pem");
  const certFile = path.join(dir, "test-cert.pem");
  let upstream;
  let edge;
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", "/CN=localhost", "-keyout", keyFile, "-out", certFile], { stdio: "ignore" });
    let received = 0;
    let mode = "ok";
    upstream = http.createServer((request, response) => {
      received++;
      request.resume();
      if (mode === "unavailable") return request.socket.destroy();
      response.writeHead(200, { "content-type": "application/json" });
      const body = { versaoAplicacao: "1.7.3", versaoBase: "V0074",
        resultado: mode === "failure"
          ? { objetos: [{ nObj: 1, estadoItem: "FALHA_TECNICA", erros: [{ detail: "internal-secret" }] }], internal: "internal-secret" }
          : { objetos: [{ nObj: 1, estadoItem: "CALCULO_SIMULADO", tribCalc: { IBSCBS: {
            CST: "200", cClassTrib: "200028", gIBSCBS: { vBC: "1200.00", vIBS: "0.48",
              gCBS: { pCBS: "8.80", vCBS: "42.24" }, gIBSUF: { pIBSUF: "0.05", vIBSUF: "0.24" },
              gIBSMun: { pIBSMun: "0.05", vIBSMun: "0.24" } },
            memoriaCalculo: { cbs: "Art. 129", ibsUF: "Art. 129", ibsMun: "Art. 129" }
          } } }] } };
      if (mode === "partial") body.resultado.objetos[0].tribCalc.IBSCBS.gIBSCBS.gCBS.gDif = { vDif: "1.00" };
      response.end(JSON.stringify(body));
    });
    const upstreamPort = await listen(upstream);
    edge = createPublicEdge({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile),
      origin: "https://calculadoranovareforma.com.br", gatewayPort: upstreamPort, limit: 6 });
    const port = await listen(edge);
    const call = (options = {}) => new Promise((resolve, reject) => {
      const request = https.request({ host: "127.0.0.1", port, path: options.path || "/api/rtc/regime-regular",
        method: options.method || "POST", rejectUnauthorized: false,
        headers: { origin: options.origin || "https://calculadoranovareforma.com.br",
          "content-type": "application/json", ...options.headers } }, (response) => {
        const parts = [];
        response.on("data", (chunk) => parts.push(chunk));
        response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts).toString() }));
      });
      request.on("error", reject);
      request.end(options.body === undefined ? JSON.stringify(envelope(valid)) : options.body);
    });
    const preflight = await call({ method: "OPTIONS", headers: { "access-control-request-method": "POST",
      "access-control-request-headers": "content-type" }, body: "" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers["access-control-allow-origin"], "https://calculadoranovareforma.com.br");
    const denied = await call({ origin: "https://example.com" });
    assert.equal(denied.status, 403);
    assert.equal(denied.headers["access-control-allow-origin"], undefined);
    assert.equal((await call({ path: "/api/rtc/simples-nacional" })).status, 403);
    const invalid = structuredClone(valid);
    invalid.itens[0].impostoSeletivo = {};
    assert.equal((await call({ body: JSON.stringify(envelope(invalid)) })).status, 400);
    assert.equal(received, 0);
    assert.equal((await call()).status, 200);
    mode = "partial";
    assert.equal((await call()).status, 422);
    mode = "failure";
    const failure = await call();
    assert.equal(failure.status, 200);
    assert.match(failure.body, /FALHA_TECNICA/);
    assert.doesNotMatch(failure.body, /internal-secret/);
    mode = "unavailable";
    assert.equal((await call()).status, 503);
    assert.equal((await call({ body: JSON.stringify({ data: "x".repeat(17 * 1024) }) })).status, 413);
    assert.equal((await call()).status, 429);
  } finally {
    if (edge) { edge.closeAllConnections(); await new Promise((resolve) => edge.close(resolve)); }
    if (upstream) { upstream.closeAllConnections(); await new Promise((resolve) => upstream.close(resolve)); }
    for (const file of [keyFile, certFile]) if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
});

test("edge rejects malformed official inputs and non-HTTPS origins", () => {
  const extra = structuredClone(valid);
  extra.itens[0].gComponentesBC = {};
  assert.throws(() => validatePayload(extra));
  assert.throws(() => validatePayload({ ...valid, municipio: 123 }));
  assert.throws(() => validateRequest({ operacao: valid }));
  assert.throws(() => validateRequest({ ...envelope(valid), premissas: { destinoLocalTributario: false, semISOuGruposEspeciais: true } }));
  assert.throws(() => createPublicEdge({ key: "key", cert: "cert", origin: "http://example.com", gatewayPort: 4188 }), /Origem/);
});
