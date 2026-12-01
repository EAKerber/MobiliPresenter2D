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
