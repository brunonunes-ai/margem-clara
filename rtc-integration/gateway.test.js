"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createGateway } = require("./gateway");

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

test("forwards the official response and preserves item states and version headers", async () => {
  let upstreamBody;
  const upstream = http.createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      upstreamBody = Buffer.concat(chunks).toString();
      response.writeHead(200, {
        "content-type": "application/json",
        "x-calc-app-version": "test-version",
        "x-calc-db-version": "test-db",
        "x-warning-dados-simulados": "1"
      });
      response.end(JSON.stringify({ objetos: [
        { estadoItem: "CALCULO_SIMULADO" },
        { estadoItem: "INCONSISTENCIA_ENTRADA", erros: [{ code: "REG-011" }] },
        { estadoItem: "FALHA_TECNICA" }
      ] }));
    });
  });
  const upstreamPort = await listen(upstream);
  const gateway = createGateway({ regularPort: upstreamPort, simplesPort: upstreamPort });
  const port = await listen(gateway);
  try {
    const input = '{"itens":[{"baseCalculo":1.2300}]}';
    const response = await fetch(`http://127.0.0.1:${port}/api/rtc/regime-regular`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: input
    });
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(upstreamBody, input);
    assert.equal(result.versaoAplicacao, "test-version");
    assert.equal(result.versaoBase, "test-db");
    assert.equal(result.avisoDadosSimulados, "1");
    assert.deepEqual(result.resultado.objetos.map((item) => item.estadoItem),
      ["CALCULO_SIMULADO", "INCONSISTENCIA_ENTRADA", "FALHA_TECNICA"]);
  } finally {
    gateway.closeAllConnections();
    upstream.closeAllConnections();
    await Promise.all([
      new Promise((resolve) => gateway.close(resolve)),
      new Promise((resolve) => upstream.close(resolve))
    ]);
  }
});

test("rejects foreign origins, unsupported routes and invalid payloads", async () => {
  const gateway = createGateway();
  const port = await listen(gateway);
  const url = `http://127.0.0.1:${port}`;
  try {
    const foreign = await fetch(`${url}/api/rtc/regime-regular`, {
      method: "POST",
      headers: { origin: "https://example.com", "content-type": "application/json" },
      body: "{}"
    });
    assert.equal(foreign.status, 403);
    assert.equal((await fetch(`${url}/api/admin`)).status, 404);
    assert.equal((await fetch(`${url}/homologacao`)).status, 200);
    assert.equal((await fetch(`${url}/rtc-ui.js`)).status, 200);
    assert.equal((await fetch(`${url}/gateway.js`)).status, 404);
    assert.equal((await fetch(`${url}/calculadora/db/calculadora-pro.db`)).status, 404);
    const invalid = await fetch(`${url}/api/rtc/regime-regular`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{"
    });
    assert.equal(invalid.status, 400);
    const invalidUtf8 = await fetch(`${url}/api/rtc/regime-regular`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: Buffer.from([0x7b, 0xff, 0x7d])
    });
    assert.equal(invalidUtf8.status, 400);
    const oversized = await fetch(`${url}/api/rtc/regime-regular`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ value: "x".repeat(129 * 1024) })
    });
    assert.equal(oversized.status, 413);
  } finally {
    gateway.closeAllConnections();
    await new Promise((resolve) => gateway.close(resolve));
  }
});

test("serves the current portal assets and privacy page in the local laboratory", async () => {
  const gateway = createGateway();
  const port = await listen(gateway);
  const url = `http://127.0.0.1:${port}`;
  try {
    const page = await fetch(url);
    assert.match(await page.text(), /lilas-brechic-banner\.css/);
    for (const [file, type] of [
      ["/lilas-brechic-banner.css", "text/css"],
      ["/assets/lilas-brechic-logo.jpg", "image/jpeg"],
      ["/consent.js", "text/javascript"],
      ["/privacidade.html", "text/html"],
      ["/ads.txt", "text/plain"]
    ]) {
      const response = await fetch(`${url}${file}`);
      assert.equal(response.status, 200, file);
      assert.ok(response.headers.get("content-type").startsWith(type), file);
    }
  } finally {
    gateway.closeAllConnections();
    await new Promise((resolve) => gateway.close(resolve));
  }
});

test("preserves upstream validation errors and rejects redirects or invalid responses", async () => {
  let mode = "validation";
  const upstream = http.createServer((request, response) => {
    request.resume();
    if (mode === "validation") {
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ erros: ["campo obrigatório"] }));
    } else if (mode === "redirect") {
      response.writeHead(302, { location: "http://example.com/" });
      response.end();
    } else if (mode === "html") {
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<html>erro</html>");
    } else {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ value: "x".repeat(2 * 1024 * 1024) }));
    }
  });
  const upstreamPort = await listen(upstream);
  const gateway = createGateway({ regularPort: upstreamPort });
  const port = await listen(gateway);
  const call = () => fetch(`http://127.0.0.1:${port}/api/rtc/regime-regular`, {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}"
  });
  try {
    const error = await call();
    assert.equal(error.status, 400);
    assert.deepEqual((await error.json()).resultado, { erros: ["campo obrigatório"] });
    mode = "redirect";
    assert.equal((await call()).status, 503);
    mode = "html";
    assert.equal((await call()).status, 502);
    mode = "large";
    assert.equal((await call()).status, 502);
  } finally {
    gateway.closeAllConnections();
    upstream.closeAllConnections();
    await Promise.all([
      new Promise((resolve) => gateway.close(resolve)),
      new Promise((resolve) => upstream.close(resolve))
    ]);
  }
});

test("fails explicitly when the official motor is unavailable", async () => {
  const unavailable = http.createServer();
  const unusedPort = await listen(unavailable);
  await new Promise((resolve) => unavailable.close(resolve));
  const gateway = createGateway({ regularPort: unusedPort });
  const port = await listen(gateway);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/rtc/regime-regular`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}"
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).erro, /indisponível/);
  } finally {
    gateway.closeAllConnections();
    await new Promise((resolve) => gateway.close(resolve));
  }
});
