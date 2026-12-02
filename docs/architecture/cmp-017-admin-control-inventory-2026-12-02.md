# CMP-017 — Inventário de controles do Admin

## Escopo e fontes

Revisão do procedimento CMP-017 do plano v0.9 (Design System blob `59bb530b14172eb9772b9f89bb62272173f4381c`, seção iniciada na linha 4330) contra Product `development@07dbc61e6db9d31728801599f5a34626c6f6704d`.

Fontes Product lidas nessa revisão:

- `app/admin/admin.js` — `daf18af367d98bd435a9d882d848311cf2866efb`
- `app/admin/admin.css` — `a0649f7c42071200f83617592251e4698951245a`
- `app/core/administration-v5.js` — `fce8319c7ed56d6e0e7e525742275aa2f0e25a32`
- `tests/admin-hierarchy-browser.cjs` — `c15a989d3283967e3d42db5a79edae3e5e5b3cb7`
- `tests/admin-v5-save-browser.cjs` antes do complemento de teclado — `0bc79acad120e046fcb74c500be673337cca7d2b`

O inventário descreve contratos de desenvolvimento. Não autoriza promoção a `main` nem afirma prova hospedada.

## Famílias de controle

| Família | Estado de domínio | Apresentação e acessibilidade | Validação e persistência existentes |
| --- | --- | --- | --- |
| Visibilidade inicial no Configurador | `initialState.entities[id]` | Checkbox nativo; `.initial-state-option`; nome acessível descreve item e Configurador | V5 valida a entidade. `M2D_ADMIN_INITIAL_STATE_ROUNDTRIP` salva o estado junto a outros campos, compara o documento e relê após recarga. Este PR acrescenta interação por Espaço. |
| Visibilidade inicial no Viewer | `initialState.viewerEntities[id]` | Mesmo primitive visual dos estados iniciais; nome acessível cita Viewer | Round-trip V5 prova independência em relação à visibilidade do Configurador; o estado não concede publicação de preço. |
| Serviço selecionado inicialmente | `initialState.services[]` | Mesmo primitive visual dos estados iniciais; texto/nome acessível dizem “ativo inicialmente” | Round-trip V5 prova persistência e que serviço não é entidade nem módulo. Este PR acrescenta interação por Espaço. |
| Disponibilidade de etapa | `stage.enabled` | Checkbox nativo apresentado como `.switch`; texto Ativa/Inativa e nome “Ativar etapa …” | Etapas obrigatórias e vazias ficam desabilitadas com motivo associado. `M2D_ADMIN_STAGE_AVAILABILITY_ROUNDTRIP` cobre ativar, desativar, salvar e reler sem alterar seleção inicial de serviços. |
| Disponibilidade de acabamento | `finishes[].enabled`, com `scope` e `moduleIds` separados | `.switch`, com texto de disponibilidade | Protege a última escolha global e a última associação local, apresenta motivo e reconcilia a escolha inicial. O teste de V5 salva e relê alteração de escopo/associação; disponibilidade é verificada separadamente. |
| Publicação do preço base no Viewer | `viewerPricePublication.enabled` | Controle próprio `.pricing-publication-switch`, explicação de política e nome acessível | Booleano opcional V5, ligado por padrão em OFF e salvo apenas por ação explícita. Os round-trips ON e OFF com Espaço preservam regras de preço e estados iniciais. |
| Associações de materiais, puxadores e módulos | `materialGroups[].materialIds`, `handleProducts[].materialIds`, `finishes[].moduleIds` | Seletores de associação `.multi-picker`/lista de materiais | Restrições de associação não significam habilitação ou visibilidade; a suíte V5 salva e relê o ciclo do material e suas referências. |

## Julgamento de equivalência

- Os três estados iniciais reutilizam `.initial-state-option` porque compartilham o mesmo tipo de preferência e contrato de interação. Seus dados continuam separados.
- Etapa e acabamento usam `.switch` porque compartilham a apresentação de disponibilidade. Suas regras e validadores permanecem específicos.
- Publicação de preço mantém controle próprio por representar uma autorização pública explícita.
- Associação usa controles de seleção, não os controles de disponibilidade.
- Não há motivo sustentado para fundir modelos, validadores ou persistência. A diferença entre checkboxes visualmente semelhantes é intencional quando os estados de domínio diferem.

## Pendência localizada

`data-handle-availability` agora tem round-trip comprovado na PR #775: um puxador disponível, diferente da seleção inicial, é desativado e reativado como rascunho, salvo explicitamente e relido após recarga. O documento V5 completo confirma que mudam apenas a elegibilidade pública e a revisão; `handleProducts[].materialIds` e `initialState.handleId` permanecem independentes. Isso fecha esta lacuna localizada, mas CMP-017 continua parcial até a auditoria do restante do procedimento.

A suíte compara alguns estados e cores em DOM/CSS; não foi feita uma comparação visual de screenshot para cada primitive. Nenhuma alteração visual foi proposta neste recorte, pois as classes atuais correspondem às famílias acima. Acessibilidade hospedada, comportamento de produção e estado de `main` permanecem fora desta evidência.

## Atualização validada na PR #774

- Teste Admin V5 atualizado: `tests/admin-v5-save-browser.cjs` blob `03aa214d3b50dfc575a3e95566ef646a6437aff3`.
- Head exato `d775c28f250de1d23ecd2c56fb8730325b64996f`: o gate Admin browser `46793085539` passou e emitiu `M2D_ADMIN_INITIAL_STATE_KEYBOARD` com `Space` para Configurador, Viewer e serviço.
- O mesmo gate também passou no round-trip V5 do estado inicial, mantendo os três campos independentes. Plan e inventory passaram no run `46793085386` no mesmo head.
## Atualização validada na PR #775

- Teste atualizado: `tests/admin-v5-save-browser.cjs` blob `a57b08f255eac1e5c9eec887cd64f046b2494606`.
- No head exato `3e9b0ce1560833fa1057e17da4051b57d8f55d76`, o gate Admin browser run `46795723932` passou e emitiu `M2D_ADMIN_HANDLE_AVAILABILITY_ROUNDTRIP` com transições `[true,false,true]`, Save explícito, documento V5 completo, reload, associação de materiais preservada e seleção inicial inalterada.
- Plan e inventory passaram no run `46795723868` no mesmo head.
- O teste cobre esta persistência específica. CMP-017 permanece parcial enquanto os demais controles, exceções do procedimento e critérios de encerramento não forem reconciliados.

## Inventário semântico integral de CMP-017

Leitura do procedimento v0.9 contra Product development@07dbc61e6db9d31728801599f5a34626c6f6704d. O admin.js, CSS, contrato V5 e suítes mantêm os blobs pinados acima. O inventário separa os controles visíveis do Admin dos contratos que editam; atribuir outro ID é uma fronteira, não uma declaração de exclusão.

| Área | Família de controles | Limite semântico e contrato relacionado |
| --- | --- | --- |
| Inicialização da configuração | Visibilidade no Configurador (data-initial-configurator-entity), visibilidade inicial no Viewer (data-initial-viewer-entity), serviços selecionados (data-initial-service) e seleções comerciais iniciais de acabamento, puxador e pedra (data-initial-finish, data-initial-handle, data-initial-stone) | CMP-017 diferencia as preferências; campos/defaults pertencem ao V5/DOM-001/002/009; preço decorrente, quando aplicável, a DOM-008. |
| Fluxo e elegibilidade | Disponibilidade de etapa (data-stage-enabled); disponibilidade global/local e associação de acabamento (data-finish-enabled, data-finish-scope, data-finish-module); elegibilidade pública de puxador (data-handle-availability) | Disponibilidade, associação e visibilidade pública permanecem campos distintos; fluxo/autoria V5 se relacionam a DOM-006/009. |
| Associação | Seleção de material por grupo/target (data-material-target, data-target-material) | Associação não equivale a disponibilidade, estado inicial ou publicação; contrato V5 em DOM-001/009. Cena/hotspots entram em CMP-014/ARC-11 quando houver esse consumidor. |
| Autorização de preço | Publicação explícita do preço-base (data-viewer-base-price-publication) | Não é preferência nem regra monetária. DOM-010/TST-011 tratam o limite público; DOM-008/DOM-014 mantêm regra tipada e cálculo. |
| Dados de objeto e assets | Título, descrição, benefícios, componentes, requisitos, dimensões e seleção de assets (data-object-*, data-module-dimension, data-dimension-axis, data-asset-object-id) | CMP-017 registra superfície e estado acessível; autoria/projeção V5 se relaciona a DOM-001/002/009; texto fixo a LOC-005/006; proveniência de assets a TST-018. |
| Estrutura hierárquica | Rótulos e componentes de etapa/grupo/seção, posição, ordem, remoção, divisão e mescla (data-stage-*, data-group-*, data-section-*, data-place-*, data-move-*, data-remove-*, data-split-*, data-merge-*) | Affordance/label são superfície de Admin; estrutura/ordem ficam em DOM-006/009. Não compartilhar regra de domínio por semelhança visual. |
| Materiais e regras | Definição de material/grupo (data-material-*), dependências/eventos (data-dependency-*, data-event-*) e regras de preço (data-price-*) | DOM-001/002/006/008/009/014 são contratos relacionados conforme o caminho. CMP-017 não absorve schema, validação, autoria, cálculo ou execução dessas regras. |
| Shell, acesso e publicação | Abas/navegação (data-admin-tab, data-object-tab), recuperação/revelação de senha, salvar/publicar e feedback | Superfícies do Admin ficam registradas; auth/publicação/lifecycle/feedback continuam nos contratos próprios (DOM-004/009/TST-009, CMP-010 e IDs relacionados). CMP-017 não redefine permissões nem persistência. |

### Disposição de equivalência visual

No código atual, .switch já compartilha estilo de disponibilidade entre etapas e acabamentos; .initial-state-option representa estados iniciais; .pricing-publication-switch mantém a permissão pública explícita; seletores de associação continuam próprios. A semelhança entre elementos nativos não torna seus estados intercambiáveis. Não proponho uma primitiva genérica adicional: preservar as classes compartilhadas quando a apresentação corresponde e manter campos, validadores e persistência separados. O mesmo accent nos temas claro/escuro está comprovado apenas nos pares auditados; isso não é aprovação visual global.

### Auditoria dos 22 passos do procedimento

Resultado limitado às famílias e casos de teste pinados; “coberto” não fecha CMP-017 inteiro.

| Passos | Estado | Limite remanescente |
| --- | --- | --- |
| 1, 3, 6, 7, 11, 12 | Coberto | Famílias inventariadas; domínios independentes; disposição de reutilização visual registrada. |
| 5, 14–18, 20–21 | Coberto nas famílias testadas | Save explícito, V5, teclado/labels, ativação e readback têm recibos por família em #773–#775; não extrapolar a outros campos. |
| 8, 19 | Coberto nos bloqueios testados | Motivos acessíveis existem para regras verificadas de etapa/acabamento; não é auditoria de todo estado desabilitado. |
| 2, 4, 9, 10, 13, 22 | Parcial | Falta cruzar, por família e área, todos os nomes acessíveis, validadores, feedbacks de erro, estilos e exceções. CMP-017 permanece parcial até fechar esse mapa. |

## Atualização de PR #773

- Head exato 10a3d13f5691f7aaa36b1e1307dcec36444f6d84: Admin browser run 46791476427 passou com round-trip de disponibilidade de etapa nas duas direções e revogação explícita da permissão de preço no Viewer por Espaço; Plan e inventory run 46791476407 passaram no mesmo head.
- Test source tests/admin-v5-save-browser.cjs blob 0bc79acad120e046fcb74c500be673337cca7d2b.