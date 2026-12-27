# MD-004 — Crosswalk dos helpers V5 compartilhados (2026-12-01)

## Estado e escopo

Auditoria parcial do MD-004, focada nos dois helpers V5 que se repetem em gates de publicação e autorização. Não substitui o baseline ARC-15 de “21 comandos e 21 workflows”: ainda não localizei a lista autoritativa daqueles itens. O inventário corrente não será tratado como substituto do baseline histórico.

Nenhum workflow, comando, trigger ou gate foi alterado. Repetição textual de comandos, isoladamente, não demonstra redundância.

## Pins e evidência do inventário

- Produto `main`: `7ed8afca55270793ba2e1efc1e29226c86624706`, árvore `7049a004ec119c089741e5aae05685009ff49738`.
- Produto `development`: `6da20dd58827148b2cbbb794386e38328e97f67c`, árvore `8b4812ec43a032b180816d31406c4930c7b25b6d`.
- Candidato da PR #757: `5cd11405f3c4441945ca3d74898f81c9003e6947`; o inventário marcou zero alterações de workflow nesse candidato.
- TST-001 Actions run #757: `46578735534`; artefato `15453164374`, digest `sha256:b385e95f6ab8caed22e1793061a9cd54a863152c970ab063bfa13311686e1e56`.
- Snapshot exato: 29 paths de workflow em main, 66 em development, 27 compartilhados, 68 no conjunto; 88 definições de branch e 88 definições únicas; 401 invocações declaradas, 267 textos de comando únicos e 134 repetições textuais. Em development: 33 triggers PR, 60 push, 52 dispatch manual, um pull_request_target e um schedule; três workflows só com dispatch. Parser: zero avisos.
- Esses números descrevem YAML e comandos declarados, não a contagem de testes redundantes. O leitor YAML não é validador geral; hashes/texto de comando não provam que todas as assertions sejam alcançáveis; sinais de escrita não provam segurança.

## Crosswalk: helper, fixture, assertions e contrato

| Helper / fixture | Contrato protegido | Assertions relevantes e limite |
| --- | --- | --- |
| `app/tools/test-v5-normal-save.js` — store mockado e injetado | Salvamento normal da publicação V5, concorrência e integridade do readback | CAS/ETag, readback e digest exatos, corrida de edição, conflito de revisão, downgrade/payload inválido e não gravação. Não valida Netlify ao vivo. Blob em main/development: `1e0377916e9d38b441c609bd3a55e28beb824bbe`. |
| `app/tools/test-v5-endpoint-safety.js` — endpoint simulado com stores e Identity injetados | Limite de autorização/admin do endpoint e isolamento de publicação | Identidade/admin antes de gravar, payload inválido/grande, ausência de leitura/escrita nos caminhos recusados e separação dos stores. O teste declara não usar SDK Netlify ao vivo, credenciais, URL de produção ou rede. Blob main: `fe16a7d94c254f1f8b7d860ef897816d6a04e399`; development: `1634ef10b00f45ba56dc4807c2f00d4607af7ee1`. |

## Consumidores observados

| Workflow / blob | Trigger e chamada | Garantia e interpretação |
| --- | --- | --- |
| `.github/workflows/buyer-configuration-boundary.yml` — main `c209320c`, development `ed4917c6` | PR/push em main e development; invoca ambos os helpers dentro de um bundle maior de configuração, Buyer e autorização. | Compartilha setup, mas inclui garantias próprias. O inventário registra paths divergentes entre as versões (9 vs. 20); cobertura de trigger não é simétrica. |
| `.github/workflows/development-access-dto-boundary.yml` — main `ef1d190d`, development `cff0671b` | A definição de development adiciona PR/push em main e development e dispatch manual; chama endpoint-safety junto de política/DTO e inclui browser loopback. | Política e sessão temporária local; não é login hospedado nem prova de Identity real. Não chama normal-save. |
| `.github/workflows/viewer-base-price-contract-gate.yml` — main `8d24d325`, development `ff6c34be` | PR/push em main; development também considera PR/push em development; dispatch manual em ambas. Chama ambos os helpers com projeção, contrato de preço e browser cross-engine local. | Contratos de preço/renderização do Viewer além dos contratos administrativos reutilizados. Avaliar divergências de trigger/path como cobertura, sem forçar simetria. |
| `.github/workflows/development-cp-public-dto-parity.yml` — development `9ccea289` | Push em development e dispatch; chama endpoint-safety com testes DTO públicos e browser local. | Diferencial DTO histórico/atual e projeção pública, sem Netlify ao vivo. |
| `.github/workflows/development-cpux-main-v5.yml` — development `ed418bdd` | Push em development e dispatch; chama endpoint-safety num bundle de contratos V5, hierarquia e flow. | Compatibilidade offline com a autoridade main, não validação hospedada. |
| `.github/workflows/development-flow-v5-fixture.yml` — development `50852f2c` | Push em development e dispatch; chama endpoint-safety com paridade histórica de flow/V5 e browser local. | Fixture local mais ampla; sem Deploy Preview ou produção. |

## Diagnóstico da sobreposição

- `test-v5-normal-save.js` aparece em Buyer boundary e Viewer price. CAS/readback são garantias comuns e úteis nos dois contextos; a chamada repetida pode acrescentar custo, mas não há prova de que uma delas seja redundante.
- `test-v5-endpoint-safety.js` é reutilizado como fronteira administrativa em publicação, DTO, preço e compatibilidade. Os bundles adjacentes afirmam contratos distintos.
- Os triggers e paths diferem. Uma consolidação exigiria mostrar quais eventos deixariam de executar cada garantia, além de comparar fixtures/setup, duração, falhas e estabilidade.
- Esta revisão não mapeia todo o inventário workflow→comando→fixture→assertion→contrato, não verifica a reachability interna de todas as assertions, não conta redundância semântica e não compara duração/intermitência.
- O run de inventário valida a geração e a captura de refs; não executa os dois helpers V5. O conteúdo deles foi lido, sem alegar execução neste SHA.

## Decisão e próximos passos

1. Preservar workflows e gates atuais.
2. Localizar a fonte autoritativa da lista ARC-15 de 21 comandos e 21 workflows; não inferir a lista nem o histórico a partir do inventário atual.
3. Completar o crosswalk para os workflows restantes, inclusive testes sem workflow consumidor e divergências de trigger/path.
4. Antes de propor bundles, medir setup repetido, duração, instabilidade e efeitos sobre cobertura; preservar resultados visíveis de cada gate obrigatório.
5. Manter MD-004 parcial até cada workflow ter propósito, trigger e garantia explícitos e as comparações de execução pedidas pelo plano estarem documentadas.

## Referências

- [PR #757](https://github.com/EAKerber/MobiliPresenter2D/pull/757).
- [Actions run #757 — inventário exato TST-001](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46578735534).
- [Artefato #15453164374](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46578735534/artifacts/15453164374).
- [Development no SHA do inventário](https://github.com/EAKerber/MobiliPresenter2D/commit/6da20dd58827148b2cbbb794386e38328e97f67c).

## Releitura de refs e helpers — 2026-12-02

A captura de 01/12 acima é histórica. Esta atualização reconcilia o recorte dos dois helpers com o estado atual, sem alegar que o baseline ARC-15 de 21 comandos e 21 workflows foi localizado.

### Refs e inventário corrente

- Product main: 7ed8afca55270793ba2e1efc1e29226c86624706, árvore 7049a004ec119c089741e5aae05685009ff49738.
- Product development: f9a535c125f882717d6b173e71eead85fc0a93aa, árvore c2f5c4015cd275136c666d9f8ea6f55ee0a64caf.
- PR #789 foi integrada em development por squash; seu head 586d812b8b8d361f2c428a990e2698e3f08ee497 tem a mesma árvore c2f5c401... da integração.
- TST-001 run #46826211994 / artifact #15577542380 (SHA-256 0b289a62ebe84f6111994f7f57450137bfb79d1e1fd011cb044c9d00b4cb2cce) capturou a base development@4ee626b5 e a camada candidata #789. A camada candidata alterou somente a definição já existente .github/workflows/development-css00-readback.yml; não adicionou uma workflow. Como sua árvore virou a árvore atual de development, o inventário corrente continua com 29 definições em main, 66 em development e 27 compartilhadas (68 únicas), sem tratar esses números como baseline histórico ARC-15.
- O snapshot operacional pós-merge run #46826469925 verificou refs estáveis em development@f9a535c1 e passou a captura/readback; artifact #15577567518, SHA-256 3d73547fea17773eca5d41ba86a3ecdf54f68bc6e29b587a03bf57ee63942a63.

### Mudança relevante no helper e consumidores

| Fonte | main | development atual | Leitura |
| --- | --- | --- | --- |
| app/tools/test-v5-normal-save.js | 1e0377916e9d38b441c609bd3a55e28beb824bbe | 1e0377916e9d38b441c609bd3a55e28beb824bbe | Igual entre os destinos. |
| app/tools/test-v5-endpoint-safety.js | fe16a7d94c254f1f8b7d860ef897816d6a04e399 | 41200f67b2eac1df2b63e8ccbce9cf658e7917f1 | Mudou em #779 para passar a cena aos defaults de V3 e afirmar que os assets preservados do Admin correspondem à projeção V3. |

Os seis consumidores da tabela original mantêm os mesmos blobs de workflow que a captura anterior: Buyer boundary main c209320c7c686f75d86f8dba5de4b6300fd3ffdb / development ed4917c6054c97ac705899f4ef5b503b698d73e7; Access DTO main ef1d190d59fee3ba9aebbeb7678ae9f7ea8d12e1 / development cff0671b7b50083ecd9be8d24c763dc8ede83d59; Viewer price main 8d24d325900ce8bd3c0677c9909d5e9762821bda / development ff6c34bea5777f4f2946da287d3380ef9f591124; DTO público development 9ccea2891007ffbc3be5653a79e31d3b1cc958f9; CP-UX main V5 development ed418bdd921f4371da0735bf63a426114429ecf1; Flow V5 fixture development 50852f2c90a35a974bd15aeeb0c64cbbc870e938. Os três últimos não existem em main.

A PR #779 também adicionou scene ao caminho do helper para hidratar defaults V3 parciais e atualizar os testes de leitura, gravação legada e migração. A validação registrada na PR passou em test-core, test-published-configuration e test-v5-endpoint-safety; isso continua sendo teste local com stores/Identity injetados, não prova Netlify hospedado.

### Decisão

O helper endpoint-safety continua exercitando autorização e isolamento de stores; sua mudança de asset fallback é uma extensão explícita e testada, não motivo suficiente para remover ou fundir um dos seis consumidores. Nenhuma workflow, trigger ou gate foi alterado. MD-004 permanece parcial: a fonte autoritativa do conjunto ARC-15 de 21+21 não foi localizada, e ainda faltam os workflows restantes, reachability de assertions e medições comparativas para qualquer proposta de consolidação.


## Reconciliação da baseline ARC-15 com development atual — 2026-12-02

A fonte autoritativa foi localizada em `EAKerber/MobiliPresenter2D_DesignSystem` `main`: [ARC15_VERIFICATION_INVENTORY_2026-11-15.md](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/ARC15_VERIFICATION_INVENTORY_2026-11-15.md), blob `072dc17fd182c16d128b616fa2b1ac7f2ba96609`. Ela define os 21 workflows e 21 comandos como baseline histórica e os fixa no Product `main@46a52e76a0eeae4bed4b567b12da5311ed90b475`; a própria fonte diz que a lista não é o inventário atual nem required checks. Seu crosswalk de assertions para rota/estado ainda não estava fechado.

### Leitura da árvore atual

- Product `main@7ed8afca55270793ba2e1efc1e29226c86624706`; `development@cdf2da7a7aa96b9247b63e7385254edc71cc7f63`.
- A árvore recursiva exata de development retornou 1.701 itens sem truncamento e 67 arquivos YAML em `.github/workflows/`. Os 21 nomes da baseline ARC-15 continuam presentes, mas sua associação histórica não prova os triggers nem os resultados atuais.
- `app/package.json` blob `0bf6f1621052156d69221f4a0f991941b473fb6c` encadeia 22 comandos em `npm test`. Vinte e um coincidem com as linhas de comando históricas; `node ../tests/ui-theme-contract.cjs` é o 22º, acrescentado depois da baseline. **Correção:** a contagem anterior de quatro consumidores estava errada. Na árvore auditada, somente `app-build-purity.yml` e `module02-fidelity.yml` invocam literalmente `npm test`; `candidate-assets.yml` e `variant-fidelity.yml` executam verificações próprias, sem chamar esse script.
- O crosswalk parcial dos helpers V5 cobre seis consumidores; um coincide com a baseline histórica. Portanto, essas duas fontes dão algum registro para 26 dos 67 workflows; isso não é um crosswalk atual completo, nem prova que os 41 restantes não tenham mapeamento em outras fontes.
- Não foram alterados nem executados workflows, comandos ou testes. Nenhuma sobreposição textual foi classificada como redundância.

### Próximo recorte

Atualizar a matriz de linha a linha contra os 67 nomes e a cadeia atual `workflow → trigger → comando → fixture → assertion → contrato/risco`, começando pelo comando 22 e por workflows sem consumidor demonstrado. Medir duração, falhas, estabilidade e cobertura antes de propor qualquer bundle. MD-004 permanece parcial e os gates atuais ficam intactos.


## TST-001 e revisão de sobreposição — 2026-12-02

### Inventário de workflows no estado corrente

- Product `main@7ed8afca55270793ba2e1efc1e29226c86624706`; `development@48f0bfe35359e26842ddb4443a0b58f0d96de2d2`.
- TST-001 run [#46953413444](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46953413444), artefato [#15645831769](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46953413444/artifacts/15645831769), SHA-256 `bd1871ba9e46f99f5833c3c13537a81d6e3f0c37059f1db970a2bd0f6f1244c9`, capturou `development@cdf2da7`. A mesma captura foi reproduzida no run da PR #815 [#46953551295](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46953551295), artefato [#15645552307](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46953551295/artifacts/15645552307), digest `6360d74e22842b6b1f077d5ebd0b57a5904ca140d1c02013904f31fb02f8b7bd`. A PR #815 alterou apenas documentação e register. Comparação exata de blobs confirma zero drift nos 67 arquivos YAML de workflow entre esse artefato e development@48f0bfe.
- Inventário: 29 arquivos de workflow em main, 67 em development, 27 compartilhados, 2 exclusivos de main, 40 exclusivos de development, 69 paths na união, 89 definições e zero avisos de parsing. Em development, os eventos declarados são PR 34, push 60, workflow_dispatch 53, pull_request_target 1 e schedule 1; três workflows têm somente dispatch. Esses totais descrevem YAML, não os checks requeridos nem redundância.
- O artefato registra 289 invocações de passos `run` em development e 250 hashes de comandos distintos; 14 hashes repetem-se entre workflows. A contagem de `npm test` foi corrigida acima: somente dois workflows a invocam literalmente. Nenhuma remoção de gate decorre desses dados.

### Julgamento semântico dos comandos repetidos

| Grupo repetido | Julgamento desta revisão |
| --- | --- |
| `public-image-fallback-browser.mjs` — semantic fallback e VIS-002C | Mesmo arquivo e assertions centrais; os conjuntos de rotas/temas/browser, pinagem e contratos adjacentes diferem. Complementares; não há base para remover um gate. |
| `how-accordion-grid-browser-gate.mjs` — reconciliação de accordion e gate histórico de integração | Mesmo teste; o atual valida proveniência/histórico e snapshots antes/depois, o histórico tem outro trigger e bundle. Sobreposição de teste, propósito operacional distinto. |
| `nav-flow-responsive-crossbrowser.cjs` — dois gates de navegação em development e flow-layout em main | Mesmo arquivo (32 cenários), com triggers e contratos adjacentes diferentes; um prepara fixture V5, outro cobre modelo/layout/página. A revisão da fonte encontrou essas diferenças; não recomenda remoção. |
| `public-navigation-semantic-browser.mjs` — semântica NAV-005 e header público | Mesmo teste declarado (124 cenários); ambos validam rotas/temas/viewport. Um inclui Viewer secondary-header e o outro contratos de fonte/página/tema. Há sobreposição real do mesmo comando, mas os objetivos e bundles diferem; equivalência de assertions não foi provada em nível de caso, portanto redundância permanece UNKNOWN. |
| `viewer-secondary-header-browser-gate.mjs` — viewer header, menu público e UX auth/viewer | Mesmo comando nos workflows apontados; conjunto de 20 casos e contratos de Viewer/catálogo/falha/teclado. Asserções semelhantes em workflows adjacentes não provam substituição. |
| Endpoint, DTO e projeção de módulos públicos | Os comandos unitários/API e os testes de projeção/browser são superfícies diferentes. Mesmo quando a projeção aparece no bundle, não foi demonstrado que uma execução substitua a outra. |
| `admin-v5-save-browser.cjs` | A mesma fixture e assertions rodam nos gates Admin hierarchy e flow-layout; os filtros de paths se sobrepõem em alterações V5/Admin, então algumas mudanças podem executar a mesma suíte duas vezes. Cada gate mantém verificações maiores próprias; é o candidato mais claro a custo de repetição, mas não autoriza remover uma suíte sem comparar garantia, duração e estabilidade. |

O mesmo SHA de um teste prova execução do mesmo arquivo, não que os gates acionem nos mesmos eventos nem que todos os contextos de integração sejam dispensáveis. Setup repetido (instalações/preparação e limpeza de browsers) foi separado de assertions; sua repetição também não basta para classificar redundância. Não houve alteração nem redução de gates.

| `app/tools/test-public-modules-endpoint.js` e projeção pública | O endpoint simulado cobre GET, fonte/store e falha fechada; projeção cobre allowlist/DTO/ordem/visibilidade. Garantias diferentes, embora agrupadas em alguns workflows. |

### Limites que mantêm MD-004 parcial

A reconciliação corrige uma contagem factual e classifica um conjunto observado de sobreposições. Ainda falta mapear os 67 workflows atuais linha a linha para trigger, comando, fixture, assertion, contrato e risco; comprovar reachability das assertions de cada um; comparar duração/falhas/intermitência em runs; e fechar o crosswalk histórico ARC-15 para rotas/estados. Manter MD-004 parcial e todos os gates intactos.

### Medição pontual de eventos de autorizacao

No SHA 459edae5b1623356c4fa606fec07e7c0af9e48d9, os runs 52007253872 e 52007267136 executaram a mesma definição de buyer-configuration-boundary em eventos pull_request de abertura e de disponibilidade para revisão. Os intervalos created_at a updated_at foram 26 s e 34 s. Os passos de verificação repetidos registraram 0-1 s cada na resolução de segundos da API. Esses valores incluem espera e preparação no intervalo do run e não representam minutos faturados ou economia garantida.

A definição executa igualmente em rascunho e não consulta o estado de revisão. O evento ready_for_review foi removido apenas deste workflow; abertura, reabertura, sincronizacao e push para main/development preservam a mesma suite. A revisão de outros workflows e dos riscos permanece aberta.


### Revision-based readiness duplication

ARC13 runs 52006171092 and 52006189832 executed on the same PR head at opening and readiness. The reviewed ARC13, ARC03 prototype, public-menu legacy and Viewer NAV005 workflows do not read draft state or the readiness action. Their pull_request triggers now retain opened, reopened and synchronize, and their push triggers remain unchanged. Four local trigger-contract tests cover these declarations. This removes the readiness-only rerun for these workflows; it does not establish billed savings or complete the historical crosswalk.

The public-routing-before-clerk workflow remains unchanged because its job explicitly depends on a non-draft PR. Other browser workflows need separate review of their preview dependencies.

### Paridade do gate de roteamento público em 2026-12-27

Uma leitura de 400 runs recentes encontrou 10 grupos repetidos por workflow, SHA e evento. Essa amostra inclui eventos de revisão e edição e não prova redundância ou economia faturada. O gate de roteamento depende do estado de revisão para executar o browser, portanto esse trigger foi preservado.

A revisão dos filtros encontrou um desvio concreto. A alteração de tests/public-pages-smoke.cjs acionava o PR, mas não o push em main, embora o passo estático verifique sua sintaxe. O filtro foi alinhado e o contrato local passou a exigir paridade dos caminhos entre os dois eventos. A cobertura hospedada continua exclusiva de PR pronto para main.

### Baseline ARC-15 localizada e reconciliada

A autoridade histórica está no Design System em `ed658c7735becabd66c7da2ebc934e2f78fdbeb9`. O crosswalk `docs/architecture/MD004_WORKFLOW_CROSSWALK_2026-11-20.md` tem blob `6ed0d1f3cfba809a44e5f6a3c50ec8de8b3c2a2d`. O inventário de comandos `docs/architecture/ARC15_VERIFICATION_INVENTORY_2026-11-15.md` tem blob `072dc17fd182c16d128b616fa2b1ac7f2ba96609`.

A leitura Git da baseline Product `dc066f55619824626ea4752ecc0bafc67f9d9110` confirmou 21/21 nomes de workflows na tabela de eventos, comandos, fixtures e garantias do crosswalk. O 22º nome é o delta posterior UX-04. O `app/package.json` dessa mesma ref contém 21 comandos em `scripts.test`, todos presentes na matriz de risco e âncoras do inventário ARC-15. Nenhum comando adicional na matriz histórica.

A obrigação MD-004 cobre a auditoria dessa baseline. A comparação de runs atuais, a revisão de sobreposição semântica e os gates novos continuam úteis, mas os resultados históricos não certificam execução no head atual ou economia de minutos. Os gates permanecem ativos.
