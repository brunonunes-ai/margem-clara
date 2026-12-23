"use strict";

const https = require("node:https");
const { readFileSync } = require("node:fs");
const { operation, result: validateResult } = require("./ui");

const MAX_BODY = 16 * 1024;
const MAX_RESPONSE = 2 * 1024 * 1024;
const ROUTE = "/api/rtc/regime-regular";
const keysOnly = (value, keys) => value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).every((key) => keys.includes(key));

function validatePayload(payload) {
  if (!keysOnly(payload, ["id", "versao", "dhFatoGerador", "municipio", "uf", "itens"]) ||
      payload.id !== "homologacao-local" || payload.versao !== "1.0.0" ||
      !Array.isArray(payload.itens) || payload.itens.length !== 1) throw new Error("Operação inválida.");
  const item = payload.itens[0];
  if (!keysOnly(item, ["numero", "ncm", "nbs", "cst", "cClassTrib", "baseCalculo", "aliquotasNominais"]) ||
      item.numero !== 1 || (typeof item.ncm === "string") === (typeof item.nbs === "string") ||
      typeof item.baseCalculo !== "string" || typeof payload.municipio !== "number") throw new Error("Item inválido.");
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}):00(-0[2345]:00)$/.exec(payload.dhFatoGerador || "");
  if (!match) throw new Error("Data inválida.");
  const year = Number(match[1].slice(0, 4));
  if ((year === 2027 && (!keysOnly(item.aliquotasNominais, ["cbs", "ibsEstadual", "ibsMunicipal"]) ||
      Object.keys(item.aliquotasNominais).length !== 3 ||
      Object.values(item.aliquotasNominais).some((value) => typeof value !== "string"))) ||
      (year !== 2027 && Object.hasOwn(item, "aliquotasNominais"))) throw new Error("Alíquotas inválidas.");
  return operation({
    regime: "regular", kind: item.ncm !== undefined ? "produto" : "servico",
    datetime: match[1], offset: match[2], uf: payload.uf, municipio: String(payload.municipio),
    code: item.ncm ?? item.nbs, cst: item.cst, classification: item.cClassTrib,
    value: item.baseCalculo, base: item.baseCalculo,
    cbs: item.aliquotasNominais?.cbs, ufRate: item.aliquotasNominais?.ibsEstadual,
    cityRate: item.aliquotasNominais?.ibsMunicipal, confirmed: true, destinationConfirmed: true
  });
}

function validateRequest(body) {
  if (!keysOnly(body, ["operacao", "premissas"]) ||
      !keysOnly(body.premissas, ["destinoLocalTributario", "semISOuGruposEspeciais"]) ||
      body.premissas.destinoLocalTributario !== true || body.premissas.semISOuGruposEspeciais !== true) {
    throw new Error("Premissas não confirmadas.");
  }
  return validatePayload(body.operacao);
}

function createPublicEdge({ key, cert, origin, gatewayPort, limit = 30, intervalMs = 60000 }) {
  const validPort = Number(gatewayPort);
  if (!key || !cert || !Number.isInteger(validPort) || validPort < 1 || validPort > 65535 ||
      !Number.isInteger(limit) || limit < 1 || !Number.isInteger(intervalMs) || intervalMs < 1) throw new Error("Configuração inválida.");
  let parsedOrigin;
  try { parsedOrigin = new URL(origin); } catch { throw new Error("Origem HTTPS inválida."); }
  if (parsedOrigin.protocol !== "https:" || parsedOrigin.origin !== origin || parsedOrigin.username || parsedOrigin.password) {
    throw new Error("Origem HTTPS inválida.");
  }
  const clients = new Map();
  let inFlight = 0;
  const send = (res, status, body, cors) => {
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
      "x-content-type-options": "nosniff", "vary": "Origin",
      ...(cors ? { "access-control-allow-origin": origin } : {})
    });
    res.end(JSON.stringify(body));
  };
  const server = https.createServer({ key, cert, minVersion: "TLSv1.2" }, (req, res) => {
    if (req.url !== ROUTE || req.headers.origin !== origin) return send(res, 403, { erro: "Acesso não permitido." }, false);
    if (req.method === "OPTIONS") {
      if (req.headers["access-control-request-method"] !== "POST" ||
          (req.headers["access-control-request-headers"] || "").toLowerCase().split(",").map((h) => h.trim()).some((h) => h && h !== "content-type")) {
        return send(res, 403, { erro: "Preflight não permitido." }, true);
      }
      res.writeHead(204, { "access-control-allow-origin": origin, "access-control-allow-methods": "POST",
        "access-control-allow-headers": "content-type", "access-control-max-age": "600", vary: "Origin" });
      return res.end();
    }
    if (req.method !== "POST") return send(res, 405, { erro: "Método não permitido." }, true);
    if (!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers["content-type"] || "")) {
      return send(res, 415, { erro: "Envie JSON em UTF-8." }, true);
    }
    const now = Date.now();
    const ip = req.socket.remoteAddress;
    let client = clients.get(ip);
    if (!client || now >= client.expires) {
      if (clients.size >= 10000) {
        for (const [address, entry] of clients) if (now >= entry.expires) clients.delete(address);
        if (clients.size >= 10000 && !clients.has(ip)) return send(res, 503, { erro: "Serviço ocupado." }, true);
      }
      client = { count: 0, expires: now + intervalMs };
      clients.set(ip, client);
    }
    if (++client.count > limit) return send(res, 429, { erro: "Limite de consultas atingido. Tente mais tarde." }, true);
    if (inFlight >= 10) return send(res, 503, { erro: "Serviço ocupado." }, true);
    inFlight++;
    let released = false;
    const controller = new AbortController();
    const release = () => { if (!released) { released = true; inFlight--; } };
    res.on("close", () => { controller.abort(); release(); });
    const chunks = [];
    let size = 0;
    let oversized = false;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        oversized = true;
        if (!res.headersSent) { res.setHeader("connection", "close"); send(res, 413, { erro: "Requisição muito grande." }, true); }
      } else if (!oversized) chunks.push(chunk);
    });
    req.on("end", async () => {
      let timeout;
      try {
        if (oversized) return;
        let payload;
        try {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
          payload = validateRequest(JSON.parse(text));
        } catch { return send(res, 400, { erro: "Dados inválidos ou cenário não suportado." }, true); }
        timeout = setTimeout(() => controller.abort(), 17000);
        const upstream = await fetch(`http://127.0.0.1:${validPort}${ROUTE}`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
          redirect: "error", signal: controller.signal
        });
        if (!upstream.ok) return send(res, upstream.status >= 400 && upstream.status < 500 ? 400 : 503,
          { erro: upstream.status < 500 ? "O motor recusou os dados." : "Motor temporariamente indisponível." }, true);
        const reader = upstream.body?.getReader();
        if (!reader) return send(res, 502, { erro: "Resposta inválida do motor." }, true);
        const data = [];
        let length = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          length += part.value.length;
          if (length > MAX_RESPONSE) { await reader.cancel(); return send(res, 502, { erro: "Resposta inválida do motor." }, true); }
          data.push(part.value);
        }
        let result;
        try { result = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(data))); }
        catch { return send(res, 502, { erro: "Resposta inválida do motor." }, true); }
        const items = result?.resultado?.objetos;
        if (!Array.isArray(items) || items.length !== 1) return send(res, 502, { erro: "Resposta inválida do motor." }, true);
        const item = items[0];
        if (item.estadoItem === "FALHA_TECNICA") {
          result.resultado = { objetos: [{ nObj: item.nObj, estadoItem: "FALHA_TECNICA" }] };
        } else if (["INCONSISTENCIA_ENTRADA", "NAO_IMPLEMENTADO"].includes(item.estadoItem)) {
          result.resultado = { objetos: [{
            nObj: item.nObj, estadoItem: item.estadoItem,
            erros: Array.isArray(item.erros) ? item.erros.map((error) => ({
              code: error.code, title: error.title, detail: error.detail, pointer: error.pointer
            })) : []
          }] };
        } else if (["CALCULADO", "CALCULO_SIMULADO"].includes(item.estadoItem)) {
          if (payload.dhFatoGerador.startsWith("2027-") && item.estadoItem !== "CALCULO_SIMULADO") {
            return send(res, 422, { erro: "Estado de cálculo não suportado." }, true);
          }
          try {
            validateResult(result, { value: payload.itens[0].baseCalculo, base: payload.itens[0].baseCalculo,
              datetime: payload.dhFatoGerador.slice(0, 16), offset: payload.dhFatoGerador.slice(19) });
          } catch { return send(res, 422, { erro: "Resultado incompleto ou cenário não suportado." }, true); }
        } else {
          return send(res, 502, { erro: "Estado do motor não reconhecido." }, true);
        }
        return send(res, 200, result, true);
      } catch {
        if (!res.headersSent && !res.destroyed) send(res, 503, { erro: "Motor temporariamente indisponível." }, true);
      } finally { clearTimeout(timeout); release(); }
    });
    req.on("error", () => { controller.abort(); release(); });
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 20000;
  return server;
}

if (require.main === module) {
  const mode = process.env.RTC_MODE;
  const origin = process.env.RTC_ALLOWED_ORIGIN;
  if (!["staging", "production"].includes(mode) ||
      (mode === "production" && origin !== "https://calculadoranovareforma.com.br") ||
      (mode === "staging" && origin === "https://calculadoranovareforma.com.br")) {
    throw new Error("Ambiente ou origem não permitidos.");
  }
  const port = Number(process.env.RTC_HTTPS_PORT || 8443);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Porta HTTPS inválida.");
  const server = createPublicEdge({
    key: readFileSync(process.env.RTC_TLS_KEY), cert: readFileSync(process.env.RTC_TLS_CERT),
    origin, gatewayPort: process.env.RTC_GATEWAY_PORT || 4188
  });
  server.listen(port, process.env.RTC_LISTEN_HOST || "127.0.0.1", () => console.log(`Borda RTC ${mode} iniciada.`));
}

module.exports = { createPublicEdge, validatePayload, validateRequest };
