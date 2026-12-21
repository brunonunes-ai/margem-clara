"use strict";

const { createTaxBackend } = require("./tax-backend");

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const pollInterval = Math.max(60_000, Number(process.env.SOURCE_POLL_INTERVAL_MS || 6 * 60 * 60 * 1000));
const taxCatalog = require("./tax-rules.json");

const backend = createTaxBackend({
  calculationsEnabled: taxCatalog.calculationEnabled === true,
  publishedRules: taxCatalog.rules,
  aiConfig: {
    url: process.env.AI_API_URL,
    apiKey: process.env.AI_API_KEY,
    model: process.env.AI_MODEL
  }
});

async function main() {
  await backend.start();
  await new Promise((resolve, reject) => {
    backend.server.once("error", reject);
    backend.server.listen(port, host, resolve);
  });
  console.log(`Calculadora da Reforma Tributária local: http://${host}:${port}`);
  console.log(`Monitoramento de fontes: a cada ${Math.round(pollInterval / 60000)} minuto(s).`);
  if (!process.env.ADMIN_TOKEN) {
    console.warn("ADMIN_TOKEN ausente: sincronização manual e revisão de propostas estão bloqueadas.");
  }
  const sync = () => backend.syncSources().then((results) => {
    for (const result of results) {
      if (result.status === "error") console.error(`Fonte ${result.sourceId}: ${result.error}`);
      else if (result.changed) console.log(`Fonte ${result.sourceId} atualizada; análise: ${result.status}.`);
    }
  }).catch((error) => console.error(`Falha na sincronização: ${error.message}`));
  await sync();
  const timer = setInterval(sync, pollInterval);
  timer.unref();
}

main().catch((error) => {
  console.error(`Não foi possível iniciar o backend: ${error.message}`);
  process.exitCode = 1;
});
