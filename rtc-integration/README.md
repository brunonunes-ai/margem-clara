# Integração RTC: laboratório local

**Situação:** protótipo local de homologação, sem integração ao site público e sem autorização para uso em produção. Na branch de desenvolvimento, o nome de exibição foi atualizado e a calculadora de margem preservada. O formulário experimental cobre somente um item de regime regular, sem Imposto Seletivo ou grupos especiais, e não há consulta de classificações, hospedagem pública nem homologação. Os exemplos testados não habilitam cenários tributários para usuários.

## Arquitetura e versões

GitHub Pages (site estático) → **futura API pública segura** → motores oficiais em rede privada → bancos SQLite somente leitura. O arquivo `gateway.js` implementa apenas uma ponte de laboratório: aceita requisições em `127.0.0.1`, encaminha para duas portas locais fixas e não permite acesso do site público. Não executa Java no Pages, não persiste operações e não possui endpoints de administração. Não é a API pública segura.

| Componente | Referência testada | Dependências |
|---|---|---|
| [Regime regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular) | commit `0d4b073da96db8d015e50736d1552bbc7623224e`, aplicação 1.7.3 | Java 25, Maven Wrapper, Spring Boot, SQLite, Flyway |
| [Simples Nacional](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional) | commit `a926d5a76095ac0295a6612a9a54db7ffead2396`, aplicação 1.0.2 | Java 25, Maven Wrapper, Spring Boot, SQLite, Flyway do regime regular |
| Gateway de laboratório | Node.js 18 ou superior | módulos nativos do Node; sem dependências adicionais |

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

## Contrato local e interpretação

`POST /api/rtc/regime-regular` e `POST /api/rtc/simples-nacional` recebem um objeto JSON no contrato oficial correspondente. O gateway retorna o mesmo status HTTP e `{ versaoAplicacao, versaoBase, avisoDadosSimulados, resultado }`; `resultado` preserva o objeto do motor, inclusive erros. A ausência de cabeçalho resulta em `null`. Não são inseridas alíquotas, classificações nem resultados. O contrato do motor está no OpenAPI de cada aplicação; o endpoint não assistido é usado no Simples.

HTTP 200 não garante que todos os itens foram calculados: preservar individualmente `CALCULADO`, `CALCULO_SIMULADO`, `INCONSISTENCIA_ENTRADA`, `NAO_IMPLEMENTADO`, `FALHA_TECNICA` e, no Simples, `NAO_CALCULADO`. Os totais podem conter apenas itens calculados. Faltas ou falhas devem ser exibidas ao usuário, não convertidas em zero ou sucesso. O resultado deve ser apresentado por tributo, com competência, versões, premissas, memória e fundamentos retornados, sem afirmá-lo como valor definitivamente devido. A mensagem obrigatória é: “Os resultados apresentados são estimativas orientativas e não substituem a apuração fiscal realizada por profissional habilitado.”

No ensaio local, as suítes oficiais passaram com Java 25: regular 1.314 testes, 10 ignorados; Simples 376 testes. O teste `official-integration.test.js` cobre exemplos oficiais: operação regular de 2026 com memória de cálculo `Art. 125`, operação de 2027 com serviço simulado e item inconsistente, e operação Simples de 2027 com estado `NAO_CALCULADO`/`REGIME_SOMENTE_RECEITA`. Também exercita a entrada e saída do formulário com os exemplos de produto e serviço. As alíquotas do exemplo de 2027 são dados fictícios explicitamente informados no teste, não valores presumidos pela aplicação. Isso não valida a legislação integral nem substitui testes para cada cenário e estado antes da publicação.

### Relatório desta etapa

- `npm test`: 50 testes passaram; inclui validação de entrada, estados incompletos, arredondamento da soma em centavos e verificações de isolamento do gateway. `npm run test:rtc-official`: passou com os dois serviços locais e as versões acima.
- Navegador em 375 × 812: formulário de serviço de 2027 consultou o motor, exibiu o estado simulado e os componentes esperados; alteração de campo invalidou o resultado. A calculadora de margem foi exibida sem rolagem horizontal nessa largura. Isso não cobre todos os navegadores ou dispositivos.
- O gateway rejeita origens estranhas e rotas não previstas, limita tamanhos e chamadas simultâneas e usa apenas endereços locais fixos. Não aceita o domínio público, não possui rate limiting por cliente, TLS, proteção de produção nem validação completa dos contratos. Não foi realizado pentest ou teste de carga.
- As ferramentas automatizadas específicas de revisão de código, CodeQL e varredura de segredos não estavam disponíveis nesta sessão. Não há aprovação de segurança. A verificação de HTTPS público, CORS de produção e isolamento da hospedagem depende de infraestrutura ainda não criada.

## Checklist para disponibilização

- [ ] Completar formulários de produtos e serviços para ambos os motores, origem, destino e natureza da operação; determinar explicitamente a localidade usada pelo motor conforme cada cenário, sem inferi-la. Integrar consultas oficiais de NCM/NBS, CST, cClassTrib e atividades do Simples, e testes para cada cenário disponibilizado. A tela atual exige confirmação da base e do enquadramento, mas não os verifica.
- [ ] Expandir a apresentação por tributo e “Entenda seu cálculo” para todas as estruturas oficiais, incluindo Imposto Seletivo, memória e fundamentos quando presentes; distinguir estados simulados, parciais e falhas. Não calcular IRPJ/CSLL do Lucro Real por venda sem dados suficientes.
- [ ] Projetar e testar API pública com HTTPS, CORS restrito ao domínio autorizado, controle de tráfego, limites, tratamento de dados e segredos, observabilidade sem dados sensíveis e proteção contra abuso. Manter motores, SQLite, métricas e endpoints administrativos em rede privada. Não expor diretamente este gateway ou os serviços Java.
- [ ] Fixar imagens e dependências, automatizar geração e atualização versionada dos bancos, testes oficiais e testes de integração; medir CPU, memória, latência e custos.
- [ ] Executar verificações de segurança independentes, testes completos de dispositivos e navegadores e homologação técnica. Fazer implantação progressiva com reversão, verificando o site existente e mantendo módulos não testados desligados.

**Custos:** o [Render](https://render.com/pricing) anuncia instâncias de 512 MB a partir de US$ 7/mês. Três instâncias desse preço seriam US$ 21/mês de computação como exemplo, não uma oferta dimensionada: não foi verificado se 512 MB atende a cada motor, nem foram incluídos armazenamento, tráfego, impostos, disponibilidade ou outros serviços. O Pages continua estático; hospedagem gratuita para esta arquitetura e custo final ainda não foram comprovados.
