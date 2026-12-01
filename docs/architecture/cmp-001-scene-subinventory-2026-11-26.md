# CMP-001 — Subinventário operacional da cena compartilhada

**Estado:** parcial — este documento cobre a família de cena e hotspots, não todo o inventário operacional de componentes.


## Reconciliação pós-integração — 2026-12-01

Captura Product development `930cadf5dc0cdb79b449c77cbccafa894e4fb15a`, anterior à PR de correção do registro. As PRs #755 e #760 estão integradas (merges `b24c9dc3b03125e625da8fe8071a01b314081449` e `930cadf5dc0cdb79b449c77cbccafa894e4fb15a`). Stone browser [#46575136698](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46575136698) e [#46585714516](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46585714516), ARC-13 [#46575136486](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46575136486) e [#46585714498](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46585714498) concluíram com sucesso. Os shells Configurator e Viewer, bem como a fonte compilada do Viewer, carregam `app/core/scene-component.css` (blob `af6c518a703f49e7125f7f0067eb55d5c776b57f`). As PRs #752–#754 acrescentaram testes focais; os gates Stone exercitam os dois consumidores com fixture local. Não há prova de equivalência pixel a pixel ou runtime hospedado.

CMP-014 passa a constar como parcial no registro; a evidência pré-integração anteriormente atribuída a MD-007 foi realocada com proveniência. CMP-001 permanece parcial por lacunas fora desta família. Não repetir o inventário de consumidores ou o teste focal já entregues sem alteração relevante; continuar lifecycle/remount, cobertura residual e DoD completo no objetivo CMP-014. O checkpoint abaixo é histórico: a frase de que a extração estava em revisão e os testes focais ainda faltavam não descreve o estado pós-merge.

## Checkpoint histórico — 2026-12-01 — recorte da cena compartilhada (pré-integração)

Este checkpoint atualiza o estado das fontes e fecha a busca de carregadores/chamadores apenas para `scene-component.js` e `scene-geometry.js`. **CMP-001 continua partial**: os demais componentes e rotas do DoD, o owner humano e as relações completas de texto/eventos/autorização ainda não foram fechados.

### Referências e proveniência

- Product `main@7ed8afca55270793ba2e1efc1c29226c86624706`, tree `7049a004ec119c089741e5aae05685009ff49738`.
- Product `development@9e871cdc33f551231f07d863991044ba6713053b`, tree `71e50e9845d1af8689a5287a3d7f7639e37e12a2`. O snapshot M2D run #79 capturou o pai `189772c89687129dca55b7d18496e4e33c078a72`; o único commit seguinte alterou `docs/architecture/plan-v0.9-execution-register.json` para sincronizar readback, sem alterar o código desta cena.
- Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`; plano v0.9 blob `59bb530b14172eb9772b9f89bb62272173f4381c`.
- Os caminhos abaixo foram verificados nas árvores exatas de main e development. Blobs iguais são apresentados uma vez; os diferentes indicam variante de destino.

| Papel | Arquivo | development | main |
|---|---|---|---|
| Primitiva compartilhada | `app/core/scene-component.js` | `6fa00bb31d2ecd3eeccb1d0e5eabcf410acdcab6` | igual |
| Geometria usada pela primitiva | `app/core/scene-geometry.js` | `91f5d37d72c4183d1bb38695fbf74c67a110c8b0` | igual |
| Consumidor Configurator | `app/app.js` | `ab562033175a6b7aa7cd9868e610655297ad5447` | igual |
| Shell Configurator | `app/config/index.html` | `0d36afc17a5c16ba500989a2358c6ca04371d893` | `981b1be97ce6086ce97f63642b8e3c1f07bfcf19` |
| Adapter Viewer | `app/viewer/scene-adapters.js` | `2bc8f6af0c174708bdad469ae78d5288462aadb8` | `a9c981b3b9cf5a9dfd0c7cd190ae41431d4faa61` |
| Shell Viewer | `app/viewer/index.html` | `ae6e8652d7d4429e7ab4e872850b3b9434bd3008` | `14a0a7724dfdd6d484446b84b600a2233a8e97fb` |
| Entrada pública de dados | `app/viewer/public-data.js` | `fde86e84745daa16e803d769af22f1e6c3857919` | igual |
| Controlador Viewer | `app/viewer/viewer.js` | `5d8b58060e2147b81cf6c4f4dc9bacf84cbae49c` | `01e295c1be5778daa3f746d73e3bea88c835ffa7` |
| Guia do Viewer | `app/viewer/INTEGRATION.md` | `3ab4c72949ea1322ac84d5126714877fc88ce376` | igual |

### Carregadores e consumidores confirmados

A busca por `CasaModulesSceneComponent`, `CasaSceneGeometry`, `scene-component.js` e `scene-geometry.js` percorreu os 194 arquivos ativos JS/MJS/CJS/HTML da árvore; também foram distinguidos testes, workflows, artefatos gerados e arquivo histórico. Os carregadores de runtime são:

1. Configurator: `app/config/index.html` carrega geometry antes do componente e do controlador. `app/app.js` liga o global do componente na linha 16 e verifica sua disponibilidade na linha 51; usa layers, hotspots, frame, atualização de hotspots e acabamento (linhas 643, 709, 1396, 1564 e 2203).
2. Viewer: `app/viewer/index.html` carrega geometry antes do componente, adapter e controlador. `scene-adapters.js` obtém e verifica o componente (48, 221–224), e chama frame/layers/acabamentos/hotspots/visibilidade/teclado (83, 105, 109, 113, 119–120, 164–165 e 185). `viewer.js` cria o adapter público; `public-data.js` continua responsável pela leitura pública allowlisted.
3. `architecture/pages/viewer.page.html` é a fonte do shell compilado pelo `scripts/compile-primary-pages.mjs` (`59a0d33848e37af3e215383665ddd063c8889249`) para `app/viewer/index.html`; não é um terceiro consumidor em runtime.
4. O componente importa diretamente apenas `CasaSceneGeometry.boundsToPercent` e `resolveMarkerPlacement`. Nenhum outro chamador ativo direto da geometria foi encontrado. `app/tools/test-core.js`, `app/viewer/scene-adapters.test.mjs` e `tests/ci/viewer-base-price-trigger-contract.test.cjs` são suporte/gates, não consumidores de produto. O duplicado sob `docs/reconciliation/main-authority/public-legacy/public-prototype/` é arquivo histórico fora do runtime.

A busca fecha a lista observada de carregadores e consumidores ativos deste par de arquivos neste snapshot; não é um recibo de exaustividade para os demais componentes priorizados de CMP-001.

### Contrato, variações e limites

- O módulo compartilhado recebe dados e elementos do consumidor e compõe DOM de camadas/máscaras, hotspots acessíveis, frame de seleção e aparência visual de acabamentos. Não é autoridade de catálogo, estado comercial, seleção persistida ou autorização.
- O Configurator mantém filtro/rótulos, preparação de entidade, asset/máscara e z-index inline; suas regras de material, stone/plinth/oclusão e controles permanecem da rota.
- O Viewer usa sua seleção/visibilidade e adapter próprios. A entrada pública permanece no limite de `/api/public-modules`; o componente em si não verifica sessão nem decide o que pode ser publicado.
- `renderHotspots` deriva rótulo de `referenceLabel`, `number` ou alias e título de `product.title` ou `entity.label`. A autoridade editorial de todos os fallbacks continua aberta. Os controles gerados incluem `aria-label`, `aria-pressed`, `aria-disabled`, `hidden`, `disabled` e `tabIndex`.
- Classes estruturais produzidas incluem `.layer-group`, `.finish-layer`, `.structure-layer--shadow`, `.structure-layer--highlight`, `.scene-hotspot`, `.scene-hotspot--aerial`, `.scene-hotspot__tag` e `.selection-frame`. O mapa completo selector→folha→rota→estado continua no CSS-00 e não foi refeito aqui.
- `bindKeyboard` registra listener `keydown` no documento; o adapter Viewer usa guard local `keyboardBound`. O módulo não expõe `dispose`. Acúmulo após remount continua hipótese não reproduzida. O Configurator preserva seu fluxo de atalhos próprio.
- O owner técnico é o módulo compartilhado; owner humano permanece desconhecido. Autorização de rota, comportamento hospedado e equivalência visual completa não foram validados neste recorte.

### CSS e correção de uma leitura anterior

No Configurator, `app/config/index.html` contém `<base href="/">`; portanto `href="styles.css"` resolve para `/styles.css` (`app/styles.css`), e não `/config/styles.css`. A afirmação no checkpoint histórico de 26/11 de que `config/styles.css` estava ausente foi uma leitura incorreta que ignorou o elemento `base`; não deve ser reutilizada. `app/styles.css` tem blob `02c82a1a925c5b672a2e625b861b4a79f2630f43` em ambos os destinos. O tema carregado por `/ui-theme.css` varia: development `4fe3fb02fff44cc38e55ce6bee2569bdf48b4d15`, main `2a4f7029637b76f97b2df24ff747ecdaa499a838`.

O Viewer usa `/public-theme.css` (`b8122a6a02cd1be67e2bedf9a0ce3b55dbc47b40` nos dois destinos), `viewer/viewer.css` (`5dd315b4a5a277ebca3c2493c8febe7a4e44c9b5` nos dois) e `/ui-theme.css` (pins acima). Os valores de query-string mudam entre shells; este inventário não certifica equivalência de estilo.

### Proposta de extração estrutural — CMP-014, baseada em `development@be4f0e3497c622a4cf42e7fd3e65da632a61fd46`

O recorte desta entrega move o posicionamento/preenchimento da cena, o ajuste das imagens, a camada de hotspots e a área-base dos botões para `app/core/scene-component.css`. `/config/` e `/viewer/` carregam a mesma folha. Hover, contorno de foco, cores, máscaras/acabamentos, empilhamento contextual e layout móvel permanecem nas folhas e shells consumidores. O gate Stone agora verifica a folha carregada, as caixas medidas contra cada palco e a diferença de hover entre os dois consumidores. O código está em revisão; só o gate exato do PR poderá confirmar essa proposta antes de integrá-la. A extração não fecha a matriz completa de lifecycle e permanece um recorte de CMP-014, não de CMP-001 inteiro.

### Testes e validação observada em 2026-12-01

- `node --test app/viewer/scene-adapters.test.mjs`: 17/17 passaram. O teste carrega a fonte do componente, mas substitui métodos do renderer por stubs; cobre adapter/projeção/asset fallback, não montagem real do renderer nos dois consumidores.
- `node app/tools/test-core.js`: passou; fingerprint `scene2d-b28863e8`, 17 entidades, 8 controláveis. Verifica contratos estáticos/reachability, não ciclo de vida ou comportamento completo.
- `tests/stone-browser.cjs` e `tests/mobile-pip-main-browser.cjs` não foram executados neste recorte documental; seus limites permanecem como no mapeamento histórico.
- CMP-014 continua aberto: ainda requer teste focal com componente real nos dois consumidores, estados de máscara/fallback, teclado/foco e lifecycle. CMP-001 continua **partial**, limitado aqui à família compartilhada de cena.

## Evidência histórica — 2026-11-26

## Referências fixadas

- Plano: `MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md` em `EAKerber/MobiliPresenter2D_DesignSystem@026c6c4f4d9a6d29102a241862afdb50c35de147`; blob do plano `59bb530b14172eb9772b9f89bb62272173f4381c`.
- Product `main@5c6e652693bd30218e6915bf8cb160bde03ac719`.
- Product `development@89c258dfe058c72a359f95f39e5589458a9c3cff`.
- Leitura somente de código e testes existentes. Não houve alteração de runtime, teste focal novo, sessão autenticada ou inferência de equivalência visual.

## Inventário desta família

| Candidato | Owner técnico e consumidores | Estado e variantes | Classificação |
|---|---|---|---|
| `CasaModulesSceneComponent` em `app/core/scene-component.js` (blob `6fa00bb31d2ecd3eeccb1d0e5eabcf410acdcab6`, idêntico em main/development) | Owner técnico: módulo compartilhado. Owner humano: desconhecido. Consumidores confirmados: Configurator via `app/app.js` e Viewer via `app/viewer/scene-adapters.js`. | Oferece camadas, hotspots, atualização de visibilidade/seleção, frame de seleção, aparência de acabamentos e teclado. Não é dono do estado comercial nem da projeção pública. | `shared-existing` |
| Geometria compartilhada em `app/core/scene-geometry.js` (blob `91f5d37d72c4183d1bb38695fbf74c67a110c8b0`, idêntico em main/development) | Consumida pelos dois fluxos de cena. | Normaliza `alphaBounds` e resolve o posicionamento do marcador; os dados e políticas que alimentam a geometria permanecem nos domínios de cada consumidor. | `shared-existing` |
| Integração do Configurator em `app/app.js` (development `1a029524d8f7fb65f1870c159d5842fbb037bf84`) | Shell `app/config/index.html` (development `82b4e9cdff677693f0a34c68f727087d8a4d8d43`), carregando geometry/component em scripts 230–232. | Usa catálogo/configuração, máscaras e seleção locais; passa preparação de entidade, filtros, rótulos e política de camadas próprios. Mantém a política de domínio do configurador. | `variant-of-shared` + `domain-specific` |
| Integração pública do Viewer em `app/viewer/scene-adapters.js` (development `2bc8f6af0c174708bdad469ae78d5288462aadb8`) | Shell `app/viewer/index.html` (development `c737119749cac07d7da77f81020e8c39eb0931eb`), carregando geometry/component nos scripts 40–41. | O adapter público mantém seleção/visibilidade próprias e consome projeção somente leitura; compõe camadas, hotspots, frame e acabamentos com asset prefix próprio. | `variant-of-shared` + `domain-specific` |

Os blobs de `scene-component.js` e `scene-geometry.js` são byte-idênticos em main e development. Os adapters, controladores e shells são domínios separados. Esta evidência confirma dois consumidores concretos; não substitui uma busca repo-wide assinada que prove exaustividade de consumidores.

## DOM, estilos e eventos observados

O componente cria `.layer-group`, `.finish-layer`, `.structure-layer--shadow`, `.structure-layer--highlight`, `.scene-hotspot`, `.scene-hotspot--aerial`, `.scene-hotspot__tag` e `.selection-frame`. Grupos e controles usam datasets incluindo `entityId`, `module`, `maskAsset`, `structureAsset`, `selectSceneEntity` e `markerSide`. Hotspots são botões com rótulo acessível, `aria-pressed`, estado disabled/hidden, e tabulação atualizada conforme visibilidade.

O componente instala um listener `keydown` no `document` em `bindKeyboard()`. O Viewer evita repetir a chamada com um guard local `keyboardBound`; não há método público de dispose no componente. Risco de listener acumulado em remount é uma hipótese a verificar, não um defeito reproduzido. O clique dos hotspots do Viewer é tratado pelo adapter. O inventário completo dos eventos/configurador ainda está pendente.

### Contextos CSS

- `/config/`: `app/config/index.html` carrega `styles.css?v=runtime-v40` relativo e `/ui-theme.css?v=arc03-fnd01-v1`, além de um bloco inline. O caminho relativo resolve para `config/styles.css`, ausente nos trees main/development; o CSS estático registra essa falha. O audit não altera o link.
- `/viewer/`: carrega `/public-theme.css`, `viewer/viewer.css` e `/ui-theme.css`; os selectors do componente coexistem com as regras específicas da cena Viewer.
- Blobs CSS em development: o destino de `/config/` `config/styles.css` está ausente; o `/ui-theme.css` carregado é `aa0d160110fc1a3bde187bfab4ea97f26290e143`. No Viewer, `/public-theme.css` é `b8122a6a02cd1be67e2bedf9a0ce3b55dbc47b40`, `viewer/viewer.css` é `5dd315b4a5a277ebca3c2493c8febe7a4e44c9b5`, e `/ui-theme.css` também é `aa0d160110fc1a3bde187bfab4ea97f26290e143`. CSS-00 mantém o inventário completo dos nove arquivos CSS de runtime e suas diferenças main/development.\n- A classificação acima não equivale a uma crosswalk completa seletor→folha→rota→estado→consumidor.

## Domínios e projeção

- Configurator compõe cena de configuração a partir do catálogo e do estado do configurador. Este recorte não valida autorização das APIs nem a matriz completa de estados autenticados.
- Viewer carrega módulos públicos pelo fluxo em `app/viewer/public-data.js` (development `fde86e84745daa16e803d769af22f1e6c3857919`), via projeção pública `/api/public-modules`, e passa módulos/estado permitidos ao adapter. O componente compartilhado não decide autorização nem expõe configuração administrativa.
- Textos dos hotspots podem ser fornecidos por opções do consumidor. A autoridade de cada string e todos os fallbacks ainda precisam ser inventariados.

## Testes relacionados e cobertura

| Arquivo / blob em development | Evidência que oferece | Limite |
|---|---|---|
| `app/viewer/scene-adapters.test.mjs` — `c281a8e399c0b7b8c4267f5d11b09fa8b99d1d09` | Contratos do adapter e falha de asset. | O teste focal usa stub do componente; não valida o renderer compartilhado real. |
| `app/tools/test-core.js` — `b22a1688bbd89efd168a003c179c29027b7ce582` | Reachability HTML/CSS e z-index. | Não prova toda a semântica do renderer nem ciclo de vida. |
| `tests/stone-browser.cjs` — `7beb02522b0245efab8303c467e88e1d969ae855` | Layering e seleção de acabamento/estado no Configurator. | Não instancia o componente real nos dois consumidores. |
| `tests/mobile-pip-main-browser.cjs` — `5bcb941a3116c9754a6889d1b3c1f47965cbaa12` | Hit-testing PiP e hotspots. | Não cobre o contrato comum completo nem lifecycle. |

Os quatro blobs de teste são idênticos em main. Não foi identificado um teste focal que exercite o componente real nos dois consumidores para teclado/foco, estado pressed, máscara/fallback de assets e remount.

## Lacunas e ordem de migração

1. Completar o inventário CMP-001 de todos os componentes priorizados e todas as rotas, incluindo owner humano, controlador, fonte de textos, auth, variantes e pares de teste.
2. Atualizar `app/viewer/INTEGRATION.md` (blob `3ab4c72949ea1322ac84d5126714877fc88ce376` em ambos refs): há descrições conflitantes sobre compartilhamento atual do renderer; o código confirma uso pelo Configurator e Viewer.
3. Fazer busca repo-wide dos consumidores de geometry/component e mapear eventos/lifecycle antes de declarar esses dois como lista completa.
4. Após o inventário e uma fixture representativa, avançar CMP-014 com teste do renderer real em ambos consumidores. Não adicionar dispose ou refatorar policy só por hipótese de remount; primeiro medir chamadas e lifecycle.
5. Preservar skins, estado e autoridade de dados específicos de cada domínio. Não integrar a árvore inteira nem alterar main nesta fase.

## Conclusão

Este subinventário atende parcialmente as dimensões do DoD para a família compartilhada de cena. CMP-001 permanece **partial** porque o restante dos componentes prioritários, owner humano, todas as relações componente→consumidor→teste, estados autenticados e o inventário de textos/eventos ainda não estão fechados. CMP-014 continua aberto e dependente de prova focal.
