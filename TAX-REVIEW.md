# Revisão fiscal antes da ativação

## Estado

Os cálculos tributários estão desativados. `tax-rules.json` não contém regras aprovadas e a trava impede o backend de simular tributos, expor regras ou aprovar propostas. Não altere `calculationEnabled` para `true` para contornar esta revisão.

O objetivo solicitado é uma estimativa orientativa por venda para Simples Nacional, Lucro Presumido e Lucro Real, cobrindo produtos e serviços. O motor atual aceita somente um percentual simples sobre a venda bruta; essa fórmula não modela adequadamente os três regimes. Não publique regras com taxas genéricas nem trate a estimativa como apuração fiscal.

## Decisões e modelagem pendentes

- Definir o escopo operacional inicial: operações nacionais, canais B2C/B2B/e-commerce, estados e municípios cobertos, descontos, devoluções e critérios de competência.
- Definir quais tributos entram no resultado e quais ficam fora, inclusive ICMS, ISS, IPI, PIS/Cofins, IBS/CBS durante a transição, substituição tributária, DIFAL, retenções, benefícios e regimes especiais.
- Para o Simples Nacional, documentar o anexo e a atividade, a faixa por receita bruta acumulada em 12 meses, a parcela a deduzir e o fator R quando aplicável; validar como cada tributo é repartido e os efeitos da transição por data.
- Para o Lucro Presumido, definir atividade, percentuais de presunção, periodicidade, adicional aplicável, contribuições e tributos estaduais/municipais pertinentes. Uma parcela de imposto trimestral não deve ser apresentada como imposto efetivamente apurado numa única venda sem metodologia explícita.
- Para o Lucro Real, definir como receitas, custos, créditos, despesas e ajustes do período seriam alocados a uma venda. Sem isso, uma estimativa por operação não equivale à apuração do IRPJ/CSLL nem dos tributos sobre consumo.
- Identificar os dados ausentes da interface antes de fechar escopos, especialmente município para ISS e os dados necessários para créditos, margem, descontos e particularidades do produto/serviço.

## Evidência e casos de teste exigidos

Para cada regra candidata, registrar fonte oficial, dispositivo legal, jurisdição, início/fim de vigência, operação alcançada e data de consulta. O contador revisor deve registrar nome ou identificação profissional, data, interpretação adotada, exclusões e aprovação.

Cada caso revisado deve conter, no mínimo:

| Grupo | Dados a registrar |
| --- | --- |
| Operação | Data, venda bruta, descontos/devoluções, produto ou serviço, canal, UF de origem/destino e município quando pertinente |
| Perfil | Regime, atividade/CNAE, NCM ou código de serviço, receita bruta acumulada em 12 meses e folha quando relevantes |
| Lucro Real | Premissas de custos/despesas, créditos e ajustes do período, com método explícito de alocação por venda |
| Resultado esperado | Valor-base, valor e alíquota por tributo, total, arredondamento e explicação da metodologia |
| Rastreabilidade | Fontes oficiais, artigos/dispositivos, vigência, versão da base e identificação/data da revisão contábil |

Cubra produtos e serviços, todos os regimes solicitados, B2C e B2B, UF/município quando aplicável, datas de transição, limites/faixas e casos de fronteira. Os resultados esperados devem vir de revisão contábil independente; não use a saída do próprio motor para criar seus oráculos.

## Critérios para reabrir a ativação

1. Aprovar por escrito o escopo e as exclusões.
2. Implementar as fórmulas específicas necessárias; não converter regras progressivas, de créditos ou de lucro em percentual genérico sobre a venda.
3. Atualizar o contrato dos casos de teste para validar componentes tributários e premissas, não somente uma alíquota e um total.
4. Passar os casos revisados e testes de fronteira para cada combinação incluída.
5. Obter revisão de contador tributarista e revisão técnica independente.
6. Só então habilitar `calculationEnabled` com uma base versionada e regras aprovadas.

Até esses critérios serem atendidos, o comportamento correto é mostrar indisponibilidade de cálculo, não estimar alíquotas.
