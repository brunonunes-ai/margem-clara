"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { estimateDasMei2026 } = require("./das-mei-2026");

const ordinaryMei = {
  competence: "2026-01",
  meiActive: "yes",
  activity: "commerce",
  ordinarySituation: "yes"
};

test("estimates ordinary 2026 DAS amounts from official INSS, ICMS and ISS components", () => {
  // Receita Federal: INSS R$ 81,05, ICMS R$ 1,00, ISS R$ 5,00.
  // https://www8.receita.fazenda.gov.br/SimplesNacional/Noticias/NoticiaCompleta.aspx?id=c3b2044c-ff97-432a-b33c-ecf2a3df6dc3
  // Totais de referência: https://www.maracanau.ce.gov.br/novos-valores-do-das-mei-entram-em-vigor-em-2026-confira-a-orientacao-da-sala-do-empreendedor/
  for (const [activity, expected, amounts] of [
    ["commerce", 82.05, [81.05, 1, 0]],
    ["service", 86.05, [81.05, 0, 5]],
    ["both", 87.05, [81.05, 1, 5]]
  ]) {
    const result = estimateDasMei2026({ ...ordinaryMei, activity });
    assert.equal(result.status, "estimated");
    assert.equal(result.total, expected);
    assert.deepEqual(result.components.map((item) => item.amount), amounts);
    assert.equal(result.competence, "2026-01");
    assert.match(result.legalReference, /12\.797\/2025/);
    assert.match(result.source, /^https:\/\/www8\.receita\.fazenda\.gov\.br\//);
  }
});

test("blocks unsupported competence, missing eligibility and special situations", () => {
  for (const overrides of [
    { competence: "" },
    { competence: "2026-13" },
    { competence: "2027-01" },
    { meiActive: "" },
    { meiActive: "no" },
    { activity: "" },
    { activity: "trucker" },
    { ordinarySituation: "" },
    { ordinarySituation: "no" }
  ]) {
    const result = estimateDasMei2026({ ...ordinaryMei, ...overrides });
    assert.equal(result.status, "unavailable");
    assert.ok(result.message);
    assert.equal(result.total, undefined);
  }
});
