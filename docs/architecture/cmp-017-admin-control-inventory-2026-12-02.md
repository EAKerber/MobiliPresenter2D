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

`data-handle-availability` já comunica a política, impede desativar o último puxador disponível e tem cobertura de alteração em rascunho. Ainda não foi provado salvar e reler essa disponibilidade específica. CMP-017 permanece parcial até validar esse round-trip ou justificar sua exclusão com evidência.

A suíte compara alguns estados e cores em DOM/CSS; não foi feita uma comparação visual de screenshot para cada primitive. Nenhuma alteração visual foi proposta neste recorte, pois as classes atuais correspondem às famílias acima. Acessibilidade hospedada, comportamento de produção e estado de `main` permanecem fora desta evidência.

## Atualização validada na PR #774

- Teste Admin V5 atualizado: `tests/admin-v5-save-browser.cjs` blob `03aa214d3b50dfc575a3e95566ef646a6437aff3`.
- Head exato `e291ab7c96c2fc877c467648b52932d0330991e6`: o gate Admin browser `46792738119` passou e emitiu `M2D_ADMIN_INITIAL_STATE_KEYBOARD` com `Space` para Configurador, Viewer e serviço.
- O mesmo gate também passou no round-trip V5 do estado inicial, mantendo os três campos independentes. Plan e inventory passaram no run `46792738140` no mesmo head.
- A lacuna `data-handle-availability` permanece aberta: os limites e o rascunho têm cobertura, mas ainda falta provar salvar e reler essa disponibilidade.
