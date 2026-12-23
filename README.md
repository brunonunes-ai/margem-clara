# Calculadora da Reforma Tributária — protótipo com monitor tributário

## Executar localmente

Requer Node.js 18 ou superior. Use `.env.example` como referência e defina as variáveis no ambiente do processo (o servidor não lê arquivos `.env`). Defina um `ADMIN_TOKEN` longo e aleatório. Para resumo por IA, configure também `AI_API_URL` (endpoint compatível com Chat Completions), `AI_API_KEY` e `AI_MODEL`.

Inicie com `node server.js` e abra `http://127.0.0.1:4173`. O serviço consulta as fontes ao iniciar e repete a consulta no intervalo configurado em `SOURCE_POLL_INTERVAL_MS` (padrão: seis horas). O processo grava capturas e estado em `data/`; faça backup e restrinja acesso a essa pasta.

## Fluxo das fontes e regras

- Ao informar um CNPJ válido, numérico ou alfanumérico, a interface consulta a BrasilAPI e pode preencher razão social, CNAE principal, endereço cadastral e a opção MEI/Simples confirmada pela base. Confira os dados cadastrais: eles podem estar incompletos ou desatualizados e não determinam, por si só, o tratamento fiscal. O CNPJ é enviado à BrasilAPI, cujo suporte e disponibilidade dependem do provedor; quando a base não confirma MEI ou Simples, o sistema não presume Lucro Presumido ou Lucro Real.
- Em **Versões das premissas**, cada salvamento cria uma cópia local de nome, CNPJ, endereço, perfil, custos, preços, canal e tipo de oferta. Os dados ficam somente no navegador e dispositivo utilizados, sem sincronização ou backup, e podem ser apagados ao limpar os dados do navegador. Não use armazenamento local em dispositivo compartilhado.
- A versão registra a identificação da base fiscal carregada ao salvar, mas não arquiva nem reaplica regras antigas. Ao restaurar, a calculadora usa as regras disponíveis no momento; o resultado pode mudar ou ficar indisponível. Reconsulte o CNPJ para atualizar o cadastro. O histórico do código e das regras publicadas fica no GitHub.
- `tax-rules.json` é a base pública de regras. No momento, `calculationEnabled` está desligado e a lista está vazia; a interface e o backend não estimam tributos. A trava também impede a aprovação administrativa de regras. Não são usadas taxas genéricas como substituto.
- As páginas permitidas ficam definidas em `tax-rules.json`; o serviço aceita somente HTTPS em `gov.br` e `sebrae.com.br`, com redirecionamentos restritos aos mesmos domínios.
- PDFs capturados diretamente ou vinculados pelas páginas HTML são armazenados como snapshots privados, têm texto extraído para análise pela IA e podem ser baixados pelo endpoint administrativo `/api/documents/{id}/raw` com `Authorization: Bearer $ADMIN_TOKEN`. Arquivos inválidos ficam registrados como conteúdo não suportado.
- Cada alteração detectada cria uma captura local imutável, com URL final, horário, hash SHA-256 e tipo de conteúdo.
- O texto público pode ser enviado ao provedor de IA configurado para produzir resumo e propostas. Dados de CNPJ e vendas não são enviados nessa análise.
- As propostas ficam pendentes em `GET /api/proposals`, protegido por `Authorization: Bearer $ADMIN_TOKEN`. Nenhuma regra gerada pela IA é publicada automaticamente.
- O guia [`TAX-REVIEW.md`](TAX-REVIEW.md) registra as lacunas de modelagem e os dados/casos que um contador tributarista precisa revisar antes da ativação. O formato atual de regra é apenas um percentual simples sobre a venda bruta e não representa, sozinho, a apuração dos três regimes.
- Uma pessoa revisora envia `POST /api/proposals/{id}/approve`, com `reviewer` e casos de teste contendo `grossSale`, `expectedRatePercent`, `expectedAmount`, `date` e `profile`. Mesmo que os testes mecânicos passem, isso não confirma a interpretação jurídica; a rota permanece bloqueada enquanto `calculationEnabled` for `false`.
- `POST /api/proposals/reject` rejeita uma proposta. `POST /api/sources/sync` inicia consulta manual.
- `POST /api/simulate` compara regras aprovadas aplicáveis à data atual e a 2027. Sem regra aprovada em ambos os períodos, não calcula a carga tributária.
- O Sebrae é somente referência de comparação e não pode gerar regras fiscais.

Rotas administrativas exigem o cabeçalho `Authorization: Bearer <ADMIN_TOKEN>`. Exemplo de sincronização manual: `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" http://127.0.0.1:4173/api/sources/sync`.

## Limites atuais

Este é um protótipo local, não um serviço de produção. Os cálculos de Simples Nacional, Lucro Presumido e Lucro Real ainda não estão habilitados nem validados; a estimativa por venda requer regras, fórmulas e escopos revisados por contador para cada tributo e operação. Consulte `TAX-REVIEW.md` antes de propor a ativação. As URLs dos portais foram registradas, mas a resolução DNS desta sessão impediu validar uma consulta real; a primeira sincronização pode falhar se a rede do ambiente não tiver acesso externo. As páginas capturadas são snapshots HTML: publicação vinculada em PDF, anexos, login, APIs oficiais, extração jurídica completa e versionamento de documentos ainda precisam de integração específica.

Antes de publicar para empresários: completar o tratamento de documentos e APIs oficiais, revisar o escopo legal com especialistas, reforçar autenticação e autorização, usar HTTPS, criptografar dados, adicionar trilha de auditoria e retenção/LGPD, além de testes fiscais independentes.
