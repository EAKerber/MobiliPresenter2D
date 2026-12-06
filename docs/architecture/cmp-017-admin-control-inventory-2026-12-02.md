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
| Associações de materiais, puxadores e módulos | `materialGroups[].materialIds`, `handleProducts[].materialIds`, `finishes[].moduleIds` | Seletores de associação `.multi-picker`/lista de materiais; o nome acessível de uma opção de material é consultado por papel e rótulo visível no gate #873 | Restrições de associação não significam habilitação ou visibilidade. O bloqueio da última associação é exercitado no gate de hierarquia; o ciclo V5 de associação continua coberto pelo gate de Save/readback. A cobertura é amostral, não prova todos os seletores. |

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
| Dados de objeto e assets | Título, descrição, benefícios, componentes, requisitos, dimensões e seleção de assets (data-object-*, data-module-dimension, data-dimension-axis, data-asset-object-id) | CMP-017 registra superfície e estado acessível; os cinco campos de conteúdo têm nomes consultados por papel e rótulo no gate #875, enquanto autoria/projeção V5 se relaciona a DOM-001/002/009; texto fixo a LOC-005/006; proveniência de assets a TST-018. |
| Estrutura hierárquica | Rótulos e componentes de etapa/grupo/seção, posição, ordem, remoção, divisão e mescla (data-stage-*, data-group-*, data-section-*, data-place-*, data-move-*, data-remove-*, data-split-*, data-merge-*) | Além dos testes de estrutura, a fronteira de 12 etapas verifica rejeição da 13ª, quantidade preservada, mensagem `data-kind=error` e ausência de gravação; sem compartilhar regra de domínio por semelhança visual. Estrutura/ordem ficam em DOM-006/009. |
| Materiais e regras | Definição de material/grupo (data-material-*), dependências/eventos (data-dependency-*, data-event-*) e regras de preço (data-price-*) | DOM-001/002/006/008/009/014 são contratos relacionados conforme o caminho. CMP-017 não absorve schema, validação, autoria, cálculo ou execução dessas regras. |
| Shell, acesso e publicação | Abas/navegação (data-admin-tab, data-object-tab), recuperação/revelação de senha, salvar/publicar e feedback | O feedback global tem `aria-live=polite` protegido por teste; a falha 503 de carregamento é consultada por papel `alert` com mensagem e retry. Auth/publicação/lifecycle continuam nos contratos próprios (DOM-004/009/TST-009, CMP-010 e IDs relacionados). CMP-017 não redefine permissões nem persistência. |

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

## Reconciliação dos seis passos residuais

Leitura no Product `development@78a4b64f7652548c4f2cf077ee7cb5d50831d4e9`. Esta matriz cruza os passos 2 (nomes acessíveis), 4 (validador), 9 (feedback de erro), 10 (estilo reutilizável), 13 (preservação da regra específica) e 22 (exceções). “Verificado” significa que existe asserção na família citada; leitura de fonte isolada permanece “parcial” e não substitui o gate.

| Família e fonte | 2 · Nome acessível | 4 / 13 · Validação e regra preservada | 9 · Erro / recuperação | 10 · Estilo | 22 · Exceção e limite |
| --- | --- | --- | --- | --- | --- |
| Estado inicial de Configurador, Viewer e serviços; estado inicial comercial | **Verificado** para entidade do Configurador, entidade do Viewer e serviço; rótulo inclui item e finalidade. Os três nomes são assertados no browser Admin. PR #899 também localiza como comboboxes, por nomes exatos do catálogo, as seleções iniciais de cor, pedra e puxador; amostra limitada ao card testado. | **Verificado em parte**: os três campos mantêm domínios independentes no V5, com Save/readback e Space. A reconciliação de uma escolha comercial invalidada foi exercitada; não há round-trip individual para cada preferência comercial neste recibo. | **Parcial**: estado inválido é reconciliado; cobertura não demonstra cada mensagem de falha do campo. | `.initial-state-option` compartilhado somente entre preferências iniciais; CSS não foi aprovado por screenshot em cada contexto. | Visibilidade do Viewer não autoriza preço; serviço não é entidade; preferências de acabamento/puxador/pedra continuam campos próprios. |
| Disponibilidade de etapa, acabamento e puxador | **Verificado em parte**: etapa/acabamento expõem o alvo e motivo de bloqueio; disponibilidade de puxador tem ciclo de persistência independente. | **Verificado para regras enumeradas**: etapas obrigatórias/vazias, última escolha global/local e pelo menos um puxador disponível não podem ser removidos. Save/readback de etapa, acabamento e puxador foi coberto em PRs #772–#775. | **Parcial**: fonte usa mensagens específicas de validação e a suíte verifica bloqueio/readback de famílias escolhidas; não há recibo de cada mensagem sob todos os contextos. | `.switch` compartilha apresentação entre etapa e acabamento; regra de domínio permanece em validadores próprios. | Disponibilidade pública, estado inicial e associação de materiais não são intercambiáveis. Seleções iniciais são reconciliadas quando uma opção deixa de ser elegível. |
| Associação de materiais e alvos | **Verificado por amostra em cinco caminhos**: o browser confirma o nome acessível em material→destinos (`data-material-target`), opção de frente (`.multi-picker`), disponibilidade de materiais para pedra e puxador e associação acabamento→módulo. O rótulo visível é o nome obtido pelo papel `checkbox` em cada amostra; os demais pickers/opções continuam sem censo integral. | **Verificado em parte**: preservar ao menos um material e separar associação por alvo. Testes conferem bloqueio, estado e persistência amostrados. | **Verificado para mínimo de material**: a suíte verifica a mensagem catalogada e ausência de escrita inválida; outros erros seguem sem recibo completo. | `.multi-picker`/`.material-targets` próprios; checkbox nativo não transforma associação em disponibilidade. | A associação não torna material visível, selecionado inicialmente ou publicado. Motivos de “sem cor” são ligados ao controle desabilitado. |
| Publicação de preço base e valores tipados | **Verificado**: nome acessível e texto de política; descrição está ligada por `aria-describedby`. PR #902 localiza a permissão por papel checkbox e nome exato do catálogo no V5 habilitado e no esquema legado desabilitado; nenhum `switch` com esse nome é exposto. | **Verificado para permissão**: o booleano fica draft-only até Save; ON e OFF sobreviveram ao reload no Admin da prévia #634. Este recibo prova apenas persistência no armazenamento escopado ao deploy, não consumo pelo Viewer/API pública. PR #899 verifica vazio, negativo, acima do limite e precisão de percentual fora de basis point sem PUT e com recuperação; permanece parcial para os demais campos e regras. | **Parcial**: PR #899 verifica mensagem catalogada, aria-invalid/aria-describedby, bloqueio de PUT e recuperação para vazio, negativo, acima do limite e stepMismatch de percentual. Conflitos, bloqueio de publicação e mensagens por campo fora desses casos seguem sem catálogo exaustivo. | `.pricing-publication-switch` separado da disponibilidade e dos campos monetários. Não há comparação visual por screenshot deste controle. | Nenhum efeito público até ação explícita de publicação; não mostrar custo, margem ou dado de fornecedor. O ciclo #634 em versão 21→22→23 não alterou Production. |
| Objeto, módulo, dimensão, asset e hierarquia | **Verificado em parte**: cada eixo de dimensão nominal (`width`, `height`, `depth`) tem `aria-label` e é descoberto como spinbutton pelo nome acessível no gate Admin (#871). No head exato da PR #899, as três seleções de assets são descobertas como comboboxes por nome acessível exato nos estados habilitado e desabilitado; outros campos de objeto e hierarquia continuam sem auditoria completa. | **Verificado para dimensões**: `min=1`, `max=5000`, `step=0.1`; o gate testa abaixo do mínimo, acima do máximo e fração inválida, recupera o último valor válido e não grava. Limite de 12 etapas e regras de hierarquia permanecem cobertos apenas nos casos existentes. | **Verificado para dimensões**: as três entradas inválidas apresentam a mensagem do catálogo em `#saveMessage[data-kind=error]`; erros de rede/conflito e demais combinações seguem sem cobertura completa. | Controles de formulário mantêm classes de área e indicação de foco; nenhuma revisão por screenshot foi feita nesta família. | Etapas obrigatórias e políticas de asset podem impedir edição/remoção e expõem motivo. Regras estruturais continuam em DOM-006/009. |
| Shell, autenticação, Save/Publicar e feedback global | **Parcial**: abas, menu, recuperação, Save e ações de hierarchy têm nomes testados em escopos diferentes. | Contrato de acesso e persistência está em DOM-004/009 e TST-002; CMP-017 não redefine a sessão, o armazenamento ou a publicação. | Mensagens de sucesso, validação, serviço e identidade possuem donos e estados diferentes. A suíte prova caminhos selecionados; não prova todas as falhas hospedadas. | `.message[data-kind]` dá cores distintas de erro/sucesso; isso não torna os conteúdos ou urgências equivalentes. | Sem sessão válida não há edição; autenticação não é regra de negócio. A falha sintética do Identity é prova negativa, não prova de jornada positiva hospedada. |

### Atualização de PR #871 — dimensões nominais

- No head exato `b013b9774ce59b2fff9cbef2157f6ec326385f63`, o gate Admin browser run #448 (47147312377) passou. A nova asserção confirma que largura, altura e profundidade são expostas como spinbuttons com nomes acessíveis.
- No mesmo cenário, valores abaixo do mínimo, acima do máximo e incompatíveis com o passo decimal são rejeitados em cada eixo, restauram o último valor válido e anunciam a mensagem de erro catalogada. A edição fica em rascunho até Save explícito; o documento V5 normalizado é relido após recarga.
- O recibo prova somente esta família e estes caminhos. Não cobre estilos por screenshot, todos os erros de outras áreas, nem fecha CMP-017/DOM-009.

### Atualização da PR #873 — nome acessível na associação de materiais

- No head exato `c9888fb5b93f520b7a67aa45064a45604837b918`, o gate Admin browser run `47151063790` passou. A suíte consulta uma opção do seletor por papel `checkbox` e pelo rótulo visível, provando o nome acessível dessa opção.
- No mesmo run, a suíte de hierarquia manteve a proteção da última associação e a mensagem de validação; a suíte V5 emitiu `M2D_ADMIN_MATERIAL_LIFECYCLE`, comprovando edição em rascunho, Save explícito, igualdade do documento completo, leitura após recarga e remoção das referências de teste.
- Esta amostra não cobre os demais seletores/opções nem fecha CMP-017/DOM-009. A PR #873 foi integrada em `development` no squash `8643e2d5726843ee56959793c4bb519977a835bf`; `main` permaneceu intacta.

### Atualização da PR #875 — nomes acessíveis do conteúdo do objeto

- No head exato `69210f189d49596d0f37f627ee0f8bb21754a117`, o gate Admin browser run `47152635661` passou. O teste encontra título, descrição, benefícios, componentes e requisitos por papel `textbox` e pelo nome do catálogo.
- O cenário existente manteve o ciclo de rascunho, Save nativo V5, igualdade do documento normalizado e leitura após recarga. A navegação responsiva também passou no run `47152635618`.
- Esta prova cobre apenas os nomes desses cinco campos; não define nem testa validação de conteúdo livre. A PR #875 foi squash-integrada em `development` no commit `725f49539f765dc5fef7fef18069286bcd0211fb`; `main` permaneceu intacta.

### Atualização da PR #877 — erro do limite de etapas

- No head exato `51fd753a2a180ea32c5443ff3a32efacd96e1366`, Admin browser run `47154117415` passou. Após criar 12 etapas apenas no modelo local, a tentativa da 13ª manteve a contagem em 12, apresentou a mensagem catalogada com `data-kind=error` e não gravou configuração.
- Plan e inventory passaram no run `47154117602`; a suíte V5 de Save/readback também terminou no job do gate Admin.
- PR #877 foi squash-integrada em `development` no commit `43a164c65da293548376df17aeecc6f899e63aed`; `main` permaneceu intacta. A prova cobre apenas este limite e não conclui CMP-017/DOM-009.

### Atualização da PR #879 — anúncio do feedback global

- No head exato `cf1a210cdd8eb117e63a32e513b0b13325ca1739`, Admin browser run `47155107763` passou. No erro de limite de etapas, a suíte verifica mensagem, `data-kind=error` e `aria-live=polite` em `#saveMessage`.
- Plan/inventory passaram no run `47155107615`; o browser V5 de Save/readback também passou. Isso prova o atributo e a atualização correspondente no DOM, não uma avaliação com leitor de tela.
- PR #879 foi squash-integrada em `development` no commit `4adf9a8aa9ec990a9856cb8c36484e3eb54702d6`; `main` permaneceu intacta. CMP-017 e DOM-009 seguem parciais.

### Atualização da PR #881 — papel acessível do alerta de carregamento

- No head exato `52244b3a4b6b945f0a5ba6f803cb4caf99f7532b`, Admin browser run `47156650218` passou. No caminho 503, o erro de carregamento é visível por papel acessível `alert` e contém o texto catalogado; a ação de retry e a recuperação continuam cobertas.
- Plan/inventory run `47156650181` e o browser V5 de Save/readback passaram. A asserção prova papel/DOM no navegador automatizado, não a experiência de leitor de tela.
- PR #881 foi integrada por squash em `development` no commit `a06eb78cf2f35a629bb08bca7672c4175e43b460`; `main` permaneceu intacta. CMP-017/DOM-009 seguem parciais.

### Fecho desta reconciliação

### Atualização da PR #899 — nomes acessíveis nas associações

- No head exato `5e68049f5e5ca2570b9345196f026182c5e2b9e0`, o Admin hierarchy browser run #512 (`47564404156`) passou. A suíte verifica nomes acessíveis por papel e nome visível exato para opções de associação material→destinos, disponibilidade de materiais para pedra e puxador; os seletores de frentes e associação acabamento→módulo também permanecem cobertos. O artefato `admin-hierarchy-browser-47564404156` foi preservado.
- Esta evidência amplia a amostra de nomes acessíveis, mas não cobre todas as opções, erros e exceções, não equivale a avaliação com tecnologia assistiva e não fecha CMP-017 nem DOM-009.

A matriz cobre documentalmente as seis perguntas do procedimento por família e aponta onde há assert, somente código ou ausência de prova. A reconciliação documental dos passos 2, 4, 9, 10, 13 e 22 fica concluída. A implementação e a validação técnica de CMP-017 permanecem **parciais**: vários nomes, mensagens e exceções ainda não têm cobertura por família; não houve screenshot de cada primitive nem avaliação visual global. Não abrir novo workflow. Se uma família prioritária exigir nova prova, acrescentá-la ao gate Admin existente e registrar o resultado no SHA exato.

O ciclo autenticado #634 já registrado em TST-002 foi ON → Save → reload → OFF → Save → reload no registro de permissão de preço; sua evidência não deve ser repetida nem estendida para afirmar consumo público. DOM-009 continua independente e parcial.


### Atualização das PRs #883 e #884 — navegação por teclado nas abas

- PR #883: no head exato `4f76dc60caf5f58a8e45e761ec8ffc4aa690361b`, o gate Admin hierarchy browser run `47162753809` passou. O tablist principal começa com um único tab stop, navega por setas com wrap, sincroniza foco, seleção e painel, e não grava configuração. ARC-13, build purity e demais gates aplicáveis passaram; Deploy Preview #883 ficou READY. A PR foi integrada em `development` no squash `1c316379a5e3cb944330263ce501a3bf662c3822`; `main` não mudou.
- PR #884: no head exato `ec59259a66e7c306bb2f65eefcd8d4e77cfee3a0`, Admin hierarchy browser run `47164316381` passou. A navegação das abas aninhadas Conteúdo / Imagens e máscaras verifica tab stop inicial, setas, wrap nos dois sentidos, sincronização de foco/seleção/painel, sincronização por clique e ausência de gravação. ARC-13, build purity e demais gates aplicáveis passaram; Deploy Preview #884 ficou READY. Nesta atualização, a PR está aberta e ainda não integrada.
- As duas provas são de DOM/browser automatizado; não equivalem a teste com tecnologia assistiva. Fecham apenas as duas famílias de tablist, não o DoD completo de CMP-017.


### Atualização da PR #899 — validação de valor monetário digitado

- No head exato `544426d491f69552b12ecd128066fc8283ce3470`, o Admin hierarchy browser run #515 (workflow `47567293675`) passou; o artefato `admin-hierarchy-browser-47567293675` foi preservado. O gate existente verifica valor monetário obrigatório vazio e valor acima do limite BRL: ambos mantêm o texto visível, recebem `aria-invalid`, apontam para `#saveMessage`, apresentam a mensagem catalogada e não enviam PUT. Corrigir o valor remove o estado inválido e a mensagem. A mesma execução verifica o limite superior percentual.
- Esta evidência cobre apenas essas validações e a recuperação observável no DOM/browser. Não prova todos os validadores, assistive technology, persistência hospedada nem fecha CMP-017/DOM-008/DOM-009.


### Atualização da PR #899 — limites inferiores e precisão de preços

- No head exato `a2ccd0aecd2d08033d50ed6ddcb187bc297eed58`, o Admin hierarchy browser workflow `47569211474` passou e preservou `admin-hierarchy-browser-47569211474`. A mesma suíte confirma `min=0`, `step=0.01`, limite superior e obrigatoriedade nos campos de valor e percentual. Valores vazio, monetário negativo, acima do teto e percentual com mais de duas casas decimais mantêm erro acessível e texto editado, não enviam PUT e recuperam após correção.
- A evidência fecha apenas esses limites e os estados/feedbacks observados no Admin local. Regras de publicação/conflito, outros validadores e famílias, imagem de estilo e tecnologia assistiva continuam parciais.


### Atualização da PR #899 — nomes das seleções comerciais iniciais

- No head exato `e3c4fdec31e11a6bca63b778439c230bc62f5eff`, o Admin hierarchy browser workflow `47570570769` passou e preservou `admin-hierarchy-browser-47570570769`. As seleções iniciais de cor, pedra e puxador foram encontradas como comboboxes pelos nomes acessíveis exatos do catálogo.
- Essa amostra separa seleção inicial de disponibilidade e associação; não prova todas as opções/instâncias ou os demais critérios de CMP-017.


### Atualização da PR #899 — nomes acessíveis dos seletores de assets

- No head exato 6a2f72c549972adbcbedde01de9160994820be36, o Admin hierarchy browser run 47570901870 passou. O artefato admin-hierarchy-browser-47570901870 foi preservado (digest SHA-256 c04ab2caca45908682e60c812dcb27e199a9bcf1f74d704410111cd5cbade1e5).
- Os seletores de imagem de cena, imagem de detalhe e máscara são localizados como comboboxes por nomes catalogados exatos tanto para um serviço sem entidade visual quanto para um objeto presente na cena. O caso sem entidade mantém cada seletor desabilitado e ligado ao motivo visível; o caso de cena mantém os seletores habilitados sem descrição de bloqueio.
- A amostra fecha apenas nomes e estado de disponibilidade desses três seletores no DOM/browser. Não prova leitor de tela, equivalência visual por screenshot, persistência de assets ou o DoD completo de CMP-017.


## Atualização da PR #899 — limites inferiores percentuais

Na cabeça exata `9fff25e6c9bad0b3e0f3a456887e0ec200a7b539`, o gate Admin hierarchy browser #524 (workflow `47578588157`) passou. O artefato `admin-hierarchy-browser-47578588157` foi preservado com digest `sha256:bcda4a6e9a311e552ce585e9fefdb4dc252c9c257253f247279b312dcccc21ef` (expira em 2027-03-05). A suíte verifica percentual vazio e negativo, além dos limites superiores e precisão já cobertos: os valores inválidos permanecem no campo, expõem erro catalogado associado por `aria-invalid`/`aria-describedby`, bloqueiam PUT e recuperam após correção. A prova cobre esses caminhos tipados no Admin; não fecha cálculo/publicação, persistência hospedada, todas as famílias de controle ou tecnologia assistiva. CMP-017 permanece parcial.

## Atualização da PR #902 — papel e nome acessível da publicação de preço

No head exato `b8a0f2f890878b4d4f1f33826ef02f5d113bdf75`, o gate Admin hierarchy browser `47699283485` passou. O controle de permissão de preço-base do Viewer foi localizado como `checkbox` pelo nome exato do catálogo nos contextos V5 habilitado e legado desabilitado; a consulta por `switch` não encontrou controle com esse nome. O mesmo run manteve o cenário de Save explícito e readback V5 existente. Esta amostra fecha somente a distinção de nome/papel acessível no DOM/browser, sem prova de tecnologia assistiva, e CMP-017 permanece parcial.

### PR #902 — rejeições de gravação e recuperação (validação local)

No candidato local exato `4fbe083562877b6b823d45d0347be93fe567a106`, `tests/admin-v5-save-browser.cjs` passou com Chromium/Playwright local. No HTTP 422, o Admin expôs erro, preservou o rascunho e não alterou a configuração armazenada; repetir Save persistiu o mesmo candidato e o controle foi relido após reload. No HTTP 409, a fixture avançou a revisão e alterou uma etapa concorrente válida antes de comparar a revisão enviada. O Admin manteve o rascunho antigo visível até reload, não sobrescreveu o documento concorrente, e a recarga exibiu o valor concorrente sem novo PUT. São cenários locais sintéticos: não provam a concorrência real de Netlify Blobs, persistência hospedada ou o DoD completo de CMP-017/DOM-009. A validação hospedada do head final da PR permanece pendente.


### PR #902 — semântica nativa das disponibilidades Admin (validação local)

No commit local exato `83e240571743033cbefb29e147537cddbbea8041`, `tests/admin-hierarchy-browser.cjs` passou com Playwright 1.62.1 e Chromium local e emitiu `M2D_ADMIN_NATIVE_CHECKBOX_SEMANTICS`. Disponibilidade de etapa, acabamento global e puxador para clientes são localizados por nomes acessíveis distintos como `checkbox` nativo; a consulta por `switch` não encontra esses controles. A prova cobre semântica no DOM/browser, não tecnologia assistiva nem todas as famílias. O commit segue local e sem validação no head remoto/Actions; CMP-017 permanece parcial.


### PR #902 — preferência inicial e disponibilidade de etapa (validação local)

No commit local exato `a24f248743a86a3ac36937b9ed759daeb9833972`, a suíte Admin hierarchy browser passou e emitiu `M2D_ADMIN_NATIVE_CHECKBOX_SEMANTICS`. “Iniciar ativo” é uma preferência inicial de serviço; “Ativar etapa …” controla disponibilidade do fluxo. Ambos são encontrados por nomes acessíveis distintos como `checkbox` nativo, sem correspondência como `switch`. Com o recorte anterior, acabamento global e disponibilidade de puxador também são verificados como controles nativos nomeados. A prova não avalia tecnologia assistiva, não cobre todas as famílias e não fecha CMP-017.

### Atualização da PR #902 — lote cumulativo no head cbc6af19

- No SHA exato cbc6af19a7cc74c62f9c8f55d2bbe4dc6c364bc2, passaram Admin hierarchy #532 (workflow 47707414737), Flow layout #624 (47707414871) e o plano advisory #1125 (47707414751). Artefatos retidos: Admin 16011526936, digest sha256:1368797a3a359de3dcc22ba6710eaa37fb28f11d06992d1b98cee5d128117a93; Flow 16011986586, digest sha256:39e4a177787c22b28765dcbdde1c0c0e7f4fed5bc1ccf0f67d7642c50a8872b0.
- O gate confirma “Iniciar ativo” como preferência inicial e “Ativar etapa …” como disponibilidade de fluxo, com nomes distintos e papel nativo checkbox; os demais exemplos amostrados de disponibilidade mantêm sua semântica própria.
- No campo de publicação de preço em V5, os cenários sintéticos de 422, 409 e 503 preservam o rascunho; a concorrência de fixture não sobrescreve a configuração competidora; o 503 permite retry e readback e restaura o estado inicial da fixture.
- Limite: DOM/browser em fixtures sintéticas, sem prova de tecnologia assistiva, concorrência real do Blob, persistência hospedada ou censo completo. CMP-017 e DOM-009 permanecem parciais.
