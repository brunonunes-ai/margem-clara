"use strict";

(function init(global) {
  const decimal = /^\d{1,13}(?:\.\d{1,2})?$/;
  const rate = /^\d{1,3}(?:\.\d{1,4})?$/;
  const validNumber = (value, pattern) => typeof value === "string" && pattern.test(value) && Number.isFinite(Number(value));
  const states = {
    AC: "12", AL: "27", AP: "16", AM: "13", BA: "29", CE: "23", DF: "53", ES: "32",
    GO: "52", MA: "21", MT: "51", MS: "50", MG: "31", PA: "15", PB: "25", PR: "41",
    PE: "26", PI: "22", RJ: "33", RN: "24", RS: "43", RO: "11", RR: "14", SC: "42",
    SP: "35", SE: "28", TO: "17"
  };

  function operation(fields) {
    if (fields.regime !== "regular") throw new Error("Cálculo indisponível: este regime ainda não está implementado neste laboratório.");
    if (!["produto", "servico"].includes(fields.kind)) throw new Error("Selecione produto ou serviço.");
    const datePart = fields.datetime?.slice(0, 10);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(datePart || "") &&
      Number.isFinite(Date.parse(datePart)) && new Date(datePart).toISOString().slice(0, 10) === datePart;
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(fields.datetime) || !validDate ||
        !["-02:00", "-03:00", "-04:00", "-05:00"].includes(fields.offset) ||
        !Number.isFinite(Date.parse(fields.datetime + ":00" + fields.offset))) {
      throw new Error("Informe data, hora e fuso do fato gerador.");
    }
    const year = Number(fields.datetime.slice(0, 4));
    if (year !== 2026 && year !== 2027) throw new Error("Cálculo indisponível: somente exemplos de 2026 e 2027 foram testados neste laboratório.");
    if (!Object.hasOwn(states, fields.uf) || !/^\d{7}$/.test(fields.municipio) ||
        !fields.municipio.startsWith(states[fields.uf])) throw new Error("Informe a UF e o código IBGE de sete dígitos do município de destino, compatíveis entre si.");
    if (!fields.destinationConfirmed) throw new Error("Confirme que o destino informado é a localidade tributária aplicável.");
    if (typeof fields.code !== "string" || !new RegExp(fields.kind === "produto" ? "^\\d{8}$" : "^\\d{9}$").test(fields.code)) throw new Error(fields.kind === "produto" ? "Informe uma NCM de oito dígitos." : "Informe uma NBS de nove dígitos.");
    if (typeof fields.cst !== "string" || typeof fields.classification !== "string" ||
        !/^\d{3}$/.test(fields.cst) || !/^\d{6}$/.test(fields.classification)) throw new Error("Informe CST de três dígitos e cClassTrib de seis dígitos.");
    if (!validNumber(fields.value, decimal) || !validNumber(fields.base, decimal)) throw new Error("Informe o valor da operação e a base de cálculo em reais, com até duas casas decimais.");
    if (!fields.confirmed) throw new Error("Confirme as premissas para continuar.");
    const item = {
      numero: 1, [fields.kind === "produto" ? "ncm" : "nbs"]: fields.code,
      cst: fields.cst, cClassTrib: fields.classification, baseCalculo: fields.base
    };
    if (year === 2027) {
      if (![fields.cbs, fields.ufRate, fields.cityRate].every((v) => validNumber(v, rate) && Number(v) <= 100)) {
        throw new Error("Informe as três alíquotas nominais de 2027, em pontos percentuais, entre 0 e 100.");
      }
      item.aliquotasNominais = { cbs: fields.cbs, ibsEstadual: fields.ufRate, ibsMunicipal: fields.cityRate };
    }
    return {
      id: "homologacao-local", versao: "1.0.0",
      dhFatoGerador: fields.datetime + ":00" + fields.offset,
      municipio: Number(fields.municipio), uf: fields.uf, itens: [item]
    };
  }

  function cents(value) {
    if (typeof value !== "string" || !/^\d{1,13}\.\d{2}$/.test(value)) return null;
    return BigInt(value.replace(".", ""));
  }

  function onlyKeys(object, allowed) {
    return object && typeof object === "object" && !Array.isArray(object) &&
      Object.keys(object).every((key) => allowed.includes(key));
  }

  function apiEndpoint(origin) {
    if (!origin) return "/api/rtc/regime-regular";
    let url;
    try { url = new URL(origin); } catch { throw new Error("Configuração da API inválida."); }
    if (url.protocol !== "https:" || url.origin !== origin || url.username || url.password) {
      throw new Error("Configuração da API deve usar uma origem HTTPS exata.");
    }
    return `${origin}/api/rtc/regime-regular`;
  }

  function result(envelope, fields) {
    if (!envelope || !envelope.versaoAplicacao || !envelope.versaoBase ||
        !Array.isArray(envelope.resultado?.objetos) || envelope.resultado.objetos.length !== 1) {
      throw new Error("Cálculo indisponível: resposta ou versão do motor incompleta.");
    }
    if (envelope.versaoAplicacao !== "1.7.3" || envelope.versaoBase !== "V0074") {
      throw new Error("Cálculo indisponível: versão do motor ou da base ainda não testada neste laboratório.");
    }
    const item = envelope.resultado.objetos[0];
    if (!["CALCULADO", "CALCULO_SIMULADO"].includes(item.estadoItem)) {
      const details = item.estadoItem !== "FALHA_TECNICA" && Array.isArray(item.erros)
        ? item.erros.map((e) => e.detail || e.title || e.code).filter(Boolean).join("; ") : "";
      const labels = { INCONSISTENCIA_ENTRADA: "Entrada inconsistente", NAO_IMPLEMENTADO: "Operação não implementada", FALHA_TECNICA: "Falha técnica" };
      throw new Error(`Cálculo indisponível: ${labels[item.estadoItem] || "estado não reconhecido"} (${item.estadoItem || "não informado"}).${details ? ` ${details}` : ""}`);
    }
    if (item.tribCalc?.IS) throw new Error("Cálculo indisponível: Imposto Seletivo ainda não é suportado neste formulário.");
    const ibs = item.tribCalc?.IBSCBS;
    const group = ibs?.gIBSCBS;
    const cbs = group?.gCBS;
    const uf = group?.gIBSUF;
    const city = group?.gIBSMun;
    if (!onlyKeys(item.tribCalc, ["IBSCBS"]) ||
        !onlyKeys(ibs, ["CST", "cClassTrib", "gIBSCBS", "memoriaCalculo"]) ||
        !onlyKeys(group, ["vBC", "gIBSUF", "gIBSMun", "vIBS", "gCBS"]) ||
        !onlyKeys(cbs, ["pCBS", "gRed", "vCBS"]) ||
        !onlyKeys(uf, ["pIBSUF", "gRed", "vIBSUF"]) ||
        !onlyKeys(city, ["pIBSMun", "gRed", "vIBSMun"]) ||
        [cbs, uf, city].some((tax) => tax.gRed != null && !onlyKeys(tax.gRed, ["pRedAliq", "pAliqEfet"]))) {
      throw new Error("Cálculo indisponível: o motor retornou grupos tributários ainda não suportados.");
    }
    if (!["cbs", "ibsUF", "ibsMun"].every((key) => typeof ibs.memoriaCalculo?.[key] === "string" && ibs.memoriaCalculo[key].trim())) {
      throw new Error("Cálculo indisponível: memória de cálculo incompleta.");
    }
    const amounts = [cbs?.vCBS, uf?.vIBSUF, city?.vIBSMun];
    if (amounts.some((amount) => cents(amount) === null)) throw new Error("Cálculo indisponível: o motor não retornou todos os componentes esperados.");
    const enteredBase = fields.base.includes(".") ? fields.base.split(".") : [fields.base, ""];
    const normalizedBase = `${enteredBase[0]}.${enteredBase[1].padEnd(2, "0")}`;
    if (cents(group.vBC) === null || cents(group.vBC) !== cents(normalizedBase) ||
        cents(group.vIBS) === null || cents(group.vIBS) !== cents(uf.vIBSUF) + cents(city.vIBSMun)) {
      throw new Error("Cálculo indisponível: base ou componentes retornados são inconsistentes.");
    }
    const total = amounts.reduce((sum, amount) => sum + cents(amount), 0n);
    const formattedTotal = `${total / 100n}.${String(total % 100n).padStart(2, "0")}`;
    const lines = [
      `Estado: ${item.estadoItem === "CALCULADO" ? "Cálculo realizado pelo motor" : "Cálculo simulado"} (${item.estadoItem})${envelope.avisoDadosSimulados ? ` — aviso do motor: ${envelope.avisoDadosSimulados}` : ""}`,
      `Valor informado da operação: R$ ${fields.value}`,
      `Base informada: R$ ${fields.base}`,
      `CBS: R$ ${cbs.vCBS}; IBS estadual: R$ ${uf.vIBSUF}; IBS municipal: R$ ${city.vIBSMun}`,
      `Soma destes componentes: R$ ${formattedTotal}. Não inclui outros tributos.`,
      `Data e hora: ${fields.datetime}${fields.offset}; aplicação: ${envelope.versaoAplicacao}; base: ${envelope.versaoBase}`,
      ...[["CBS", cbs, "pCBS"], ["IBS estadual", uf, "pIBSUF"], ["IBS municipal", city, "pIBSMun"]].map(([label, tax, key]) =>
        `${label}: alíquota ${tax[key] ?? "não informada"}%; redução ${tax.gRed?.pRedAliq ?? "não informada"}%; alíquota efetiva ${tax.gRed?.pAliqEfet ?? "não informada"}%.`),
      "Entenda seu cálculo: a base foi informada por você, não determinada ou verificada pelo sistema. O motor aplicou à base as regras da classificação informada; a memória abaixo apresenta os fundamentos e reduções quando fornecidos pelo motor. Mudanças na operação, classificação, localidade ou data podem alterar o resultado.",
      ...Object.entries(ibs.memoriaCalculo || {}).map(([key, text]) => `${key}: ${text}`),
      "Os resultados apresentados são estimativas orientativas e não substituem a apuração fiscal realizada por profissional habilitado."
    ];
    return lines.join("\n\n");
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { operation, result, apiEndpoint };
  if (!global.document) return;
  const form = global.document.getElementById("rtc-form");
  const output = global.document.getElementById("rtc-result");
  const explanation = global.document.getElementById("rtc-explanation");
  const rates = global.document.getElementById("rtc-rates");
  let pending;
  let generation = 0;
  form.addEventListener("input", () => {
    generation += 1;
    if (pending) pending.abort();
    output.textContent = "Dados alterados. Consulte novamente.";
    explanation.textContent = "";
  });
  form.elements.datetime.addEventListener("change", () => {
    rates.hidden = !form.elements.datetime.value.startsWith("2027-");
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form).entries());
    fields.confirmed = form.elements.confirmed.checked;
    fields.destinationConfirmed = form.elements.destinationConfirmed.checked;
    let payload;
    try { payload = operation(fields); } catch (error) { output.textContent = error.message; return; }
    const current = ++generation;
    pending = new AbortController();
    const button = form.querySelector("button");
    button.disabled = true;
    output.textContent = "Consultando o motor oficial local...";
    explanation.textContent = "";
    try {
      const endpoint = apiEndpoint(global.document.querySelector('meta[name="rtc-api-origin"]').content);
      const requestBody = endpoint.startsWith("/") ? payload : {
        operacao: payload,
        premissas: { destinoLocalTributario: fields.destinationConfirmed, semISOuGruposEspeciais: fields.confirmed }
      };
      const response = await fetch(endpoint, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(requestBody),
        signal: pending.signal
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.erro || "O motor recusou os dados. Confira as informações e tente novamente.");
      if (current === generation) {
        const [summary, detail] = result(body, fields).split("\n\nEntenda seu cálculo: ");
        output.textContent = summary;
        explanation.textContent = detail;
      }
    } catch (error) {
      if (current === generation) output.textContent = error.message || "Cálculo indisponível: falha de comunicação.";
    } finally {
      if (current === generation) pending = undefined;
      button.disabled = false;
    }
  });
})(typeof globalThis === "undefined" ? window : globalThis);
