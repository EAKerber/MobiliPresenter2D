# MD-009 — Matriz de incerteza CSS do Configurador

**Data:** 2026-12-02
**Product development:** 5c34c2ad51056ae3c7f59cc6143613aadf42c186; árvore b7fbcc19f4db7bb2e39499b78d5eef3b73e8d539
**Product main:** 7ed8afca55270793ba2e1efc1e29226c86624706
**Plano canônico:** Design System main 9613116b85c6db560659bc3c396c3e6c0ac7a76c; blob 59bb530b14172eb9772b9f89bb62272173f4381c

## Recorte e método

Este recorte atualiza somente a incerteza observada no shell /config/. Ele usa a leitura viva do CSS e do Config atual, o inventário CSS-00 e o resumo local CSSOM já salvo. A captura CSSOM é somente local, com configuração sintética e Chromium; não prova Identity, Config com token, publicação ou produção.

CSSOM foi capturado em development@485e78c38eaff6a316b1f0c0cdb478c4ab3ef59f. O blob de app/styles.css usado na captura, 95c0f6e0b4819244fc588ba69c22f80199cfd293, ainda é o blob atual em development@5c34c2ad51056ae3c7f59cc6143613aadf42c186 e main@7ed8afca. A captura não é uma execução da árvore atual completa.

## Matriz de superfícies

| Família de incerteza | Consumidor / superfície | Causa e evidência | Condição de resolução | Dependência de .visually-hidden |
|---|---|---|---|---|
| Navegação das etapas | .flow-nav; navegação de configuração sticky no topo de /config/ | app/styles.css tem fundo alfa rgba(23,24,22,.96) e backdrop-filter blur(10px). CSSOM agrega textos afetados por backdrop-filter, mas não fornece seletor por candidato nem aloca contagens por superfície. | Capturar pixels do texto e fundo real durante scroll, em tema claro/escuro e em perfis compact, stacked e side-rail; guardar coordenada, seletor, cadeia de ancestrais e composição atrás do blur. | Nenhuma dependência identificada; a utilidade de texto oculto não é consumida pela navegação nem altera sua composição. |
| Ações inferiores condicionais | .flow-actions[data-bottom-dock-enabled=true]; dock de preço/ação quando habilitado pela política de apresentação | app/styles.css aplica fundo alfa, sombra e backdrop-filter blur(10px); app/app.js habilita o dock conforme a política e os slots. CSSOM não relata o estado dessa política junto aos candidatos incertos. | Primeiro registrar se o dock está habilitado e quais slots estão visíveis; medir pixels no mesmo estado com conteúdo real atrás, incluindo safe-area, scroll e os perfis em que a política habilita o dock. | Nenhuma dependência identificada; são controles/ações visíveis, fora da utilidade de texto oculto. |

Estas duas linhas classificam superfícies com composição capaz de afetar a pintura. O CSSOM guardado não diz se cada um dos 16/17 candidatos de um estado pertence à navegação, ao dock ou a outra cadeia de ancestrais. Portanto, não distribuo esses totais entre as duas linhas e não os uso como denominador único.

## Snapshot CSSOM disponível

O artefato docs/architecture/css-00-runtime-cssom-2026-12-02.json (blob 69afa1f1cf67cf49cae65fc58ed09a79a45a4d1f) cobre quatro larguras (320, 390, 768 e 1366) e dois temas. Cada estado apresenta 16 candidatos incertos, exceto os dois estados de 768 px, com 17; todos os avisos são backdrop-filter. Nenhum estado registra falha computada. A dica normal do rodapé mede 5,22:1 no tema claro e 4,88:1 no escuro, acima do limiar registrado de 4,5:1. A advertência do artefato permanece: essa conta computada não prova contraste pintado quando a composição ancestral desfoca conteúdo.

O baseline CSS-00 JSON (blob 182715159aa41ac20b74f7fff464ca4286fd7f22) foi capturado em development@ce7e435; sua nota diz que os caminhos de aplicação não mudaram desde o pin anterior. As folhas relevantes foram relidas nos refs atuais:

| Ref | app/styles.css | app/app.js | Config shell |
|---|---|---|---|
| development@5c34c2ad51056ae3c7f59cc6143613aadf42c186 | 95c0f6e0b4819244fc588ba69c22f80199cfd293 | 0d363f1e3d5e0dbb7cb57d1f439171ab89fa334d | 612db51043e915bf22bd6522fd9940c245071b24 |
| main@7ed8afca55270793ba2e1efc1e29226c86624706 | 02c82a1a925c5b672a2e625b861b4a79f2630f43 | não medido neste recorte | não medido neste recorte |

main contém as mesmas regras .flow-nav e .flow-actions com backdrop-filter, mas este recorte não mediu seus consumidores, estados ou pintura em main.

## Disposição

- Nenhum defeito de contraste foi comprovado pelo resumo disponível; isso não equivale a aprovação WCAG da pintura.
- Os dois grupos com backdrop-filter ficam em HOLD para mudança visual dependente da área composta até haver captura de pixels no consumidor e estado real.
- O candidato .visually-hidden de MD-010 é independente desses grupos e não bloqueia avanço em famílias sem ancestrais de composição compartilhados.
- Não use a fotografia histórica de 98 pares como universo atual. Este artefato é um recorte por estado/superfície, não uma recontagem de pares.
- O estado de MD-009 deve ficar partial: as superfícies e condições estão localizadas, mas a lista de elementos candidatos a pixel ainda precisa ser extraída por consumidor no navegador.

**Próximo passo corrigido:** recuperar ou reconstruir o runner da captura runtime identificado por `runnerSha256=4b51df1ee62cf0977e7c8265db9bcc8d1bd6c297ab0f62e86b9f6e784ddfe327`. O artefato CSSOM existente guarda somente agregados, sem linhas candidatas. O arquivo versionado `theme_cssom_v2.cjs` é outro método (HTML estático e fixtures; não executa o JavaScript do app) e não pode substituí-lo para mapear o dock condicional. No caminho runtime, reter por candidato o caminho/selector, texto, limites, cadeia completa de ancestrais e estado do dock/slots/scroll; tratar o resultado como mapa de candidatos. Medição de pixels pintados continua sendo uma etapa separada.

## Correção de proveniência do runner — 2026-12-02

O JSON CSSOM salvo neste repositório (`docs/architecture/css-00-runtime-cssom-2026-12-02.json`, blob `69afa1f1cf67cf49cae65fc58ed09a79a45a4d1f`) aponta para o runtime capture de `development@485e78c38eaff6a316b1f0c0cdb478c4ab3ef59f`, registra `runnerSha256=4b51df1ee62cf0977e7c8265db9bcc8d1bd6c297ab0f62e86b9f6e784ddfe327` e guarda apenas oito resumos de estado, sem as linhas por elemento. A origem de runtime original não foi localizada na árvore atual. A tentativa de ler `workingTreeRawBlobSha1=d73a0f08ef8cb83b640a991b0c13bdaa6ec32c1a` como Git blob deste repositório retornou 404; isso não prova que uma cópia não exista em outro artifact/session.

O runner versionado `docs/design-system/review-lab/tools/theme_cssom_v2.cjs` (blob `231b7598a88bc82739fdfc839a22fb6710280760`) e sua auditoria `docs/design-system/review-lab/audits/DS04-cssom-v2.md` (blob `a2c75e6bebd7edbe8e0f130d89824f7b70baed6d`) são distintos. A v2 injeta CSS em HTML estático/fixtures sem executar o JavaScript da aplicação; ela emite path textual, texto e flags de ancestrais e escreve CSV no próprio cenário, mas não salva retângulos nem a cadeia completa dos ancestrais. Portanto, não é a origem do resumo runtime nem evidencia os estados reais da política do dock.

Os pins de fonte da aplicação continuam iguais em `development@65efdfc3c03c1c2aab52fe2a1e2dc5102890c644`: `app/styles.css` `95c0f6e0b4819244fc588ba69c22f80199cfd293`, `app/app.js` `0d363f1e3d5e0dbb7cb57d1f439171ab89fa334d` e `app/config/index.html` `612db51043e915bf22bd6522fd9940c245071b24`. A incerteza é a proveniência/reexecução do runner de captura, não uma mudança confirmada nessas fontes.

## Runtime candidate capture — 2026-12-17

The local Chromium capture at 2e2c825fda53ded745036c4cb559e2142df998b2 records 72 states across compact, stacked and side-rail profiles, light/dark themes, modules/services, three scroll positions, and default or synthetic dock-disabled policies. The 744 candidate occurrences are not unique text elements. The retained gzip JSON includes each path, text, bounds, complete ancestor styles and bounds, dock slots and scroll state.

Evidence: md-009-config-runtime-candidates-2026-12-17.json.gz; SHA-256 623e4b7e96c47e2a71895bcbdebb27e130091e4f41c3c3645d214cb154618f12. Reproduce with node tests/ci/config-runtime-backdrop-capture.cjs <output.json.gz> and Playwright Chromium. The capture is local and computed-style only. Painted contrast, authenticated states and production approval remain unverified.

The disabled-policy case exposed that the dock was synchronized before the asynchronous V5 policy loaded. The runtime now synchronizes after applying the validated payload. The capture asserts both enabled and disabled policies after the validated status. Pixel review remains necessary for the visible backdrop surfaces.

## Painted backdrop sampling — 2026-12-17

Local Chromium sampled the painted backdrop under visible direct text rectangles on navigation and dock surfaces. The capture covers 320, 768 and 1366 px, light and dark themes, modules and services, and top/bottom scroll positions. It retained 232 text occurrences across 24 states. The lowest sampled ratio was 4.89:1; none of these samples fell below their 3:1 or 4.5:1 size threshold.

Evidence: md-009-config-painted-backdrop-2026-12-17.json.gz, SHA-256 6032c2811df54a907e27f04f06afa586671f158255f7c14c0aadf11ffe16b344. Run node tests/ci/config-painted-backdrop.cjs <output.json.gz> with Playwright Chromium. Text fill is hidden for the backdrop screenshot and the rectangle is sampled on a 2 px grid. The measurement excludes non-opaque/filter/blend ancestor chains and text not hit-testable at the rectangle center. It does not measure glyph antialiasing, arbitrary content, all scroll positions or hosted states, and does not establish universal WCAG compliance. The prior candidate map remains available for excluded cases.

## Current localized subgates — 2026-12-27

Development source `f7a4a40d78b7fdbdf32c2ac66d86dfd5a8c210b4`. Local Chromium, synthetic V5 fixture, complete versioned assets in a temporary copy. Source blobs: styles `148930507a1c4d99e9b56c6b11b7104810120da1`, app `f740517a92568635eda80324f5d6d4de728f8c62`, shell `06dec1a0dd0b916e4a6c7e9e2ceb95dcba516ed6`. Runner `e194514b96c713a58c7a1fd0c13a91c8c972cb70`.

| Subgate | Computed occurrences | Painted evidence and resolution |
|---|---:|---|
| Navigation, default policy | 300 | Backdrop blur(10px). Visible direct text was sampled in the 24-state painted run. Retain the existing style for sampled states. Recheck changed text, surfaces and scroll states. |
| Navigation, dock disabled | 300 | Same compositing cause. Computed capture verifies the dock-disabled policy; the painted run does not cover this synthetic policy separately. Keep painted verification open for changes affecting this state. |
| Bottom dock, default policy | 144 | Backdrop blur(10px), conditional slots. The painted run samples visible direct text with enabled dock. Recheck when slots, surfaces or content change. |

The candidate runner covered 72 states across three profiles, two themes, two steps, three scroll fractions and two policies. Occurrences are not unique elements. The separate painted run covered 24 states and 232 text occurrences. Its lowest sampled ratio was 4.89:1, with zero sampled failures. It excludes non-hit-testable text and non-opaque, filtered or blended ancestor chains. It does not establish universal painted contrast, other surfaces, hosted behavior or human approval.

Run `node tests/ci/config-runtime-backdrop-capture.cjs <temporary.json.gz>` and `node tests/ci/config-painted-backdrop.cjs <temporary.json.gz>` with Playwright Chromium. The first prints classified groups. The second fails on sampled threshold violations. Temporary capture files were discarded after this review. Unaffected families can advance independently. Preserve HOLD for a changed consumer without its relevant paint evidence.


## Dock-disabled painted subgate — 2026-12-27

The existing Chromium paint runner now validates the disabled-dock policy after the V5 fixture is loaded and samples navigation under both policies. The local run covered 48 states, 368 text occurrences, and no sampled threshold failures. The lowest ratio was 4.59:1 in the first run and 4.89:1 on the committed-tree repeat. Default-policy samples included the dock; disabled-policy samples did not.

Run `node tests/ci/config-painted-backdrop.cjs <temporary.json.gz>` with Playwright Chromium. The report is reproducible and may be discarded after review. Filtered, non-opaque, blended, obscured and untested states remain outside the measurement. Hosted behavior and human approval remain separate.


## Current two-destination composition audit - 2026-12-29

Product development 2510d90e7b9e4d03054254309ac2f7f56e3b3efb and main 78a749689dac63aa7ab83a8af011ffc62f3e05dd were tested locally. The development application tree is unchanged at audit commit fe447443963ecefca27a478acb7cfc04d8536717. Both runs used the same audit harness from that commit, including when run against the separate detached main checkout. No deployment or hosted identity was used.

| Historical uncertainty | Current disposition |
|---|---|
| 72 flow-step records | Navigation owns the backdrop filter. Preserve active/inactive states and distinguish full DOM labels from the compact CSS-generated labels. The full audit samples the generated label paint as well as normal text. Composite parent records duplicate descendant text and are not additional independent paint obligations. |
| 18 bottom-summary records | The estimate label, value and qualifier belong to the conditional dock. Default-policy paint is sampled; dock-disabled policy is checked separately and does not imply a visible dock. |
| 6 next-step records | The action belongs to the dock when enabled. The four stage-specific actions are sampled where visible. No dock paint is inferred when disabled. |
| 2 mobile scene repin records | The launcher is owned by navigation and appears only for applicable presentation policies and layouts. Sample it where visible; hidden states have no painted text obligation. |

The historical 98 records are classified in css-01-uncertain-cases-2026-12-02.json. They include duplicate parent text and a local historical variant. They are not a count of current independent elements. The current full audit runs five widths (320, 390, 768, 1050, 1366), two themes, both dock policies, four stages and scroll positions. Each destination produced 240 candidate states and 2496 candidate occurrences, including 576 generated-label observations. The paint run sampled 160 states and 1664 text rectangles, 1344 navigation and 320 dock, including 384 generated-label samples. Both destinations had zero sampled threshold failures and a minimum of 4.59:1. Candidate and paint counts use different sampling rules and are not interchangeable.

Run the existing scripts with `--full-audit` after the output path. The default CI gate remains the smaller 48-state paint run. The runner records its own Git blob and the checked-out source commit. Temporary raw captures were discarded after review. Sampling excludes obscured, blended, non-opaque and filtered text chains, arbitrary content and unsampled scroll positions. Rectangles use a 2-pixel backdrop grid with text fill hidden. This closes the localized uncertainty decomposition and sampled checks, with revalidation required when the relevant surface, content or policy changes. It does not establish universal WCAG compliance, hosted behavior or human approval. No runtime change to main is required for this audit.
