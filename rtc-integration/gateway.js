"use strict";

const http = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");

const MAX_BODY_BYTES = 128 * 1024;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_IN_FLIGHT = 10;

function validPort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Porta inválida.");
  return port;
}

function send(response, status, body) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

function createGateway({ regularPort = 8080, simplesPort = 8082 } = {}) {
  const destinations = {
    "/api/rtc/regime-regular": `http://127.0.0.1:${validPort(regularPort)}/api/calculadora/observabilidade/regime-geral`,
    "/api/rtc/simples-nacional": `http://127.0.0.1:${validPort(simplesPort)}/api/calculadora/observabilidade/simples-nacional/nao-assistido`
  };
  const staticFiles = new Map([
    ["/", ["../index.html", "text/html; charset=utf-8"]],
    ["/homologacao", ["homologacao.html", "text/html; charset=utf-8"]],
    ["/rtc-ui.js", ["ui.js", "text/javascript; charset=utf-8"]],
    ["/lilas-brechic-banner.css", ["../lilas-brechic-banner.css", "text/css; charset=utf-8"]],
    ["/assets/lilas-brechic-logo.jpg", ["../assets/lilas-brechic-logo.jpg", "image/jpeg"]],
    ["/privacidade.html", ["../privacidade.html", "text/html; charset=utf-8"]],
    ["/ads.txt", ["../ads.txt", "text/plain; charset=utf-8"]],
    ...["consent.js", "cnpj-lookup.js", "tax-engine.js", "das-mei-2026.js", "premise-history.js", "tax-rules.json"].map((file) =>
      [`/${file}`, [`../${file}`, file.endsWith(".json") ? "application/json; charset=utf-8" : "text/javascript; charset=utf-8"]])
  ]);
  let inFlight = 0;
  const server = http.createServer((request, response) => {
    const port = server.address()?.port;
    const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!allowedHosts.includes(request.headers.host) ||
        (request.headers.origin && !allowedHosts.map((host) => `http://${host}`).includes(request.headers.origin))) {
      return send(response, 403, { erro: "Origem ou endereço não permitido." });
    }
    if (request.method === "GET" && staticFiles.has(request.url)) {
      const [filename, contentType] = staticFiles.get(request.url);
      readFile(path.join(__dirname, filename)).then((content) => {
        response.writeHead(200, {
          "content-type": contentType, "cache-control": "no-store",
          "x-content-type-options": "nosniff"
        });
        response.end(content);
      }).catch(() => send(response, 500, { erro: "Arquivo do laboratório indisponível." }));
      return;
    }
    const destination = destinations[request.url];
    if (request.method !== "POST" || !destination) return send(response, 404, { erro: "Rota não encontrada." });
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers["content-type"] || "")) {
      return send(response, 415, { erro: "Envie JSON em UTF-8." });
    }
    if (inFlight >= MAX_IN_FLIGHT) return send(response, 503, { erro: "Serviço ocupado; tente novamente." });
    inFlight += 1;
    let released = false;
    const release = () => {
      if (!released) {
        released = true;
        inFlight -= 1;
      }
    };
    const upstreamAbort = new AbortController();
    response.on("close", () => {
      upstreamAbort.abort();
      release();
    });
    let size = 0;
    let oversized = false;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        oversized = true;
        if (!response.headersSent) {
          response.setHeader("connection", "close");
          send(response, 413, { erro: "Requisição excede o limite permitido." });
        }
      } else if (!oversized) chunks.push(chunk);
    });
    request.on("end", async () => {
      let timeout;
      try {
        if (oversized) return;
        let body;
        try {
          body = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
        } catch {
          return send(response, 400, { erro: "O JSON deve estar codificado em UTF-8." });
        }
        let parsed;
        try {
          parsed = JSON.parse(body);
        } catch {
          return send(response, 400, { erro: "JSON inválido." });
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return send(response, 400, { erro: "A operação precisa ser um objeto JSON." });
        }
        timeout = setTimeout(() => upstreamAbort.abort(), 15000);
        const upstream = await fetch(destination, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body,
          redirect: "error",
          signal: upstreamAbort.signal
        });
        if (!/^application\/(?:[\w.+-]*\+)?json(?:\s*;|$)/i.test(upstream.headers.get("content-type") || "")) {
          return send(response, 502, { erro: "Resposta inesperada do motor oficial." });
        }
        const reader = upstream.body?.getReader();
        const resultChunks = [];
        let resultSize = 0;
        if (!reader) return send(response, 502, { erro: "Resposta vazia do motor oficial." });
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          resultSize += part.value.length;
          if (resultSize > MAX_RESPONSE_BYTES) {
            await reader.cancel();
            return send(response, 502, { erro: "Resposta do motor excede o limite permitido." });
          }
          resultChunks.push(part.value);
        }
        let result;
        try {
          result = JSON.parse(Buffer.concat(resultChunks).toString("utf8"));
        } catch {
          return send(response, 502, { erro: "Resposta JSON inválida do motor oficial." });
        }
        return send(response, upstream.status, {
          versaoAplicacao: upstream.headers.get("x-calc-app-version"),
          versaoBase: upstream.headers.get("x-calc-db-version"),
          avisoDadosSimulados: upstream.headers.get("x-warning-dados-simulados"),
          resultado: result
        });
      } catch {
        if (!response.headersSent) send(response, 503, { erro: "Motor oficial indisponível ou tempo limite excedido." });
      } finally {
        clearTimeout(timeout);
        release();
      }
    });
    request.on("error", () => {
      release();
      if (!response.headersSent) send(response, 400, { erro: "Falha na leitura da requisição." });
    });
  });
  server.requestTimeout = 20000;
  server.headersTimeout = 10000;
  return server;
}

if (require.main === module) {
  const port = validPort(process.env.PORT || 4188);
  const server = createGateway({
    regularPort: process.env.RTC_REGULAR_PORT || 8080,
    simplesPort: process.env.RTC_SIMPLES_PORT || 8082
  });
  server.listen(port, "127.0.0.1", () => console.log(`Gateway RTC local em http://127.0.0.1:${port}`));
}

module.exports = { createGateway };
