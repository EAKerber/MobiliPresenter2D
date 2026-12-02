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

**Próximo passo:** estender a saída local CSSOM para preservar, por candidato, seletor estável, texto, retângulo, ancestrais com backdrop/filter/blend e superfície sobposta; medir os grupos no navegador em um estado autorizado e então liberar apenas as famílias não dependentes.
