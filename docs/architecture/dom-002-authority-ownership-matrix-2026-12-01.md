# DOM-002 — matriz de propriedade e fronteiras do Viewer

**Base de código herdada:** Product `development@55de5c76594723e5f904532ed8a968de6c258cc6`; Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`; plano v0.9 blob `59bb530b14172eb9772b9f89bb62272173f4381c`. **Extensão candidata:** PR #767, head `6fb713843aa7e65b76cfa12aae1ab34d6bb27014`.

Esta é uma reconciliação delimitada para DOM-002. O mapa do Admin citado adiante foi criado contra refs anteriores e continua útil para localizar controles, mas não é tratado aqui como prova atual de cada controle.

## Matriz de propriedade

| Classe | Dono e forma | Persistência | Projeção/consumidor | Evidência na árvore revisada |
|---|---|---|---|---|
| Autoria administrativa | Documento V5 validado: hierarquia `stages/groups/sections`, conteúdo de `objects`, materiais/acabamentos, dependências/eventos, `initialState`, dimensões e preços tipados. O Admin edita um modelo local separado da leitura publicada. | Somente no fluxo explícito de salvar V5 após validação e conferência da revisão lida. A gravação é seguida por nova leitura. | Core V5 valida, normaliza e faz upgrade; Admin renderiza os controles. | `app/core/administration-v5.js`; mapa de formulário DOM-001, com pin antigo: `docs/architecture/dom-001-admin-v5-form-field-map-2026-11-26.md`. |
| Estado inicial authored | `initialState` define visibilidade inicial do Configurador e do Viewer, serviços, acabamento/cabo/pacote padrão, conforme o campo. `viewerEntities` tem precedência; `entities` é fallback de compatibilidade. | Persistido como parte do V5. | Core de configuração valida/defaulta os dados; projeção pública usa somente os valores necessários ao Viewer. | `app/core/configuration.js`; `app/core/state.js`; `app/core/public-module-projection.js`. |
| Publicação | DTO público com allowlist de módulos e campos editoriais, visibilidades do Viewer, acabamento inicial e acabamentos autorizados. A publicação de preço é um opt-in separado. | Derivada do documento publicado; o DTO não é uma segunda fonte de gravação. | Consumido e validado por `app/viewer/public-data.js` e pelos adaptadores do Viewer. O down-projection legado não autoriza preço. | `app/core/public-module-projection.js`; `app/viewer/public-data.js`; testes de projeção pública. |
| Estado transitório do Configurador | A página inicializa um `ViewerState2D` em memória e altera visibilidade, escolhas e seleção durante a interação. Os defaults vêm da configuração lida; a revisão da rota não encontrou uma gravação dessas escolhas da sessão. | Estado em memória da página, distinto do salvamento explícito do Admin. | Core aplica as transições e a UI consome o estado corrente. | `app/app.js`; `app/core/state.js`; `app/core/configuration.js`. |
| Estado transitório do Viewer | Seleção corrente de módulo e acabamento, visibilidade resolvida e snapshot da sessão. O adaptador constrói estado interno a partir da projeção pública e altera esse estado ao selecionar módulo ou acabamento. | Somente em memória nesta fronteira. O adaptador público não expõe `save`, `persist` ou `publish`. | `app/viewer/scene-adapters.js` renderiza a projeção e publica snapshots para seus assinantes. | `app/viewer/scene-adapters.js`; `app/viewer/scene-adapters.test.mjs`. |
| Valores calculados | Visibilidade efetiva, IDs visíveis e projeções de compatibilidade são resultados de Core/contratos e dos dados publicados. | Não são armazenados como uma autoridade independente pelo adaptador do Viewer. | Renderers recebem resultado derivado. | `app/core/state.js`, `app/core/configuration.js`, `app/core/public-module-projection.js`. |
| Compatibilidade de renderização | A projeção V5→legado e a projeção pública 0.2→Viewer legado retiram campos que o consumidor antigo não entende; a segunda não habilita preço. | Derivadas e descartáveis; não regravam a fonte V5. | Renderers legados e páginas Viewer compatíveis. | `projectToLegacy` em `app/core/administration-v5.js`; `forLegacyViewer` em `app/core/public-module-projection.js`. |

## Julgamento das fronteiras

- A estrutura administrativa completa não é injetada no adaptador de apresentação: o Viewer recebe módulos públicos e um subconjunto de estado publicado.
- `viewerEntities` e `entities` representam visibilidades distintas quando ambos existem; o alias antigo `entities` é fallback de compatibilidade, não outro campo de edição concorrente.
- Seleção e acabamento do Viewer são mutáveis durante a sessão, mas a entrada pública permanece intacta e não há caminho de gravação no contrato do adaptador. O teste de fronteira acrescentado verifica isso por seleção, troca de acabamento e ausência de métodos de escrita.
- O mapa anterior também separa rascunho, aba, paginação, objeto selecionado e previews dos campos V5 persistidos. Como seu pin é anterior, os detalhes do formulário ainda dependem do fechamento do DOM-001.
- A duplicação interna entre o `selectedId` fechado no adaptador e `sceneState.selectedEntityId` é sincronizada no fluxo revisado; não foi encontrada como fonte paralela persistida. Não foi alterada nesta fatia.

## Evidência adicional: sessão transitória do Configurador

No head exato da PR #767 (`6fb713843aa7e65b76cfa12aae1ab34d6bb27014`), o Stone browser run #46775496301 passou em fixture V5 loopback validada e o Development test impact run #46775496215 passou nos jobs `inventory` e `plan`. O browser confirma que escolhas de módulo, acabamento e serviço não enviam mutações aos endpoints de configuração e que uma sessão nova retorna aos defaults V5 validados sem escrita. Artefato Stone #15554777217 (`sha256:076e97757948ecb082c193d396ffe07f669680af13965d8069dd172e07b968da`). Esta prova está no candidato à integração em `development`.

## Limites e próximo passo

O DoD de DOM-002 pede que novas implementações de apresentação usem uma projeção adequada sem conhecer ou modificar o documento administrativo completo. O código revisado e o teste novo sustentam essa fronteira para o Viewer. Isso **não fecha DOM-002**: DOM-001 continua parcial, a matriz integral de todos os controles Admin e compatibilidades ainda precisa ser reconciliada contra a árvore atual, e as provas locais do Viewer e do Configurador não provam persistência hospedada, Identity, Blob, autorização real ou comportamento de produção.

Próximo recorte: integrar o candidato #767 após os gates aprovados e confirmar o readback; depois reconciliar consumidores remanescentes e as fronteiras hospedadas. Manter DOM-001/DOM-002 parciais sem ampliar o esquema V5.

## Fronteira compartilhada de dependências

O Core resolve os requisitos diretos de uma entidade pela união ordenada dos requisitos da cena e das regras V5, removendo duplicatas. O Configurador usa o mesmo contrato nas ações de inclusão e remoção e na apresentação dos impedimentos. A resolução de visibilidade e as transições continuam no Core.

O teste do Core verifica ordem, deduplicação, isolamento entre entidades e ausência de mutação da entrada. Os testes existentes de eventos e visibilidade continuam cobrindo as transições. A revisão permanece parcial para as demais fronteiras e consumidores.

A normalização V3 preserva agora os campos específicos de eventos tipados. Os testes verificam dimensão e ativação antes e depois da normalização e na projeção Buyer. A correção mantém o formato legado de profundidade e não altera o schema V5.

## Eventos de dimensão e apresentação

O Core resolve os eventos ativos sobre as dimensões nominais e geométricas, preservando os dados de entrada. O Configurador formata o resultado efetivo e apresenta a explicação do ajuste. O teste de navegador usa uma configuração sintética para conferir a medida e a explicação exibidas. O teste do Core cobre eventos ativos, inativos e a profundidade legada.
