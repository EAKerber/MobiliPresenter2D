# CSS-00 — Baseline CSS efetivamente carregado (2026-12-02)

## Escopo e pins

Leitura estática da árvore Git e dos arquivos-fonte. Este relatório substitui pins antigos para novas decisões; os artefatos anteriores permanecem históricos.

| Origem | Commit | Árvore / blob |
|---|---|---|
| Product `main` | `7ed8afca55270793ba2e1efc1e29226c86624706` | árvore `7049a004ec119c089741e5aae05685009ff49738` |
| Product `development` | `a725e61c8e97b82737249c696d2687574b9a9978` | árvore `d0a6d11b5699de6064da8afbf068ef29df7cc2ab` |
| Design System `main` | `9613116b85c6db560659bc3c396c3e6c0ac7a76c` | árvore `f7939a9e5fcc19f813060a45e9e6e7a2276ff83c` |
| Plano Diretor v0.9 | Design System `main` | blob `59bb530b14172eb9772b9f89bb62272173f4381c` |
| Registro do plano | Product `development` | blob `ac127c447f609d46f94f6de78c924a0639a70169` |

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
- `ui-theme.css` tem hashes diferentes, mas o texto de regras é o mesmo: development contém apenas uma linha em branco final adicional. Isso é diferença de formatação, sem delta de regra identificado.
- O relatório usa os SHAs das árvores por arquivo; as estatísticas de comparação de commits não são usadas para contrariar um blob idêntico.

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
- CSSOM atual, elementos gerados em cada estado, cascata de fundos compostos e valores computados ainda não foram capturados. Estados Admin/Access que exigem Identity e Config que exige token permanecem **UNKNOWN**; este relatório não usa sessão autenticada nem presume o comportamento hospedado.

## Snapshots anteriores e validação

Os snapshots CSS-00 de 2026-11-26 e 2026-11-29 continuam preservados como histórico, mas seus SHAs de Product/Design System não fundamentam decisões sobre os pins desta baseline. Não foram apagados.

BT-00 aplicado aqui: leitura das árvores recursivas, classificação dos CSS alcançados pelos imports dos oito shells, conferência da ordem, comparação dos blobs e leitura dos pontos de injeção/seletores. O plano não exige Preview para essa auditoria.

**Estado:** CSS-00 permanece **partial**. Esta fotografia reduz a obsolescência da baseline e orienta CSS-01; não fecha a matriz semântica completa nem as lacunas CSSOM, DOM dinâmico e estados protegidos. A próxima ação é reclassificar as ocorrências históricas preservadas contra estes pins e escolher CSS-03/04 apenas após a prova runtime necessária.
