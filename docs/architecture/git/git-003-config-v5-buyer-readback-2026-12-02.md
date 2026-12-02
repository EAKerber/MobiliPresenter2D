# GIT-003 — revisão Config/V5/Buyer e gatilho Admin→Buyer
**Captura:** 2026-12-02
**Repositório:** `EAKerber/MobiliPresenter2D`
**Refs comparadas:** `main@7ed8afca55270793ba2e1efc1e29226c86624706`; `development@80aac70ca80b4ce5418974fbe5f16d6937e921b2`.
**Escopo:** revisão delimitada de invariantes V5, do campo Buyer `dimension` e dos gatilhos dos fluxos existentes. Não é recomendação de merge entre árvores.

## Configuração V5 e fallback

- `app/core/v5-normal-save.js` tem o mesmo blob nos dois refs: `e9da3059ec2bbb566a0ac4c087553d383451e2e7`.
- `app/tools/test-v5-normal-save.js` também é idêntico: `1e0377916e9d38b441c609bd3a55e28beb824bbe`. A suíte simula ETag CAS, disputa concorrente entre dois editores (uma gravação vencedora), ausência de readback, ETag ausente/conflitante, readback alterado/inválido e não repetição da escrita.
- Os handlers de configuração diferem por evolução de normalização, mas ambos interrompem PUT quando a leitura atual depende de fallback. O teste de desenvolvimento preserva GET Admin de fallback somente para V3 ausente/inválido e rejeita PUT de V3/V5 sem gravar; cobre ainda JSON malformado, metadados inválidos e schema desconhecido. O teste de main cobre o mesmo bloqueio para V3 ausente/inválido.
- Disposição: não portar #432/#442 como código. O contrato de CAS/readback já está no mesmo blob; o fallback read-only e seu bloqueio de escrita já estão em development, com cobertura igual ou mais ampla.

## Campo `dimension` do evento Buyer

- Main filtra `dimension` do DTO Buyer; development o mantém junto de `valueMm`. Isso é uma diferença funcional para eventos V5, não apenas de SHA.
- O mapa DOM-001 identifica `events[].dimension/valueMm` como campos de autoria V5. O crosswalk TST-001 registra a regra nativa V5 atravessando validação, projeção allowlisted e consumo. O browser de development usa o fixture salvo pelo harness Admin, atravessa a projeção e confirma no Viewer/Buyer a dimensão aplicada (largura 420 mm), além do texto e dos fatos técnicos. A normalização nativa V5 preserva os campos do evento.
- Essa é evidência local da cadeia Admin-save → DTO → Buyer, não prova de Identity/Blob hospedados. O contrato de eventos nativo V5 valida o eixo (`width`, `height` ou `depth`) e o valor; o campo é autorizado para o Buyer nativo V5. Não generalizar essa garantia à normalização legada V3, que emite `valueMm` mas omite `dimension`.
- Disposição: conservar o comportamento V5 atual em development. Main filtrar o eixo descarta parte da regra V5; não fazer port seletivo para main porque a política mantém main estável. Tratar o caminho legado V3 separadamente; não alterar seu comportamento nesta fatia. GIT-003 continua parcial pelas demais famílias.

## Gatilhos do ensaio integrado

| Workflow | Quando roda | Escopo do Buyer browser | Resultado da leitura |
|---|---|---|---|
| `development-ci-v5local-semantic.yml` | push em `development` para paths próprios; manual | Buyer browser local e contratos V3/V5 | Especializado em semântica V5 local; não é PR gate para mudança comum de Admin. |
| `development-cp-public-dto-parity.yml` | push em `development` para paths do DTO; manual | Projeção/contrato e Buyer browser local | Relevante a mudança de `published-buyer-projection.js`; não cobre diretamente `app/admin/**` em PR. |
| `development-flow-v5-fixture.yml` | push em `development` para fixture histórica; manual | Paridade de flow e Buyer browser local | Validação de fixture/paridade, não PR gate geral de autoria Admin. |
| `flow-layout-browser.yml` | push em `main` para paths listados; PR para paths listados; manual | Browser de Save Admin seguido do Buyer browser usando o fixture salvo | É o ensaio integrado adequado; os filtros originais cobriam projeção e o teste Buyer, mas omitiam os arquivos de autoria Admin; o filtro de PR também omitia o próprio teste de salvamento Admin. |
| `buyer-configuration-boundary.yml` | PR/push em `main` ou `development` para paths de contrato/endpoint | Projeção e limites de endpoint em testes unitários | Complementar; não executa o Admin-save→Buyer browser. |
| `app-build-purity.yml` | PR/push para paths `app/**` e runtime Netlify | `npm test` e integridade do build | Testa a projeção unitária, não o fluxo de browser com artefato Admin. |

A mudança desta PR inclui `app/admin/**` e `app/admin.html` nas listas de paths de push/PR e inclui `tests/admin-v5-save-browser.cjs` no filtro de PR de `flow-layout-browser.yml`. Assim alterações na autoria Admin também alcançam o ensaio integrado já existente, sem criar uma nova suíte ou remover gates. O resultado do workflow para esta própria alteração ainda está pendente.

## Limites e próximo passo

Nenhum teste foi executado localmente nesta revisão. Não houve gravação de dados, alteração de produção, alteração de `main` ou autorização para promoção. Após os gates do head exato, continuar GIT-003 pela próxima família e manter o registro do plano parcial até concluir o DoD integral.
