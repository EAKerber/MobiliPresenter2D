# CSS-00 — Baseline CSS efetivamente carregado (2026-12-02)

## Escopo e pins

Leitura estática da árvore Git e dos arquivos-fonte. Este relatório substitui pins antigos para novas decisões; os artefatos anteriores permanecem históricos.

| Origem | Commit | Árvore / blob |
|---|---|---|
| Product `main` | `7ed8afca55270793ba2e1efc1e29226c86624706` | árvore `7049a004ec119c089741e5aae05685009ff49738` |
| Product `development` | `ce7e435fb35f39e5109437a9dce4da1033de9511` | árvore `f998b1dcab3a2419979445df24a44a715c948ccb` |
| Design System `main` | `9613116b85c6db560659bc3c396c3e6c0ac7a76c` | árvore `f7939a9e5fcc19f813060a45e9e6e7a2276ff83c` |
| Plano Diretor v0.9 | Design System `main` | blob `59bb530b14172eb9772b9f89bb62272173f4381c` |
| Registro do plano | Product `development` | blob `21955882c9461c238ff861d80cdcb47e4ff6d75c` |

O inventário foi calculado pelas árvores recursivas exatas; o CSS indicado abaixo é fonte runtime alcançada por `<link>`/ `@import`. Arquivos de fixture, snapshots, histórico e referências fora do grafo das páginas não entram na lista ativa.

## Folhas runtime e consumidores

| Folha CSS | Blob em `main` | Blob em `development` | Consumidores |
|---|---|---|---|
| `app/public-theme.css` | `b8122a6a02cd1be67e2bedf9a0ce3b55dbc47b40` | `b8122a6a02cd1be67e2bedf9a0ce3b55dbc47b40` | Início, Sobre, Como funciona, Viewer e Access |
| `app/landing/landing.css` | `ba7986155558b09b335f506da9cc125ed84f8ac7` | `d2ce868ccf8f97021f839fc1824a66078b1332b8` | Início, Sobre e Como funciona |
| `app/design-system/vis002c-long-copy-light-v0.3.0.css` | `9e7f243039a717d02f897d7320a4c383856f8fa0` | `9e7f243039a717d02f897d7320a4c383856f8fa0` | Importado por `landing.css` nas três páginas públicas acima |
| `app/about/about.css` | `c1d0b0c01bc2de069f6cf4b8271c2734363aacc8` | `c1d0b0c01bc2de069f6cf4b8271c2734363aacc8` | Sobre |
| `app/how-it-works/how-it-works.css` | `938fb6986bb0a210689b20320cda99aac8eeee80` | `938fb6986bb0a210689b20320cda99aac8eeee80` | Como funciona |
| `app/core/scene-component.css` | ausente | `7bbc0b8014346a981b9135e73dba884cc720f7e9` | Viewer e Configurador em `development` |
| `app/viewer/viewer.css` | `5dd315b4a5a277ebca3c2493c8febe7a4e44c9b5` | `d7e9c48bd1616c4ea96df4c69709498b33e7e137` | Viewer |
| `app/admin/admin.css` | `a0649f7c42071200f83617592251e4698951245a` | `a0649f7c42071200f83617592251e4698951245a` | Admin |
| `app/styles.css` | `02c82a1a925c5b672a2e625b861b4a79f2630f43` | `95c0f6e0b4819244fc588ba69c22f80199cfd293` | Configurador |
| `app/ui-theme.css` | `2a4f7029637b76f97b2df24ff747ecdaa499a838` | `4fe3fb02fff44cc38e55ce6bee2569bdf48b4d15` | Folha final das oito páginas/shells |

### Ordem observada por shell

| Shell | Ordem de folhas diretas |
|---|---|
| Início — `app/index.html` | `public-theme.css` → `landing/landing.css` → `ui-theme.css` |
| Sobre — `app/about/index.html` | `public-theme.css` → `landing/landing.css` → `about/about.css` → `ui-theme.css` |
| Como funciona — `app/how-it-works/index.html` | `public-theme.css` → `landing/landing.css` → `how-it-works.css` → `ui-theme.css` |
| Viewer — `app/viewer/index.html` | `public-theme.css` → `core/scene-component.css` (só development) → `viewer.css` → `ui-theme.css` |
| Configurador — `app/config/index.html` | `core/scene-component.css` (só development) → `styles.css` → bloco `<style>` local → `ui-theme.css` |
| Admin — `app/admin.html` | `admin/admin.css` → `ui-theme.css` |
| Access — `app/access/index.html` | `public-theme.css` → bloco `<style>` local → `ui-theme.css` |
| Manage — `app/access/manage.html` | `public-theme.css` → bloco `<style>` local → `ui-theme.css` |

`landing.css` carrega VIS-002C por um `@import`; a posição direta da folha de tema continua sendo a última nos shells observados. Os links apontam às fontes sob `app/`; não foi encontrado link de rota para CSS em `dist/`, snapshot ou pasta histórica.

## Diferenças atuais entre branches

- Cinco folhas têm blobs idênticos: `public-theme.css`, VIS-002C, `about.css`, `how-it-works.css` e `admin.css`. Isso corrige contagens de snapshots anteriores que já não descrevem as árvores atuais.
- `landing.css` difere: development remove `width: max-content` de `.environment-track`, mantendo `display:flex` e `gap`; essa alteração está associada à correção de faixa/scroll da PR #612, integrada apenas a development. Main ainda conserva a largura intrínseca.
- `scene-component.css` existe apenas em development. As PRs #755 e #760 moveram para ela a geometria compartilhada de camadas e marcadores do Configurador/Viewer. Cor, borda, foco e pele visual permanecem nos estilos consumidores; portanto, a mudança de development ainda não foi promovida a main.
- `styles.css` e `viewer.css` diferem após essa separação. Além da geometria compartilhada, os estilos de fallback e de etiquetas continuam específicos dos consumidores.
- `ui-theme.css` tem hashes diferentes, mas o texto de regras é o mesmo: development contém apenas uma linha em branco final adicional. Isso é diferença de formatação, sem delta de regra identificado; a PR de origem específica permanece UNKNOWN.
- Classificação semântica: #612 altera a largura intrínseca da faixa de ambientes (delta visual/layout em development); #755/#760 extraem geometria compartilhada de cena para `scene-component.css`, deixando pele, foco e cores nos consumidores (mudança de ownership, sem alegação de equivalência visual); as diferenças residuais de `styles.css`/`viewer.css` pertencem a essa extração; `ui-theme.css` é apenas whitespace.
- O relatório usa hashes dos arquivos-fonte lidos em refs exatas; estatísticas de commits não substituem comparação dos blobs.

## Matriz de consumidores por seletor

A tabela abaixo cobre os pontos de entrada de CSS e os componentes arquiteturais usados pelos próximos pacotes. Ela mapeia ownership, rota, estado e tema; não repete os 98 pares de pintura incerta, que pertencem a CSS-01.

| Seletor | Folha(s) | Rota | Estado/tema | Consumidor e limite |
|---|---|---|---|---|
| `.site-header` | `landing.css`, `ui-theme.css` | Início, Sobre, Como funciona | menu fechado/aberto; claro/escuro | shell público e `header-menu.js` |
| `.hero-phone-player` | `landing.css`, `ui-theme.css` | Início | poster, reprodução, tela cheia, responsivo | composição do vídeo no celular por `landing.js`; não prova controles internos do YouTube |
| `.environment-track` | `landing.css`, `ui-theme.css` | Início | faixa horizontal, larguras responsivas | carrossel; delta visual/layout da PR #612 |
| `.about-chapter` | `about.css`, `ui-theme.css` | Sobre | capítulos roláveis; temas | narrativa da página Sobre |
| `.comparison-card` | `how-it-works.css`, `ui-theme.css` | Como funciona | card comparativo; temas | grade comparativa |
| `.scene-layer` | `scene-component.css`, `styles.css`, `viewer.css` | Configurador, Viewer | visível/oculto; pele por consumidor | componente compartilhado em development; DOM dinâmico |
| `.scene-hotspot` | `scene-component.css`, `styles.css`, `viewer.css` | Configurador, Viewer | visível/oculto, selecionado, hover, foco, lado do marcador | geometria compartilhada; aparência continua por consumidor |
| `.module-number` | `styles.css`, `ui-theme.css` | Configurador | repetido por módulo; claro/escuro | rótulos de cena em `app.js`; CSS-03 mantém prova própria |
| `#viewerHint` | `styles.css` | Configurador | padrão/selecionado; claro/escuro | texto em `app.js`, cor herdada do rodapé; CSS-04 mantém prova própria |
| `.admin-field` | `admin.css`, `ui-theme.css` | Admin | foco, bloqueado, validação; tema | campos V5; relação de fonte apenas, runtime Identity segue desconhecido |
| `.ui-theme-toggle` | `ui-theme.css` | os oito shells | claro/escuro; foco | `ui-theme.js`; ordem de carga já fixada acima |

## Atualização exata de fontes — 2026-12-02

O readback pós-#791 confirma Product `main@7ed8afca` e `development@ce7e435` (árvore `f998b1dc`), Design System `main@9613116` e Plano v0.9 blob `59bb530b`. As dez folhas CSS e os oito shells foram lidos diretamente nos refs atuais. As folhas têm os mesmos hashes registrados; o diff entre o pin CSS anterior (`4ee626b`) e `ce7e435` contém documentação/registros e o próprio workflow CSS-00, sem mudança em `app/`. Portanto o baseline usa refs atuais e hashes de fonte exatos, sem depender de capturas antigas.



## Mapeamento de seletores para os candidatos CSS-03/CSS-04

| Candidato | Folha e rota | Elemento / estado | Observação |
|---|---|---|---|
| `.module-number` | `styles.css` + override em `ui-theme.css`; Configurador | Criado por `app/app.js` (main blob `ab562033175a6b7aa7cd9868e610655297ad5447`, linha 678; development blob `0d363f1e3d5e0dbb7cb57d1f439171ab89fa334d`, linha 713). Estado repetido por módulo; tema claro tem override explícito. | A regra clara existe nos dois destinos: fundo `rgb(34 33 31 / 8%)`, texto `var(--text)`. Sua presença não comprova contraste final no fundo renderizado nem aprovação visual/runtime. |
| `#viewerHint` | `styles.css`; Configurador | `app/config/index.html` (main blob `981b1be97ce6086ce97f63642b8e3c1f07bfcf19`, linha 102; development blob `612db51043e915bf22bd6522fd9940c245071b24`, linha 108). O texto muda conforme seleção em `app/app.js`. | Não há regra direta por ID. O parágrafo herda `color: var(--muted)` de `.viewer-card__footer`; composição e contraste efetivos dependem do tema e do restante da cascata. |
| Geometria de cena compartilhada | `scene-component.css`; Viewer e Configurador em development | Camadas, grupos de camadas, imagens, acabamentos e hotspots. | A aplicação depende de DOM criado por JavaScript; o CSS comum declara geometria, não uma pele visual global. |

## CSS dinâmico e limites da leitura estática

- `app/core/stone.js` (blob `bbe9531e2d5371f4c9cdfc7631a75a86391e26c5`, idêntico nas duas branches) cria uma folha `<style>` em runtime para a camada de cena/máscara e sua pilha.
- `app/app.js`, `app/core/scene-component.js` e `app/viewer/viewer.js` atribuem propriedades inline para amostras de acabamento, máscaras, geometria e contagem de vistas. Isso não constitui uma folha CSS carregada adicional.
- Os HTML de Config, Access e Manage têm blocos `<style>` locais, registrados na ordem acima.
- A captura CSSOM local atual registra quatro larguras × dois temas no Configurador normal, com payload sintético válido derivado dos defaults locais. O detalhe está em `css-00-runtime-cssom-2026-12-02.json`. Ela não aciona a mini-cena móvel transparente; Admin/Access que exigem Identity e Config que exige token permanecem **UNKNOWN**. Nenhuma sessão autenticada ou comportamento hospedado foi presumido.

## Snapshots anteriores e validação

Os snapshots CSS-00 de 2026-11-26 e 2026-11-29 continuam preservados como histórico, mas seus SHAs de Product/Design System não fundamentam decisões sobre os pins desta baseline. Não foram apagados.

BT-00 aplicado aqui: leitura das árvores recursivas, classificação dos CSS alcançados pelos imports dos oito shells, conferência da ordem, comparação dos blobs e leitura dos pontos de injeção/seletores. A captura CSSOM local é um complemento de fixture, não um Preview. O plano não exige Preview para essa auditoria.

## Captura CSSOM local em development

- Fonte fixada em Product `development@485e78c38eaff6a316b1f0c0cdb478c4ab3ef59f`; a árvore recursiva confirma os mesmos blobs de `app/ui-theme.css`, HTML, CSS e JavaScript do Configurador usados pela captura. O checkout aplica conversão de fim de linha: o hash dos bytes crus difere do blob canônico do Git, registrado separadamente no JSON de evidência.
- Chromium headless local, rota `/config/`, fixture sintética dos defaults versionados. Foram capturados 320, 390, 768 e 1366 px em tema claro e escuro (8 estados). Cada estado carregou 7 módulos e 4 opções de puxador; o scanner encontrou zero falhas de contraste calculado e 16 ocorrências incertas por estado, exceto 17 a 768 px. Todas as incertezas foram sinalizadas por ancestral com `backdrop-filter`; isso impede concluir contraste pintado nessas regiões.
- No estado normal, `#viewerHint` fica sobre fundo opaco: 5,22:1 no claro (`rgb(112, 108, 102)` sobre branco) e 4,88:1 no escuro. O valor não cobre a mini-cena móvel transparente. Os sete `.module-number` mediram 13,02:1 no claro e 8,10:1 no escuro em todas as larguras testadas.
- A evidência inclui limites: fixture local não representa ambiente hospedado; Config com token e Admin/Access autenticados seguem **UNKNOWN**; o scanner pode repetir pai/filhos e não equivale a quantidade de IDs históricos.

**Estado:** CSS-00 **done** para o baseline estático e mapeamento de consumidores. Foram fixados os refs atuais, todas as folhas co-carregadas, a ordem por shell, imports, CSS dinâmico, fontes copiadas pelo build, diffs por blob, atribuições semânticas, matriz de seletores e limites de acesso. A mini-cena transparente, Admin/Access autenticados, Config com token e os 98 pares de pintura são obrigações distintas de CSS-01/CSS-03/CSS-04/CSS-05 e permanecem nos respectivos gates; não são apresentados como prova deste baseline. O resultado não aprova mudança visual para `main`.
