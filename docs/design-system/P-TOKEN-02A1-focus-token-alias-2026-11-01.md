# P-TOKEN-02A1 — Alias do contorno de foco global

**Data:** 2026-11-01. **Estado:** implementação local isolada sobre `development@2babbebd73f4187daf1c0f9562c5ec0aa8abeff6`; sem push, PR, preview ou deploy.

## Decisão e escopo

As regras globais de `:focus-visible` em `app/ui-theme.css` repetiam os mesmos valores já declarados por tema em `--ui-theme-focus`. As declarações agora usam `var(--ui-theme-focus)`:

- light continua `#6e512e`;
- dark continua `#d8bc7c`.

Somente o valor de `outline-color` mudou. Seletores, ordem, espessura, estilo e deslocamento dos contornos permanecem iguais. Não houve mudança de HTML, JavaScript, schema, layout, superfícies, glass, desenho técnico ou regras específicas do Admin/Viewer.

## Classificação P-TOKEN-02

`same-value-safe`: a variável é definida no elemento raiz para ambos os temas antes das regras, e herda para os controles descendentes que correspondem a `:focus-visible`. Os valores são idênticos aos literais removidos. Essa substituição não aplica a paleta VIS-002 globalmente e não amplia homologações visuais.

## Validação e limite

- `node tests/ui-theme-focus-token-contract.cjs` passou no HEAD local atualizado. O teste fixa os dois valores, exige uma única definição do token por tema mesmo com blocos raiz adicionais, exige um consumidor global por tema e verifica a ordem definição/uso.
- A workflow `.github/workflows/development-public-navigation-semantic.yml` agora inclui o contrato focalizado no job de integridade e observa mudanças no próprio teste em `pull_request` e `push` para `development`. A alteração ainda não foi executada em CI hospedada.
- Uma checagem Chromium isolada recebeu as declarações relevantes copiadas de `app/ui-theme.css`, criou um botão sintético e usou Tab para ativar `:focus-visible`. Em tema claro, a cor calculada foi `rgb(110, 81, 46)`; em escuro, `rgb(216, 188, 124)`. Em ambos os temas, comparar o token com o literal anterior manteve `outline-style`, `outline-width` e `outline-offset` idênticos. Isso valida a equivalência das declarações, não uma rota real do produto.
- O teste amplo existente `node tests/ui-theme-contract.cjs` continua falhando em `app/viewer/index.html theme bootstrap`; a mesma falha ocorre no checkout limpo do SHA-base `development`, antes de chegar aos novos critérios. O arquivo amplo não foi alterado.
- O runner DS-04/DS-05A foi tentado no checkout exato de `development`, mas a conexão local do Node para `127.0.0.1` falha com `EACCES connect`; a execução não chegou a produzir relatório. O runner existente também remove scripts da aplicação; por si só não satisfaz o critério DS-05A de DOM gerado pelos renderizadores reais.
- Na configuração Developer settings do projeto Netlify `mobilipresenter2d`, Deploy Previews está configurado como “Don’t deploy pull requests”; a branch de produção é `main` e Branch deploys estão restritos à branch de produção. Não foi criado PR nem preview, nem foi alterada essa configuração. A leitura confirma o estado do projeto nesta data.

Os revisores UX/UI e arquitetura aprovaram a semântica, o escopo e a preservação da cascata. O runtime CSSOM em rota real e DS-05A completo continuam pendentes. Não há necessidade de revisão visual ampla para este alias de valor idêntico.

Uma divergência preexistente entre foco global e foco do controle de publicação no Admin foi observada e permanece fora deste recorte; este alias preserva o valor calculado atual. A revisão de arquitetura observou que seletores raiz de tema se repetem legitimamente em outros trechos do CSS; o contrato agora conta redefinições do token em todos os blocos, em vez de exigir um único bloco raiz.

## Readback integrado — 2026-11-29

O estado acima é o checkpoint histórico da implementação isolada. O alias foi integrado na development pela PR #268 (commit `1a69ff76a5f36e3245a288773bb409aa662e4e62`, parent `2babbebd73f4187daf1c0f9562c5ec0aa8abeff6`). O diff de CSS limita-se a duas declarações globais de `outline-color` de literais para `var(--ui-theme-focus)`.

A PR [#614](https://github.com/EAKerber/MobiliPresenter2D/pull/614) amplia a suíte existente dos oito shells. PR #614 exact head d372b81803f2dec2d5493026b52c39cc8dd11dcb passed mobile browser run 46226297607 (job 141232017146, artifact 15295928380 sha256:c846b9216dbc41731df33d38e6ca142ec99f9ff001937a531b9392713fecc708) and impact run 46226297492; squash integrated as ee9391dd6b7e846f3583aaa921d0bff6366ceb0f with identical tree 4e2c3aca45f558ffa8e8963e5dca32cec40f5b10.

- Comparação focal: 8 shells × 2 larguras (375/1280) × 2 temas × 3 controles = 96 amostras em Chromium, usando fixture V5 local. Foco real de teclado, controle de tema, marca/restaurar e menu/link desktop. A comparação altera temporariamente apenas a declaração global de cor no CSSOM do mesmo elemento e restaura o valor; verifica igualdade de cor, estilo, espessura, offset, sombra e estado de foco.
- Resultado: **96/96 equivalentes**, com o CSSOM restaurado. O recibo contém as amostras por rota e viewport. Não é comparação raster nem de toda a árvore histórica.
- Referência homologada VIS-002, DS `f5bf6d929aa925c6079da9210edf689053b5805d` / decisions.json: claro #8B6A40, escuro #D8BC7C, 4px / 3px. **0/96** amostras coincidem nas três propriedades em conjunto. Espessuras observadas de 2–3px, offsets de 0–3px, cores efetivas contextuais. Registrar discrepâncias para revisão visual separada; não são regressões introduzidas pelo alias nem prova de falha geral de acessibilidade.
- CSS-00 é readback observacional de CSSOM (não igualdade universal); VIS-002C v0.3 verifica dez contextos delimitados de texto/contraste e contenção raster. Nenhum deles equivale à homologação integral de foco, oclusão ou contraste de todos os componentes. Não houve mudança visual ou publicação nesta PR.
