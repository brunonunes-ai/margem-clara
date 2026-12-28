# Calculadora Nova Reforma — portal gratuito de preço e margem

O acesso às calculadoras é gratuito, sem assinatura ou cobrança. O portal é voltado a MEIs, vendedores, comerciantes, prestadores de serviços, contadores e pequenos empresários. A calculadora de margem mostra valores **antes dos tributos** e oferece uma simulação manual separada, com percentuais escolhidos pelo usuário. Uma estimativa mensal separada do DAS-MEI geral de 2026 está disponível apenas nas condições informadas, sem homologação.

## Publicidade e patrocínios

O banner da Lilas Brechic, na página inicial, é publicidade direta independente do AdSense e direciona ao perfil informado no Instagram. A logomarca em `assets/lilas-brechic-logo.jpg` foi fornecida pelo responsável pelo projeto.

O script oficial do Google AdSense para anúncios automáticos está instalado uma única vez no `index.html`, com o identificador `ca-pub-6675017048254567`. O arquivo `ads.txt` publica a declaração `google.com, pub-6675017048254567, DIRECT, f08c47fec0942fa0` na raiz do site. A instalação técnica não comprova aprovação do site ou da conta no AdSense, nem garante que anúncios serão exibidos.

Antes de habilitar ou depender de monetização, confirme no AdSense a aprovação do site e configure os anúncios automáticos. Publique uma política de privacidade verdadeira, incluindo a consulta de CNPJ à BrasilAPI, o armazenamento local e provedores de publicidade. Configure a gestão de consentimento aplicável: para anúncios personalizados no EEE, Reino Unido e Suíça, o Google exige uma CMP certificada integrada ao TCF. Revise também as exigências aplicáveis ao público brasileiro. O script de terceiros pode acessar a página, que contém informações de CNPJ, custos e preços; não envie esses dados aos anunciantes e revise privacidade e segurança. O servidor Node.js permite o domínio do script na sua CSP; o GitHub Pages publica arquivos estáticos e não usa essa política de resposta do backend.

Referências: [anúncios automáticos](https://support.google.com/adsense/answer/9261307?hl=pt-BR), [ads.txt](https://support.google.com/adsense/answer/12171612?hl=pt-BR), [requisitos de consentimento](https://support.google.com/adsense/answer/13554116) e [política de privacidade para anúncios](https://support.google.com/adsense/answer/1348695).

## Hospedagem e domínio

O portal é hospedado gratuitamente no GitHub Pages. O domínio personalizado configurado para o site é `calculadoranovareforma.com.br`; o domínio precisa ter os registros DNS abaixo no Registro.br para que o endereço passe a funcionar. As alterações de DNS podem levar até 24 horas para se propagar.

Na zona DNS, crie quatro registros `A` para o nome `@`, apontando para `185.199.108.153`, `185.199.109.153`, `185.199.110.153` e `185.199.111.153`. Remova registros `A` conflitantes no mesmo nome. Opcionalmente, para também atender `www.calculadoranovareforma.com.br`, crie um registro `CNAME` para `www` apontando diretamente para `brunonunes-ai.github.io` (sem `/margem-clara`). Não crie registros DNS curinga.

Depois que o DNS estiver correto, o GitHub Pages poderá emitir o certificado HTTPS; ative **Enforce HTTPS** quando essa opção ficar disponível. Consulte a [documentação oficial do GitHub Pages sobre domínios personalizados](https://docs.github.com/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

## Executar localmente

Requer Node.js 18 ou superior. Use `.env.example` como referência e defina as variáveis no ambiente do processo (o servidor não lê arquivos `.env`). Defina um `ADMIN_TOKEN` longo e aleatório. Para resumo por IA, configure também `AI_API_URL` (endpoint compatível com Chat Completions), `AI_API_KEY` e `AI_MODEL`.

Inicie com `node server.js` e abra `http://127.0.0.1:4173`. O serviço consulta as fontes ao iniciar e repete a consulta no intervalo configurado em `SOURCE_POLL_INTERVAL_MS` (padrão: seis horas). O processo grava capturas e estado em `data/`; faça backup e restrinja acesso a essa pasta.

## Fluxo das fontes e regras

- Ao informar um CNPJ válido, a interface consulta a BrasilAPI e pode preencher o CNAE principal, UF e a opção MEI/Simples confirmada pela base. O CNPJ é enviado à BrasilAPI; quando a base não confirma MEI ou Simples, o sistema não presume Lucro Presumido ou Lucro Real.
- Em **Versões das premissas**, cada salvamento cria uma cópia local de nome, CNPJ, perfil, custos, preços, canal e tipo de oferta. Os dados ficam somente no navegador e dispositivo utilizados, sem sincronização ou backup, e podem ser apagados ao limpar os dados do navegador. Não use armazenamento local em dispositivo compartilhado.
- As abas **Venda para pessoa física** e **Venda entre empresas** mantêm alíquotas manuais independentes para a data da operação e o ano comparado; preços, custos e demais dados são compartilhados. As alíquotas começam em branco e podem ser salvas em versões locais das premissas. Edite-as no site para testar: isso não altera regras fiscais publicadas nem afeta outros visitantes.
- A simulação manual multiplica cada alíquota total pelo preço do cenário selecionado, sem ajustar descontos, frete, devoluções ou quantidade. Subtrai o resultado da contribuição antes de tributos e compara os valores dos dois períodos. É uma hipótese ilustrativa fornecida pelo usuário, não uma alíquota oficial, apuração ou valor devido; não considera regras fiscais, rateios nem o DAS-MEI. Confirme base e percentuais com um contador.
- A versão registra a identificação da base fiscal carregada ao salvar, mas não arquiva nem reaplica regras antigas. Ao restaurar, a calculadora usa as regras disponíveis no momento; o resultado pode mudar ou ficar indisponível. Reconsulte o CNPJ para atualizar o cadastro. O histórico do código e das regras publicadas fica no GitHub.
- `tax-rules.json` é a base pública de regras por venda. No momento, `calculationEnabled` está desligado e a lista está vazia; o motor fiscal não estima tributos por venda. A trava também impede a aprovação administrativa dessas regras. Os percentuais manuais não são regras fiscais nem taxas genéricas oficiais.
- O módulo independente `das-mei-2026.js` estima somente os valores mensais básicos de MEI geral de 2026, com as incidências de ICMS e ISS informadas pelo usuário. Não verifica enquadramento nem classificação, não inclui MEI caminhoneiro, benefícios, remissão, afastamento, pagamentos anteriores, multas ou juros e não calcula valor devido. A memória identifica competência, versão e [fonte da Receita Federal](https://www8.receita.fazenda.gov.br/SimplesNacional/Noticias/NoticiaCompleta.aspx?id=c3b2044c-ff97-432a-b33c-ecf2a3df6dc3); consulte o PGMEI para verificar e gerar a guia. O valor mensal não é distribuído automaticamente por venda.
- O módulo independente `simples-comercio-2026.js` estima o DAS unificado mensal em 2026 para comércio enquadrado na primeira faixa do [Anexo I da Resolução CGSN 140/2018](https://normasinternet2.receita.fazenda.gov.br/api/consulta-externa/ato/92278/anexo/48430): 4% da receita mensal informada. Exige receita positiva de até R$ 180 mil tanto no mês quanto nos 12 meses anteriores e confirmação explícita das demais condições de enquadramento na interface; não verifica o enquadramento. Inclui IRPJ, CSLL e CPP além de tributos sobre consumo e não calcula tributo por venda, valores extras ou saldo devido. Demais faixas, casos segregados, anos futuros e reforma estão indisponíveis. Não houve homologação contábil; confira no PGDAS-D.
- A publicação do portal e das calculadoras de margem não depende de homologação tributária. Sem regras fiscais e dados suficientes, a interface informa "Cálculo indisponível" e o motivo; não apresenta percentuais genéricos como impostos devidos.
- As páginas permitidas ficam definidas em `tax-rules.json`; o serviço aceita somente HTTPS em `gov.br` e `sebrae.com.br`, com redirecionamentos restritos aos mesmos domínios.
- PDFs capturados diretamente ou vinculados pelas páginas HTML são armazenados como snapshots privados, têm texto extraído para análise pela IA e podem ser baixados pelo endpoint administrativo `/api/documents/{id}/raw` com `Authorization: Bearer $ADMIN_TOKEN`. Arquivos inválidos ficam registrados como conteúdo não suportado.
- Cada alteração detectada cria uma captura local imutável, com URL final, horário, hash SHA-256 e tipo de conteúdo.
- O texto público pode ser enviado ao provedor de IA configurado para produzir resumo e propostas. Dados de CNPJ e vendas não são enviados nessa análise.
- As propostas ficam pendentes em `GET /api/proposals`, protegido por `Authorization: Bearer $ADMIN_TOKEN`. Nenhuma regra gerada pela IA é publicada automaticamente.
- O guia [`TAX-REVIEW.md`](TAX-REVIEW.md) registra as lacunas de modelagem e os dados/casos que um contador tributarista precisa revisar antes da ativação. O contrato técnico exige escopo, entradas, fonte/vigência e arredondamento; oferece mecanismos genéricos separados para taxa por operação, taxa efetiva progressiva e rateio de tributo informado para um período. Esses mecanismos não são, por si só, regras fiscais oficiais nem cobrem a apuração dos quatro regimes.
- Uma pessoa revisora envia `POST /api/proposals/{id}/approve`, com `reviewer` e casos contendo `operation`, `period`, `date`, `profile` e `expectedComponents` por tributo. Mesmo que os testes mecânicos passem, isso não confirma a interpretação jurídica; a rota permanece bloqueada enquanto `calculationEnabled` for `false`.
- `POST /api/proposals/reject` rejeita uma proposta. `POST /api/sources/sync` inicia consulta manual.
- `POST /api/simulate` recebe os dados de `operation`, `period` e `profile`, compara as regras vigentes na data da operação com a data escolhida em `comparisonDate` (2027, 2029, 2032 ou 2033 na interface). Resultados por operação e rateios do período permanecem separados; sem regras aprovadas em ambos os períodos, não calcula a carga tributária.
- O Sebrae é somente referência de comparação e não pode gerar regras fiscais.

Rotas administrativas exigem o cabeçalho `Authorization: Bearer <ADMIN_TOKEN>`. Exemplo de sincronização manual: `curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" http://127.0.0.1:4173/api/sources/sync`.

## Limites atuais

Este é um protótipo e não é homologado por contador ou pela Receita Federal. Os cálculos por venda para MEI, Simples Nacional, Lucro Presumido e Lucro Real ainda não estão habilitados; estimativas requerem regras, fórmulas, escopos e casos confiáveis para cada tributo e operação. Os cálculos genéricos do motor servem apenas como infraestrutura e não devem ser interpretados como alíquotas oficiais. Consulte `TAX-REVIEW.md` antes de propor a ativação. As URLs dos portais foram registradas, mas a resolução DNS desta sessão impediu validar uma consulta real; a primeira sincronização pode falhar se a rede do ambiente não tiver acesso externo. As páginas capturadas são snapshots HTML: publicação vinculada em PDF, anexos, login, APIs oficiais, extração jurídica completa e versionamento de documentos ainda precisam de integração específica.

Antes de publicar para empresários: completar o tratamento de documentos e APIs oficiais, revisar o escopo legal com especialistas, reforçar autenticação e autorização, usar HTTPS, criptografar dados, adicionar trilha de auditoria e retenção/LGPD, além de testes fiscais independentes.
