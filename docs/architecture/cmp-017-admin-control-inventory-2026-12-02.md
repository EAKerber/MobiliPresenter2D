# CMP-017 — Inventário de controles do Admin

## Escopo e fontes

Revisão do procedimento CMP-017 do plano v0.9 (Design System blob `59bb530b14172eb9772b9f89bb62272173f4381c`, seção iniciada na linha 4330) contra Product `development@e2e8a11968b4787712d670ca09600efa1b5fd103`.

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
- Head exato `e291ab7c96c2fc877c467648b52932d0330991e6`: o gate Admin browser `46792738119` passou e emitiu `M2D_ADMIN_INITIAL_STATE_KEYBOARD` com `Space` para Configurador, Viewer e serviço.
- O mesmo gate também passou no round-trip V5 do estado inicial, mantendo os três campos independentes. Plan e inventory passaram no run `46792738140` no mesmo head.
## Atualização validada na PR #775

- Teste atualizado: `tests/admin-v5-save-browser.cjs` blob `a57b08f255eac1e5c9eec887cd64f046b2494606`.
- No head exato `9c2b1b2aa729764402698c3dff9b317e16b65c57`, o gate Admin browser run `46795213884` passou e emitiu `M2D_ADMIN_HANDLE_AVAILABILITY_ROUNDTRIP` com transições `[true,false,true]`, Save explícito, documento V5 completo, reload, associação de materiais preservada e seleção inicial inalterada.
- Plan e inventory passaram no run `46795213870` no mesmo head.
- O teste cobre esta persistência específica. CMP-017 permanece parcial enquanto os demais controles, exceções do procedimento e critérios de encerramento não forem reconciliados.
