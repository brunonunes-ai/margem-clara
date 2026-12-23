# Revisão fiscal antes da ativação

## Estado

Os cálculos tributários estão desativados. `tax-rules.json` não contém regras aprovadas e a trava impede o backend de simular tributos, expor regras ou aprovar propostas. Não altere `calculationEnabled` para `true` para contornar esta revisão.

O objetivo solicitado é uma estimativa orientativa por venda para Simples Nacional, Lucro Presumido e Lucro Real, cobrindo produtos e serviços. O motor atual aceita somente um percentual simples sobre a venda bruta; essa fórmula não modela adequadamente os três regimes. Não publique regras com taxas genéricas nem trate a estimativa como apuração fiscal.

## Levantamento de fontes oficiais

Pesquisa de 23/12/2026 em trechos indexados de fontes oficiais. Não foi possível abrir diretamente os textos e anexos oficiais neste ambiente por falha de resolução de rede. Estes apontamentos orientam a revisão: **não são uma validação jurídica nem autorizam publicar alíquotas**. Antes de implementar, confira os atos consolidados, eventuais alterações posteriores, os anexos e a vigência de cada disposição diretamente na fonte.

| Tema | Fonte oficial e ponto a conferir | Consequência para o projeto |
| --- | --- | --- |
| Simples Nacional | [LC 123/2006, art. 18 e anexos](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp123.htm): alíquotas efetivas e base de apuração mensal; [anexo I da Resolução CGSN 140/2018](https://normasinternet2.receita.fazenda.gov.br/api/consulta-externa/ato/92278/anexo/48430): faixas, deduções e partilha do comércio. | É necessário identificar o anexo e a atividade, calcular a alíquota efetiva com RBT12 e parcela a deduzir e tratar separadamente a composição por tributo e a segregação de receitas. A tabela do anexo I não serve automaticamente para serviços ou todas as operações de comércio. |
| Transição no Simples | [Receita Federal, Resolução CGSN 196/2026](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/novembro/comite-gestor-do-simples-nacional-publica-novas-regras-para-o-simples-nacional-e-para-a-transicao-da-reforma-tributaria): alterações da composição e da partilha relacionadas ao IBS/CBS a partir de 2027; [Ministério da Fazenda, Resolução CGSN 190/2026](https://www.gov.br/fazenda/pt-br/assuntos/noticias/2026/agosto/cgsn-atualiza-regras-do-simples-nacional-para-adequacao-a-reforma-tributaria-do-consumo): opção pelo regime regular de IBS/CBS. | Versões distintas por data e opção do contribuinte; não reaproveitar a partilha de 2026 como se valesse em 2027, nem presumir a opção pelo regime regular. |
| Reforma do consumo | [LC 214/2025](https://portaldalegislacao.presidencia.gov.br/ccivil_03/leis/lcp/lcp214.htm) e [Senado, alíquota de referência da CBS em 2027](https://www12.senado.leg.br/noticias/materias/2026/12/09/senado-fixa-em-10-5-a-aliquota-de-referencia-da-cbs-novo-tributo-para-2027): a notícia distingue a referência da CBS de 10,5% da alíquota-padrão de 10,4% em 2027 e menciona IBS de 0,1%, além de tratamentos diferenciados. | Não somar esses percentuais automaticamente à venda: conferir o ato normativo, a data, o regime, a base, o tratamento da operação e os créditos. Uma alíquota-padrão não é uma carga líquida individual. |
| Ano de teste de 2026 | [Receita Federal sobre obrigações acessórias da CBS/IBS](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/abril/reforma-tributaria-receita-federal-esclarece--que-nao-ha-aplicacao-de-multas-antes-de-90-dias-apos-a-publicacao-do-regulamento): a nota relaciona a dispensa de recolhimento ao cumprimento das condições informadas. | Não acrescentar automaticamente alíquotas de teste à carga de 2026. A incidência, as condições e as obrigações precisam ser conferidas para cada cenário. |
| IRPJ | [Orientação da Receita Federal sobre IRPJ](https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/tributos/IRPJ): imposto e adicional vinculados à base e ao período de apuração; [consulta sobre atividade no Lucro Presumido](https://www.in.gov.br/web/dou/-/solucao-de-consulta-n-4.019-srrf04/disit-de-11-de-junho-de-2026-711738372): o tratamento depende da atividade e das condições. | Apurar ou estimar a base do período e definir um método de alocação por venda. Não tratar um percentual de presunção como imposto final nem aplicar indistintamente o adicional a cada operação. |
| Lucro Real | [Receita Federal, perguntas e respostas sobre Lucro Real](https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/declaracoes-e-demonstrativos/ecf/perguntas-e-respostas-pessoa-juridica-2015/capitulo-vi-irpj-lucro-real.pdf/@@download/file): lucro do período sujeito a ajustes, com apuração por período. O documento é antigo e deve ser confrontado com a legislação vigente. | A venda isolada não fornece lucro ajustado, créditos ou compensações; são necessários dados do período e metodologia explícita de alocação antes de apresentar IRPJ/CSLL por venda. |

### Caso de conferência preliminar: Simples, comércio em 2026

Para discussão com o contador, suponha que a operação se enquadre integralmente no anexo I, sem segregações, deduções especiais, substituição tributária ou outras exceções, com RBT12 de R$ 200.000 e receita da venda de R$ 1.000. O trecho indexado do anexo I informa, para essa faixa, alíquota nominal de 7,30% e parcela a deduzir de R$ 5.940. Pela fórmula de alíquota efetiva, o resultado aritmético é `(200.000 × 0,073 − 5.940) / 200.000 = 4,33%`; aplicar essa proporção à venda dá R$ 43,30.

Para a segunda faixa, o mesmo anexo indexado apresenta a seguinte **partilha do valor do Simples**, não percentuais adicionais sobre a venda:

| Componente | Participação no valor partilhado |
| --- | ---: |
| IRPJ | 5,50% |
| CSLL | 3,50% |
| Cofins | 12,74% |
| PIS/Pasep | 2,76% |
| CPP | 41,50% |
| ICMS | 34,00% |

Esses percentuais somam 100% da partilha indicada, não 100% do faturamento. A aplicação concreta, incluindo arredondamentos, segregações, sublimites e mudanças de vigência, deve ser conferida no ato oficial e no PGDAS-D; não multiplique essas parcelas automaticamente em outros cenários ou em 2027.

Este é apenas um **exemplo preliminar de rateio**, não um DAS oficial, uma partilha validada nem um caso aprovado. A apuração é mensal; condições da empresa e da receita podem alterar o resultado. O contador deve conferir o anexo consolidado, a competência e o resultado por tributo no PGDAS-D, sem dados reais no repositório, antes de usar este exemplo como teste.

### Lacunas críticas para ativação

- A base atual não registra anexo, segregação da receita, município do ISS, situação de substituição tributária, benefícios ou escolha do Simples para IBS/CBS.
- O motor e o formato dos casos suportam apenas taxa fixa sobre venda bruta. Faltam faixas e partilha, créditos/débitos, regras por competência e apuração por período.
- A comparação usa o dia atual e 01/01/2027 fixos; antes de ativar, deve oferecer períodos explícitos para não comparar datas inadequadas após 2027.
- A consulta pública atual usa GitHub Pages; o backend de monitoramento e a aprovação administrativa não funcionam nessa hospedagem estática. Uma implantação Node.js separada, com persistência e controles de segurança, precisa ser preparada e validada se esses recursos forem necessários em produção.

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
