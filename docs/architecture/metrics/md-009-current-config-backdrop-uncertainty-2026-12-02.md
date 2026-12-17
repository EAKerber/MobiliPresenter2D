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
