# MD-004 — Crosswalk dos helpers V5 compartilhados (2026-12-01)

## Estado e escopo

Esta é uma auditoria parcial do MD-004, focada somente nos dois helpers V5 que se repetem em gates de publicação e autorização. Não substitui o baseline ARC-15 de “21 comandos e 21 workflows”: a lista autoritativa desse baseline ainda não foi localizada. A quantidade observada hoje nos inventários não pode ser usada como substituta daquele baseline.

Nenhum workflow, comando, trigger ou gate foi alterado nesta entrega. A repetição dos helpers, por si só, não prova redundância.

## Pins e proveniência

- Produto `main`: `7ed8afca55270793ba2e1efc1e29226c86624706`.
- Produto `development`: `6da20dd58827148b2cbbb794386e38328e97f67c`.
- Inventário TST-001: Actions run `46576511807` (#699), artefato `15452459470`, digest `sha256:190c75df230816d9fb00f5c967f526258c007face020b812a3c7309d870dc919`.
- O artefato inventariou `main@7ed8afc`, base `development@4cd53ca` e candidato da PR #756 `532be188`. O candidato não alterava workflows. A PR #756 mudou somente o registro; o commit subsequente `6da20dd` também mudou somente esse registro. Assim, os arquivos de workflow do inventário coincidem com os atuais, embora o SHA de desenvolvimento registrado no artefato seja histórico.
- O gerador encontrou 29 caminhos de workflow em main, 66 em development, 27 compartilhados, 68 caminhos na união, 88 definições por branch e 401 invocações de comando, 267 textos únicos e 134 repetições textuais. Esses números descrevem o escopo daquele inventário de workflows; não medem testes redundantes.
- Limites declarados pelo próprio artefato: o parser YAML não é um validador geral; texto de comando não demonstra alcançabilidade de todas as asserções; sinais de escrita não são uma prova de segurança.

## Crosswalk: helper, fixture, asserções e contrato

| Helper / fixture | O que protege | Asserções relevantes e limite |
| --- | --- | --- |
| `app/tools/test-v5-normal-save.js` — store mockado e injetado | Salvamento normal da publicação V5, controle de concorrência e integridade do readback | CAS/ETag, readback exato e digest, corrida de edição concorrente, conflito de revisão, downgrade/payload inválido e garantias de não gravação. É teste local com store injetado; não prova operação contra Netlify ao vivo. Blob em main e development: `1e0377916e9d38b441c609bd3a55e28beb824bbe`. |
| `app/tools/test-v5-endpoint-safety.js` — endpoint simulado com stores e Identity injetados | Fronteira administrativa e de autorização do endpoint, incluindo isolamento de publicação | Política de identidade/admin antes da gravação, payload inválido/grande, ausência de escrita/leitura em caminhos recusados e separação dos stores. O cabeçalho do teste declara que não usa SDK Netlify ao vivo, credenciais, URL de produção ou rede. Blob main: `fe16a7d94c254f1f8b7d860ef897816d6a04e399`; development: `1634ef10b00f45ba56dc4807c2f00d4607af7ee1`. |

## Consumidores observados

| Workflow / blob | Trigger e chamada | Garantia / leitura |
| --- | --- | --- |
| `.github/workflows/buyer-configuration-boundary.yml` — main `c209320c`, development `ed4917c6` | PR e push para main/development; chama os dois helpers num bundle maior de contratos Buyer, configuração e autorização. | Repetição do helper dentro do bundle compartilha setup; ainda há testes e obrigações distintas ao redor. A lista de paths difere entre main e development (9 vs. 20 no inventário), portanto não se deve assumir cobertura idêntica dos gatilhos. |
| `.github/workflows/development-access-dto-boundary.yml` — development `cff0671b` | PR e push para main/development, mais dispatch manual; chama endpoint-safety e testes offline de política/DTO; tem job de browser loopback para sessão temporária. | Abrange política/DTO e estado de sessão em browser local. Não representa login hospedado do Netlify nem validação de credenciais reais. Não chama normal-save. |
| `.github/workflows/viewer-base-price-contract-gate.yml` — main `8d24d325`, development `ff6c34be` | PR/push em main; em development, PR/push para main e development; dispatch manual em ambos. Executa os dois helpers dentro de bundle com projeção, contrato de preço e browser cross-engine local. | Protege wire contract e exibição do preço do Viewer, além dos contratos administrativos reutilizados. A divergência de branches/paths entre versões precisa ser avaliada como cobertura de trigger, não corrigida por simetria automática. |
| `.github/workflows/development-cp-public-dto-parity.yml` — development `9ccea289` | Push em development e dispatch; chama endpoint-safety junto dos contratos DTO públicos e browser local. | Regressão histórica/current DTO e projeção pública; sem Netlify ao vivo. |
| `.github/workflows/development-cpux-main-v5.yml` — development `ed418bdd` | Push em development e dispatch; chama endpoint-safety em bundle de contratos V5/hierarquia/flow. | Comparação de contratos offline com a autoridade main; não é validação hospedada. |
| `.github/workflows/development-flow-v5-fixture.yml` — development `50852f2c` | Push em development e dispatch; chama endpoint-safety em bundle de paridade histórica de flow/V5 e browser local. | Fixture de browser local e contratos históricos; evidência mais ampla, mas sem Deploy Preview ou produção. |

## Diagnóstico de sobreposição

- `test-v5-normal-save.js` é compartilhado por buyer boundary e viewer price; as asserções de CAS/readback têm valor para os dois contextos. A chamada duplicada pode ser custo de execução, mas não é duplicação de garantia demonstrada.
- `test-v5-endpoint-safety.js` aparece em vários gates porque o limite administrativo é dependência comum de publicação, DTO, preço e compatibilidade V5. Cada gate reúne assertions adicionais próprias.
- Os workflows apresentam diferentes triggers e escopos de paths. Antes de consolidar workflows, é necessário verificar quais eventos atuais deixam de disparar cada contrato, os efeitos de `pull_request` em branches, duração/estabilidade e a cobertura semântica das asserções.
- Esta revisão não mapeou todos os comandos, fixtures e assertions de cada workflow, não validou reachability interna das assertions, não fez contagem de testes realmente redundantes e não comparou duração/intermitência entre os gates.
- O inventário não executa nem substitui os workflows. O conteúdo dos testes foi lido; esta entrega não afirma que cada teste foi executado neste SHA.

## Decisão e próximos passos

1. Manter os workflows e os gates atuais.
2. Localizar a fonte autoritativa do baseline ARC-15 antes de reconciliar seus “21 + 21” itens; preservar esse número como afirmação do plano, sem inferir a lista a partir do inventário atual.
3. Completar o crosswalk workflow → comando → fixture → assertion → contrato para o inventário inteiro, incluindo comandos não invocados por gates e diferenças de trigger/path.
4. Só avaliar bundles após medir setup repetido, duração, falhas/intermitência e perda de cobertura de triggers/assertions; contar uma garantia compartilhada uma vez, sem ocultar o resultado dos gates obrigatórios.
5. Manter o estado MD-004 como parcial até que todos os workflows tenham propósito, trigger e garantia explícitos e a comparação pedida pelo plano tenha evidência.

## Referências

- [PR #756](https://github.com/EAKerber/MobiliPresenter2D/pull/756), cuja mudança foi somente o registro.
- [Actions run #699 — inventário TST-001](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46576511807).
- [Artefato TST-001](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46576511807).
- [Commit development lido ao reconciliar este recorte](https://github.com/EAKerber/MobiliPresenter2D/commit/6da20dd58827148b2cbbb794386e38328e97f67c).
