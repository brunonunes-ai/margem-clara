# Calculadora da Reforma Tributária — protótipo com monitor tributário

## Executar localmente

Requer Node.js 18 ou superior. Use `.env.example` como referência e defina as variáveis no ambiente do processo (o servidor não lê arquivos `.env`). Defina um `ADMIN_TOKEN` longo e aleatório. Para resumo por IA, configure também `AI_API_URL` (endpoint compatível com Chat Completions), `AI_API_KEY` e `AI_MODEL`.

Inicie com `node server.js` e abra `http://127.0.0.1:4173`. O serviço consulta as fontes ao iniciar e repete a consulta no intervalo configurado em `SOURCE_POLL_INTERVAL_MS` (padrão: seis horas). O processo grava capturas e estado em `data/`; faça backup e restrinja acesso a essa pasta.

## Fluxo das fontes e regras

- Ao informar um CNPJ válido, a interface consulta a BrasilAPI e pode preencher o CNAE principal, UF e a opção MEI/Simples confirmada pela base. O CNPJ é enviado à BrasilAPI; quando a base não confirma MEI ou Simples, o sistema não presume Lucro Presumido ou Lucro Real.
- `tax-rules.json` contém taxas gerais provisórias de CBS/IBS publicadas em fontes gerais da reforma para permitir um cálculo demonstrativo. Essas regras não substituem legislação, alíquotas específicas por setor ou revisão de contador.
- No GitHub Pages, a interface usa `tax-rules.json` como base pública. O motor não calcula alíquotas enquanto não houver regras com revisão e testes registrados em `status: published`.
- As páginas permitidas ficam definidas em `tax-rules.json`; o serviço aceita somente HTTPS em `gov.br` e `sebrae.com.br`, com redirecionamentos restritos aos mesmos domínios.
- PDFs capturados diretamente ou vinculados pelas páginas HTML são armazenados como snapshots privados, têm texto extraído para análise pela IA e podem ser baixados pelo endpoint administrativo `/api/documents/{id}/raw` com `Authorization: Bearer $ADMIN_TOKEN`. Arquivos inválidos ficam registrados como conteúdo não suportado.
- Cada alteração detectada cria uma captura local imutável, com URL final, horário, hash SHA-256 e tipo de conteúdo.
- O texto público pode ser enviado ao provedor de IA configurado para produzir resumo e propostas. Dados de CNPJ e vendas não são enviados nessa análise.
- As propostas ficam pendentes em `GET /api/proposals`, protegido por `Authorization: Bearer $ADMIN_TOKEN`. Nenhuma regra gerada pela IA é publicada automaticamente.
- Uma pessoa revisora envia `POST /api/proposals/{id}/approve`, com `reviewer` e pelo menos um `testCases` contendo `grossSale`, `expectedRatePercent`, `expectedAmount`, `date` e `profile`. O backend executa os casos antes de publicar. A revisão deve ser feita por contador tributarista; passar os testes mecânicos não confirma a interpretação jurídica.
- `POST /api/proposals/reject` rejeita uma proposta. `POST /api/sources/sync` inicia consulta manual.
- `POST /api/simulate` compara regras aprovadas aplicáveis à data atual e a 2027. Sem regra aprovada em ambos os períodos, não calcula a carga tributária.
- O Sebrae é somente referência de comparação e não pode gerar regras fiscais.

Rotas administrativas exigem o cabeçalho `Authorization: Bearer <ADMIN_TOKEN>`. Exemplo de sincronização manual: `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" http://127.0.0.1:4173/api/sources/sync`.

## Limites atuais

Este é um protótipo local, não um serviço de produção. As URLs dos portais foram registradas, mas a resolução DNS desta sessão impediu validar uma consulta real; a primeira sincronização pode falhar se a rede do ambiente não tiver acesso externo. As páginas capturadas são snapshots HTML: publicação vinculada em PDF, anexos, login, APIs oficiais, extração jurídica completa e versionamento de documentos ainda precisam de integração específica. A fórmula do motor ainda suporta apenas percentual simples sobre venda bruta e não cobre a complexidade tributária brasileira.

Antes de publicar para empresários: completar o tratamento de documentos e APIs oficiais, revisar o escopo legal com especialistas, reforçar autenticação e autorização, usar HTTPS, criptografar dados, adicionar trilha de auditoria e retenção/LGPD, além de testes fiscais independentes.
