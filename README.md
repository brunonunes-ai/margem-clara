# Calculadora Reforma Tributária — portal gratuito de preço e margem

O acesso às calculadoras é gratuito, sem assinatura ou cobrança. O portal é voltado a MEIs, vendedores, comerciantes, prestadores de serviços, contadores e pequenos empresários. A calculadora de margem mostra valores **antes dos tributos**. Uma estimativa mensal separada do DAS-MEI geral de 2026 está disponível apenas nas condições informadas, sem homologação.

## Publicidade e patrocínios

O modelo pretendido é financiar o acesso gratuito com Google AdSense, banners comerciais e patrocínios. **Nenhum anúncio ou script de publicidade está ativo**; ainda não há sistema de banners ou cadastro de patrocinadores.

O ID público de editor informado para o AdSense é `pub-6675017048254567` (identificador do script: `ca-pub-6675017048254567`). A opção pretendida é usar anúncios automáticos. Antes de ativá-los:

1. Verificar no AdSense a aprovação do site e configurar os anúncios automáticos; ter uma conta aprovada não garante aprovação de cada site.
2. Elaborar e publicar uma política de privacidade verdadeira para o portal, incluindo a consulta de CNPJ à BrasilAPI, o armazenamento local e os provedores de publicidade. Definir o contato responsável e revisar as exigências legais aplicáveis.
3. Configurar a gestão de consentimento aplicável. Para anúncios personalizados no EEE, Reino Unido e Suíça, o Google exige uma CMP certificada integrada ao TCF. Validar também as exigências aplicáveis ao público brasileiro; não tratar uma mensagem informal como substituta da solução exigida.
4. Conferir os riscos de carregar scripts de terceiros em uma página que recebe dados de CNPJ, custos e preços. Não enviar esses valores aos anunciantes; o código de terceiros pode acessar a página e exige revisão de segurança e privacidade.
5. Se o Google exigir `ads.txt`, publicá-lo em `https://calculadoranovareforma.com.br/ads.txt` depois que o DNS do domínio estiver apontando para o GitHub Pages.
6. Somente após essas etapas, inserir o código oficial de anúncios automáticos fornecido pela conta e atualizar/testar a política de segurança de conteúdo quando houver uso do servidor Node.js.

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
- A versão registra a identificação da base fiscal carregada ao salvar, mas não arquiva nem reaplica regras antigas. Ao restaurar, a calculadora usa as regras disponíveis no momento; o resultado pode mudar ou ficar indisponível. Reconsulte o CNPJ para atualizar o cadastro. O histórico do código e das regras publicadas fica no GitHub.
- `tax-rules.json` é a base pública de regras por venda. No momento, `calculationEnabled` está desligado e a lista está vazia; a interface e o backend não estimam tributos por venda. A trava também impede a aprovação administrativa dessas regras. Não são usadas taxas genéricas como substituto.
- O módulo independente `das-mei-2026.js` estima somente os valores mensais básicos de MEI geral de 2026, com as incidências de ICMS e ISS informadas pelo usuário. Não verifica enquadramento nem classificação, não inclui MEI caminhoneiro, benefícios, remissão, afastamento, pagamentos anteriores, multas ou juros e não calcula valor devido. A memória identifica competência, versão e [fonte da Receita Federal](https://www8.receita.fazenda.gov.br/SimplesNacional/Noticias/NoticiaCompleta.aspx?id=c3b2044c-ff97-432a-b33c-ecf2a3df6dc3); consulte o PGMEI para verificar e gerar a guia. O valor mensal não é distribuído automaticamente por venda.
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
