# Integração RTC: laboratório local

**Situação:** módulo experimental de homologação, sem integração ao site público e sem autorização para uso em produção. O formulário cobre um item do regime regular, sem Imposto Seletivo ou grupos especiais. Não há hospedagem externa nem homologação contábil; os exemplos testados não habilitam automaticamente todas as classificações.

## Arquitetura e versões

GitHub Pages (site estático) → borda HTTPS (`public-edge.js`) → gateway local (`gateway.js`) → motor oficial em rede privada → SQLite somente leitura. A borda e a infraestrutura externa **não foram implantadas ou homologadas**. O gateway escuta apenas `127.0.0.1`, encaminha para portas locais fixas, não persiste operações e não executa Java no Pages. Sua rota interna do Simples existe para regressão anterior, mas a borda HTTPS só admite a rota do regime regular.

| Componente | Referência testada | Dependências |
|---|---|---|
| [Regime regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular) | commit `0d4b073da96db8d015e50736d1552bbc7623224e`, aplicação 1.7.3 | Java 25, Maven Wrapper, Spring Boot, SQLite, Flyway |
| [Simples Nacional](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional) | commit `a926d5a76095ac0295a6612a9a54db7ffead2396`, aplicação 1.0.2 | Java 25, Maven Wrapper, Spring Boot, SQLite, Flyway do regime regular |
| Gateway e borda experimental | Node.js 18 ou superior | módulos nativos do Node; OpenSSL necessário para os testes TLS |

A base gerada com essas migrações informou `V0074`. As versões e as tabelas mudam: reproduzir os testes antes de atualizar os commits ou os dados, e guardar as versões retornadas em cada cálculo.

## Preparação reproduzível em Linux/macOS

Instale Git e JDK 25; `java -version` deve identificar essa versão. Os wrappers baixam Maven e dependências pela internet. Em uma **nova pasta de trabalho vazia**, fora do repositório do site:

```sh
git clone https://github.com/ReceitaFederal/calculadora-rtc-regime-regular.git regular
git clone https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional.git simples
git -C regular checkout --detach 0d4b073da96db8d015e50736d1552bbc7623224e
git -C simples checkout --detach a926d5a76095ac0295a6612a9a54db7ffead2396
cp -R regular/flyway simples/flyway
```

O último comando pressupõe que `simples/flyway` ainda não exista; não sobrescreva uma instalação existente. Em cada projeto, gere o banco e execute a suíte oficial **antes** da integração:

```sh
cd regular
mkdir -p calculadora/db
./mvnw flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf --batch-mode --errors
./mvnw clean test jacoco:report
cd ../simples
mkdir -p calculadora/db
./mvnw flyway:migrate -Dflyway.configFiles=./flyway/flyway-pro.conf --batch-mode --errors
./mvnw clean test jacoco:report
```

O banco `calculadora/db/calculadora-pro.db` é aberto em modo somente leitura no perfil `offline`; não o adicione ao Git nem o exponha publicamente. Veja os READMEs oficiais para requisitos e instruções Windows.

Em terminais separados, dentro da raiz de cada projeto, inicie os motores limitados à máquina local:

```sh
# regular
./mvnw spring-boot:run -Dspring-boot.run.profiles=offline -Dspring-boot.run.arguments="--server.address=127.0.0.1 --server.port=18080 --management.server.address=127.0.0.1 --management.server.port=19101"
```

```sh
# simples
./mvnw spring-boot:run -Dspring-boot.run.profiles=offline -Dspring-boot.run.arguments="--server.address=127.0.0.1 --server.port=18082 --management.server.address=127.0.0.1 --management.server.port=19103"
```

Confirme `http://127.0.0.1:18080/api/api-docs` e `http://127.0.0.1:18082/api/api-docs`. Na raiz deste projeto:

```sh
npm test
npm run test:rtc-official
RTC_REGULAR_PORT=18080 RTC_SIMPLES_PORT=18082 node rtc-integration/gateway.js
```

`test:rtc-official` exige essas duas portas e as versões fixadas acima. Com os três processos ativos, acesse **somente localmente** `http://127.0.0.1:4188/homologacao`. A raiz `/` serve a calculadora de margem; a tela experimental é separada e não está vinculada ao site público. Não use dados reais no laboratório. Interrompa os três processos ao terminar. Os exemplos de teste são sintéticos e não são recomendações de classificação fiscal.

### Borda HTTPS experimental

Para ensaio isolado, após iniciar gateway e motor, forneça certificado e chave obtidos fora do repositório, e uma origem HTTPS exata de homologação sob seu controle:

```sh
RTC_MODE=staging \
RTC_ALLOWED_ORIGIN=https://homologacao.example.com \
RTC_TLS_KEY=/caminho/privado/chave.pem \
RTC_TLS_CERT=/caminho/privado/certificado.pem \
RTC_GATEWAY_PORT=4188 \
node rtc-integration/public-edge.js
```

O exemplo não cria domínios ou certificados. A borda escuta `127.0.0.1:8443` por padrão; não exponha o gateway, o motor, a porta de métricas ou o banco. Para a tela hospedada em uma origem HTTPS de homologação, `rtc-api-origin` em `homologacao.html` deve conter a origem HTTPS exata da borda, sem caminho; o valor vazio usa a mesma origem e serve ao laboratório local. Ajustes de DNS, certificado confiável, CSP e infraestrutura dependem do provedor. `RTC_MODE=production` exige exatamente a origem `https://calculadoranovareforma.com.br`; staging rejeita essa origem. Configurar modo de produção **não autoriza a publicação**.

A borda limita a API à rota regular e a um item com campos permitidos, rejeita dados extras e conteúdo não JSON, permite CORS apenas à origem configurada e limita requisições POST por endereço de conexão (30/minuto por processo), tamanho e concorrência. Não confia em `X-Forwarded-For`, não registra corpos ou cabeçalhos e não mantém credenciais em código. A chave TLS deve ser guardada com permissões restritas e provisionada separadamente por ambiente. A borda pode ser configurada para escutar outro endereço com `RTC_LISTEN_HOST`; isso não substitui firewall, controle de tráfego da plataforma, isolamento nem revisão independente.

O corpo aceito pela borda é `{ "operacao": <objeto no contrato oficial>, "premissas": { "destinoLocalTributario": true, "semISOuGruposEspeciais": true } }`. As duas confirmações devem ser fornecidas explicitamente; a borda não verifica sua veracidade. O gateway interno recebe somente `operacao`. O formulário gera o invólucro quando uma origem HTTPS externa está configurada e envia o contrato direto no laboratório local.

**Limitações importantes:** o limite é local a cada processo, perde contagem ao reiniciar e, atrás de proxy, pode enxergar apenas o endereço do proxy; não é proteção distribuída contra abuso. CORS não autentica clientes. Preflights não são limitados pela borda. A política de logs e os endpoints do motor e da plataforma ainda devem ser auditados. A configuração de rede, a proteção contra acesso direto, a renovação TLS, os cabeçalhos reais e a resiliência sob carga ainda não foram verificados.

## Contrato local e interpretação

`POST /api/rtc/regime-regular` e `POST /api/rtc/simples-nacional` recebem um objeto JSON no contrato oficial correspondente. O gateway retorna o mesmo status HTTP e `{ versaoAplicacao, versaoBase, avisoDadosSimulados, resultado }`; `resultado` preserva o objeto do motor, inclusive erros. A ausência de cabeçalho resulta em `null`. Não são inseridas alíquotas, classificações nem resultados. O contrato do motor está no OpenAPI de cada aplicação; o endpoint não assistido é usado no Simples.

HTTP 200 não garante que todos os itens foram calculados: preservar individualmente `CALCULADO`, `CALCULO_SIMULADO`, `INCONSISTENCIA_ENTRADA`, `NAO_IMPLEMENTADO`, `FALHA_TECNICA` e, no Simples, `NAO_CALCULADO`. Os totais podem conter apenas itens calculados. Faltas ou falhas devem ser exibidas ao usuário, não convertidas em zero ou sucesso. O resultado deve ser apresentado por tributo, com competência, versões, premissas, memória e fundamentos retornados, sem afirmá-lo como valor definitivamente devido. A mensagem obrigatória é: “Os resultados apresentados são estimativas orientativas e não substituem a apuração fiscal realizada por profissional habilitado.”

O usuário informa separadamente valor, base e destino, confirmando que o destino corresponde à localidade tributária aplicável. Se não corresponder, o cenário é bloqueado: o contrato regular recebe uma única localidade e não permite inferir essa equivalência. A base e a elegibilidade não são apuradas ou verificadas pelo formulário. Em 2026 o motor utiliza sua base de alíquotas; em 2027 exige alíquotas informadas e identifica o resultado como simulado, sem atestar que sejam oficiais. A aplicação valida o formato dos códigos e a compatibilidade do prefixo IBGE com a UF; o motor verifica a existência e os vínculos fiscais. Grupos de resposta não suportados, ausência de memória, divergência na base ou componentes incompletos impedem a apresentação do total. A soma usa centavos inteiros e cobre **somente CBS e IBS estadual e municipal**, não todos os tributos da operação.

No ensaio local anterior, as suítes oficiais passaram com Java 25: regular 1.314 testes, 10 ignorados; Simples 376 testes. `official-integration.test.js` testa o motor regular e mantém a regressão anterior do Simples, sem habilitá-lo. Os exemplos sintéticos incluem produto de 2026 com `Art. 125`, serviço de 2027 com `Art. 129`, classificação inconsistente e estado `NAO_CALCULADO` do Simples. As alíquotas do exemplo de 2027 são valores fictícios explicitamente informados. Isso não valida a legislação integral nem substitui testes para cada cenário e estado antes da publicação.

### Relatório desta etapa

**Atualização de 28/12/2026:** o laboratório foi reconciliado em uma branch isolada com a versão atual do portal, incluindo seus arquivos de consentimento, privacidade e publicidade. A referência oficial do regime regular continuava no commit `0d4b073da96db8d015e50736d1552bbc7623224e`. Na branch integrada, `npm test` passou com 56 testes e `npm run test:rtc-official` passou com os motores locais e as bases anteriormente preparadas. Em navegador com 320 px, um serviço sintético de 2027 apresentou estado simulado e memória; uma NBS inexistente retornou entrada inconsistente sem total; com o motor desligado, houve aviso de indisponibilidade sem resultado anterior. As alíquotas do exemplo são fictícias, apenas para teste.

- A integração HTTPS usou certificado efêmero autossinado, não uma implantação externa. O gateway interno do Simples foi usado apenas pelo teste de regressão existente, sem habilitar o regime na interface ou na borda pública.
- A homologação externa, a revisão fiscal, os testes de carga e segurança independentes, o CodeQL e a varredura de segredos permanecem pendentes. Não integrar esta branch à `main` nem publicar o laboratório antes da autorização e das validações necessárias; o GitHub Pages expõe arquivos estáticos da branch publicada.

**Pré-avaliação de memória para hospedagem gratuita:** em 28/12/2026, o motor regular local foi iniciado com `-Xmx192m -XX:MaxMetaspaceSize=160m`, sem alterar seu código. Um cálculo sintético de 2027 passou pelo gateway, retornando `CALCULO_SIMULADO` e CBS de R$ 42,24 com alíquotas fictícias. Após a consulta, o RSS observado foi de aproximadamente 401,5 MiB para a JVM e 77,3 MiB para o gateway Node, medidos separadamente por `ps`. Não foram incluídos borda HTTPS, cache, outros processos ou carga concorrente, e não houve limite real de 512 MiB no teste; somar RSS não mede precisamente a memória de um contêiner. Esses números não comprovam que a aplicação completa caiba no Render gratuito nem que seja segura ou estável para uso externo.

**Ensaio adicional com limite real:** ainda em 28/12/2026, um contêiner local sem rede externa foi limitado a 512 MiB de memória, sem swap, e 0,1 CPU. O motor oficial 1.7.3, com os mesmos limites de JVM, foi executado junto a um único processo Node que hospedou o gateway e a borda HTTPS de teste. Uma requisição sintética atravessou os três componentes e retornou `CALCULO_SIMULADO` com aplicação 1.7.3 e base V0074; o maior valor de memória registrado pelo cgroup foi 437.719.040 bytes. O certificado era autossinado e sua verificação foi desativada apenas no cliente de teste. Uma primeira espera de 50 segundos não bastou para a inicialização com 0,1 CPU; o teste seguinte, com espera maior, passou.

Esse ensaio não reproduz o build ou o ambiente do Render: usou arquivos locais montados em modo somente leitura e um único processo Node, sem visitantes concorrentes nem testes prolongados. Não demonstra estabilidade, disponibilidade, proteção contra abuso ou adequação para produção. A infraestrutura de homologação ainda precisa ser preparada e validada, incluindo o término de TLS no provedor, tratamento seguro do proxy e limites de recursos.

- `npm test`: 53 testes passaram, incluindo dados inválidos, centavos, indisponibilidade, CORS, limite de requisições, redirecionamentos e remoção de detalhes de falha técnica. `npm run test:rtc-official` passou com os motores locais, incluindo borda HTTPS → gateway → motor regular.
- Os testes HTTPS usaram certificado efêmero autossinado e desativaram a verificação de confiança **somente no cliente de teste**. Não comprovam certificado público, cadeia de confiança nem implantação segura.
- Navegador em 375 × 812: serviço de 2027 retornou CBS R$ 42,24, IBS estadual R$ 0,24 e municipal R$ 0,24, com estado simulado e memória `Art. 129`; NCM incompatível retornou `INCONSISTENCIA_ENTRADA` sem total. Em 1280 × 900, produto de 2026 retornou componentes de R$ 0,00 e memória `Art. 125`. Com o motor interrompido, a tela informou indisponibilidade sem exibir resultados anteriores. Não houve rolagem horizontal nas duas larguras. Não cobre todos os dispositivos ou navegadores.
- Não houve pentest, teste de carga ou revisão independente. As ferramentas específicas de revisão de código, CodeQL e varredura de segredos não estavam disponíveis; a busca limitada por padrões evidentes não equivale a uma varredura. Não há aprovação de segurança.

## Checklist para disponibilização

- [ ] Ampliar e validar cobertura de classificações, exceções e estados do regime regular; integrar consulta oficial de NCM/NBS, CST e cClassTrib. Os códigos e o enquadramento do usuário ainda precisam de verificação.
- [ ] Definir política para localização tributária quando não coincide com o destino, e validar juridicamente premissas e bases suportadas. Cenários especiais e Imposto Seletivo continuam bloqueados; o Simples não está habilitado.
- [ ] Provisionar hospedagem de homologação isolada, certificado confiável, domínio e secrets; verificar HTTPS, CORS, CSP, portas, renovação de certificado, logs, rate limiting distribuído e proteção contra abuso na infraestrutura real.
- [ ] Executar CodeQL, varredura de segredos, revisão independente e testes de carga e segurança; testar mais dispositivos e navegadores.
- [ ] Automatizar atualização versionada das bases, suítes oficiais e testes de integração; medir CPU, memória, latência e custos. A interface recusa versões diferentes de aplicação `1.7.3` e base `V0074` até revalidação.
- [ ] Após homologação técnica, preparar implantação controlada e reversão, sem alterar o site público até autorização. Não declarar homologação contábil inexistente.

**Custos:** o [Render](https://render.com/pricing) anuncia instâncias de 512 MB a partir de US$ 7/mês. Três instâncias desse preço seriam US$ 21/mês de computação como exemplo, não uma oferta dimensionada: não foi verificado se 512 MB atende a cada motor, nem foram incluídos armazenamento, tráfego, impostos, disponibilidade ou outros serviços. O Pages continua estático; hospedagem gratuita para esta arquitetura e custo final ainda não foram comprovados.
