# Revisão fiscal antes da ativação

## Estado

Os cálculos tributários estão desativados. `tax-rules.json` não contém regras aprovadas e a trava impede o backend de simular tributos, expor regras ou aprovar propostas. Não altere `calculationEnabled` para `true` para contornar esta revisão.

O objetivo solicitado é uma estimativa orientativa por venda para MEI, Simples Nacional, Lucro Presumido e Lucro Real, cobrindo produtos e serviços. A infraestrutura agora exige regras tipadas, escopo explícito, entradas obrigatórias, vigência, fonte e arredondamento; separa tributos calculados na operação de rateios gerenciais de tributos de período e registra as entradas usadas na memória de cálculo. Os tipos genéricos disponíveis (taxa por operação, taxa efetiva progressiva e rateio por participação na receita do período) não são regras oficiais e não modelam, sozinhos, os regimes tributários. Não publique taxas genéricas nem trate os mecanismos como apuração fiscal.

## Infraestrutura P0 implementada

- O contrato de regra rejeita o tipo legado de percentual genérico e valida dados obrigatórios, escopo, fórmula tipada, arredondamento, fonte HTTPS, referência legal, vigência e revisão/testes para publicação.
- A simulação recebe dados separados de perfil, operação e período; cada componente registra fórmula, valores de entrada, base, regra/versão, fonte, vigência e arredondamento.
- A resposta separa `operationAmount` de `allocatedPeriodAmount`. O rateio do período usa explicitamente o tributo e a receita do período informados, e não deve ser apresentado como imposto apurado isoladamente naquela venda.
- A interface permite informar operação e período, escolhe um ano de comparação e mostra os componentes/rateios em separado. Os campos são persistidos somente no histórico local do navegador.
- A trava de produção permanece desligada e a base pública continua vazia. Nenhuma alíquota real ou fórmula fiscal validada foi adicionada.

## Decisões e modelagem pendentes

- Aprovar o escopo operacional: operações nacionais, canais B2C/B2B/e-commerce, estados e municípios cobertos, descontos, devoluções e critérios de competência.
- Definir quais tributos entram no resultado e quais ficam fora, inclusive ICMS, ISS, IPI, PIS/Cofins, IBS/CBS durante a transição, substituição tributária, DIFAL, retenções, benefícios e regimes especiais.
- Para o MEI, documentar as regras de enquadramento, atividade, limites e obrigações aplicáveis por data; não deduzir imposto da venda sem uma metodologia de alocação revisada.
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

Cubra produtos e serviços, os quatro regimes solicitados, B2C e B2B, UF/município quando aplicável, datas de transição, limites/faixas e casos de fronteira. Os resultados esperados devem vir de revisão contábil independente; não use a saída do próprio motor para criar seus oráculos.

## Critérios para reabrir a ativação

1. Aprovar por escrito o escopo e as exclusões.
2. Implementar as fórmulas específicas necessárias; não converter regras progressivas, de créditos ou de lucro em percentual genérico sobre a venda.
3. Atualizar casos de teste para validar componentes tributários, entradas, memória de cálculo e premissas, não somente uma alíquota ou total.
4. Passar os casos revisados e testes de fronteira para cada combinação incluída.
5. Obter revisão de contador tributarista e revisão técnica independente.
6. Só então habilitar `calculationEnabled` com uma base versionada e regras aprovadas.

Até esses critérios serem atendidos, o comportamento correto é mostrar indisponibilidade de cálculo, não estimar alíquotas.
