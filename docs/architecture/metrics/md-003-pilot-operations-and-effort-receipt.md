# M2D Operations V5: roteiro e recibo do piloto de medição

**Escopo:** orientar a revisão humana dos cinco recortes do piloto e coletar dados para recalibrar o Plano Diretor v0.9. Este documento é procedimento consultivo. Não autoriza execução, merge, publicação ou produção; não altera gates nem substitui aprovações existentes.

## Resposta sobre a ferramenta

O repositório já contém a ferramenta M2D Operations V5, o grafo de dependências e a semântica de recortes em `docs/architecture/m2d-operations/` (PRs #670 e #672). O snapshot #46353908255 havia contado 11 relações; a captura posterior #46356690609, no `development@8866f5e`, contou 10 arestas, zero inválidas e zero ciclos. Naquele readback, as notas, o código e o workflow tinham os mesmos blobs em `development@2cc0596`; esse SHA é histórico, não o atual. A execução #38 em `development@46cb96f` é o snapshot posterior registrado abaixo. Não há evidência de que falte instalar outra ferramenta.

O que falta é trazer a revisão consultiva para o próprio PR. O grafo informa dependências; a pessoa revisora decide aplicabilidade, escopo e autorização. Registre a decisão e a prova no template curto do PR, sem criar recibo separado para cada recorte. Não apague avisos para fazer um recorte parecer pronto.

## Diagnóstico do uso atual

O uso do grafo não falhou por ausência da ferramenta: o workflow `.github/workflows/development-m2d-ops-live-snapshot.yml` executa `snapshot`, `validate`, `status`, `reconcile`, `candidates` e `context`; também falha diante de pin divergente, aresta inválida ou ciclo. O limite está depois do cálculo:

- As notas `tools/m2d_ops/pilot-v5-notes.json` declaram `authority: agent_assertion_not_verified`. As 11 arestas são entradas declaradas/revisadas no arquivo, não descoberta independente pelo programa.
- O estado `slice_review_candidate` é consultivo. Os cinco recortes não têm, no snapshot, uma disposição humana registrada por recorte; três mantêm avisos de dependência do objetivo completo.
- A execução salva observação e relatórios em artefato de Actions com retenção de 14 dias. Isso ajuda a reproduzir a captura por um período curto, mas não é um recibo durável no registro.
- O recibo atual não mede minutos ativos, espera ou retrabalho. Portanto, nem grafo, PR cycle time, nem checks permitem calcular esforço observado.

**Falha de método identificada:** calcular dependências foi confundido com concluir a revisão operacional. A correção de piloto é exigir revisão humana rastreável, registrar justificativa/resultado em fonte durável e medir esforço prospectivamente. Não tornar o workflow obrigatório ou ampliar seu poder de bloqueio antes de validar essa rotina e conhecer a política efetiva de checks.

## Reauditoria do grafo e causa do baixo aproveitamento (30/11)

No run #46356690609, o M2D conferiu 125 IDs registrados, executou seus 21 testes próprios e reportou 10 arestas sem erro estrutural ou ciclo. As cinco relações requires e cinco consumes estão concentradas em cinco IDs do piloto (TST-001, TST-002, DOM-010, TST-004 e TST-022); isso não é um mapa das dependências de todos os 125 IDs. Todos os cinco recortes foram candidatos à revisão; três ainda carregaram aviso de dependência do objetivo completo. BT-DOM-010-preview-viewer-slice não tinha aviso externo, mas continuou candidato consultivo.

A causa operacional não é falta de ferramenta. As notas têm authority: agent_assertion_not_verified: o grafo é abastecido por relações declaradas, não descobertas automaticamente. O código valida forma, nós e ciclos; sua saída declara semantic_validation: not_performed. Assim, uma aresta estruturalmente válida ainda pode apontar para um run que não executou a asserção alegada, como ocorreu na aresta TST-022 revisada no histórico acima. O ledger dessa captura tinha duas decisões agent-readonly e nenhuma disposição humana. Além disso, os relatórios da execução expiram após 14 dias.

Próximo passo do piloto: revisar somente as relações relevantes a cada PR, registrar aceitação/rejeição/em aberto e motivo no próprio PR, e conservar avisos quando não houver prova. Para TST-022, aceitar somente o run cujo job plan executou as asserções de mapa/caminhos; o run de push com plan=skipped continua evidência inválida para essa relação. Após cinco PRs aplicáveis, verificar se a nota curta melhorou decisões e medição. O workflow permanece consultivo; nenhum novo gate ou recibo separado é necessário.

A captura #46356690609 testou o head pai 8866f5e. A observação é histórica e não deve ser descrita como snapshot do head atual; veja a atualização de 30/11 abaixo.

**Limite de extração dos critérios:** o parse reproduzido do plano pinado encontrou 125/125 âncoras de ID únicas; 115 são headings Markdown e 10 objetivos em negrito. A regra de extração do M2D encontrou um marcador explícito de critério em 110 IDs e nenhum em 15: `OPS-NET-001`, `MD-007`, `MD-009`, `RM-01`…`RM-05`, `TOK-03`, `FND-02`, `FND-03`, `OPS-NET-002`, `DOC-001`…`DOC-003`. A inspeção desses 15 separa três casos: **quatro falsos negativos claros de formato** — OPS-NET-001 usa `#### 7.7 DoD`; DOC-001…003 usam listas de aceitação sob `Critérios:` em texto corrido. **TOK-03** tem `#### Critério de retirada`, que define uma condição de retirada, não necessariamente o fechamento do objetivo. Os **dez restantes** (MD-007, MD-009, RM-01…RM-05, FND-02, FND-03 e OPS-NET-002) não expõem um marcador de conclusão reconhecido; contêm saídas, listas de atributos ou procedimentos, mas sua suficiência como critério de fechamento exige decisão humana. Portanto, 110/125 mede reconhecimento sintático; não autoriza inferir que os outros 15 não têm critérios. Próximo passo: decidir se o extrator deve aceitar variantes de formato sem alterar o plano e revisar manualmente a suficiência de TOK-03 e dos dez casos restantes. Não atribuir estado de conclusão, ausência ou bloqueio por inferência.
## Uso leve por PR

Use `.github/PULL_REQUEST_TEMPLATE.md` somente quando a mudança tocar o Plano v0.9. Registre no próprio PR: IDs/obrigação relevante; decisão curta sobre a dependência (ou “não aplicável”); SHA e gate/run, ou motivo da prova pendente; esforço aproximado ativo/espera/retrabalho quando disponível. Não crie um arquivo de recibo por ID ou por recorte.

Consulte o contexto M2D apenas para os IDs/famílias tocados. A relação do grafo continua consultiva: aceite, rejeite ou mantenha desconhecida com uma justificativa curta. Se o PR não tocar o plano, marque “não aplicável” e siga o fluxo normal. Preserve os gates críticos existentes.


## Amostra inicial e interpretação

Revisar os cinco recortes do piloto (#672): TST-001 (snapshot), TST-002 (Admin→Buyer local), DOM-010 (Preview), TST-004 (mapa de gates V5) e TST-022 (impact map). São tipos diferentes de trabalho, mas uma amostra intencional pequena, não estatística. Acrescentar pelo menos uma obrigação de implementação/consumidor real e uma de documentação/evidência. Não converter candidatos, IDs, PRs ou checks em unidades de esforço.

A amostra ARC-03/ARC-10 mapeia seis slots contrato×consumidor e 18 caminhos de fonte/prova; ainda não fecha o denominador nem registra um gate por critério de cada slot. Completar isso antes de usar tempos para projetar prazo.

## Registro mínimo

O PR é o recibo. Uma linha por fatia relevante basta:

```text
M2D: IDs/obrigação | dependência: aceita/rejeitada/aberta + motivo | SHA/gate/run ou pendência | esforço ativo/espera/retrabalho (min ou não medido)
```


### Medição leve e comparável

Para os PRs que compõem a amostra do piloto, registre uma única linha ao pausar ou concluir a fatia; não use cronômetro contínuo nem abra recibo separado. Arredonde estimativas observadas para blocos de 5 minutos.

- **Trabalho direto:** minutos de investigação, implementação, documentação, revisão ou validação que avançaram a entrega.
- **Retrabalho:** minutos ativos gastos corrigindo ou repetindo trabalho após falha ou premissa incorreta. Registre separado do trabalho direto para não contar o mesmo minuto duas vezes.
- **Espera bloqueante:** minutos de calendário em que a fatia ficou realmente parada aguardando CI, preview, resposta ou decisão externa. Exclua períodos em que era possível avançar em outra atividade.

Use **não medido** quando não houver observação confiável; isso não significa zero. Não reconstruir esforço passado a partir de timestamps de PR, commits, duração de workflow, checks ou linhas alteradas. O esforço humano observado é trabalho direto + retrabalho; espera informa o calendário separadamente. Se não foi possível separar as categorias, deixe-as como não medidas em vez de repartir por palpite.

Só abra um documento separado quando a evidência não couber no PR ou precisar de atualização independente. O snapshot M2D e seus artefatos servem como apoio; não precisam ser copiados para outro ledger.


## Critérios de adoção e interrupção

- **Revisão após cinco PRs aplicáveis:** conferir se o registro curto trouxe SHA, decisão de dependência, prova e esforço útil. Simplificar qualquer campo que não mude decisão ou estimativa; não exigir recibos separados nem criar um gate neste piloto.
- **Recalcular ritmo:** reportar minutos ativos por obrigação concluída e classe de trabalho, faixa observada e limites da amostra. Incluir espera e dependências ao converter capacidade em calendário; não chamar o resultado de garantia.
- **Alvo de até 10 dias úteis:** mantê-lo condicional. Só tratá-lo como plausível se a capacidade medida cobrir o denominador reconciliado com margem para gates, dependências e interrupções; caso contrário, declarar o gargalo e uma faixa mais honesta.
- **Parar e preservar:** ref instável, evidência divergente, dependência inválida/cíclica, gate crítico falho, falta de autorização, mudança de escopo ou risco à estabilidade de `main` interrompem a etapa afetada. Não contornar removendo gates ou publicando/integrando sem autorização.

## Verificação de fonte do recorte TST-004 (30/11)

**Disposição desta leitura:** o recorte de mapeamento de fonte e chamadas V5 está sustentado para revisão técnica nos pins abaixo; isso não é aprovação humana do piloto, fechamento do TST-004, evidência de gate obrigatório ou autorização para consolidar/remover invocações.

| Ref | `test-v5-normal-save.js` | `test-v5-endpoint-safety.js` |
|---|---|---|
| Product main `19f6e2f6a257767af4833988950d3b04b8542f6a` (pin da revisão #641) | `1e0377916e9d38b441c609bd3a55e28beb824bbe` | `fe16a7d94c254f1f8b7d860ef897816d6a04e399` |
| Product development `7cb319ffca7613c299252b1f8de0985181440495` (pin da revisão #641) | `1e0377916e9d38b441c609bd3a55e28beb824bbe` | `1634ef10b00f45ba56dc4807c2f00d4607af7ee1` |
| Product development atual na reauditoria `db2bb32c5ad07fbca653f27fe5280b1ffac01b19` (capturado 30/11 04:32Z; o snapshot histórico de 04:08 continua pinado em `cf22a27c1547e823cf1f0f7fd394f35cd49a64c1`) | `1e0377916e9d38b441c609bd3a55e28beb824bbe` | `1634ef10b00f45ba56dc4807c2f00d4607af7ee1` |

A comparação de `7cb319f` a `development@db2bb32` encontrou 36 commits posteriores, sem alteração dos dois helpers acima. O inventário completo mostra somente `.github/workflows/development-m2d-ops-live-snapshot.yml` adicionado e `.github/workflows/flow-layout-browser.yml` modificado; nenhum dos workflows Buyer, Access ou Viewer mapeados para esses helpers mudou. Main avançou de `19f6e2f` para `7ed8afc`, com apenas `.github/workflows/public-production-readonly.yml` alterado; os helpers permanecem nos mesmos blobs registrados. Assim, o mapa das chamadas V5 continua válido nos dois refs atuais. A revisão fonte confirma o cruzamento declarado: normal-save é executado por Viewer em main e por Viewer+Buyer em development; endpoint-safety é executado pelos conjuntos Buyer, Access e Viewer nos dois refs.

Isso comprova repetição de execução do mesmo arquivo nos fluxos identificados, mas não torna os fluxos redundantes: eles também cobrem contratos diferentes. A política efetiva de required checks e a suficiência de um único proprietário para todo o fechamento de caminhos de disparo continuam desconhecidas. **Ação:** conservar todas as invocações e gates; manter TST-001/TST-004 parciais até validar a política e qualquer proposta de divisão de asserções.

**Limites da medição:** a leitura foi retrospectiva e não teve cronômetro prospectivo. Minutos ativos, espera e retrabalho seguem “não medidos”, não zero. PR cycle time e quantidade de checks não foram convertidos em esforço. Nenhuma taxa ou prazo para 125 IDs é derivado deste recorte.

## Reauditoria da amostra contrato × consumidor × critério (30/11)

A amostra ARC-03/ARC-10 contém **seis obrigações únicas** neste escopo limitado:

| Contrato | Consumidor | Critério observado |
|---|---|---|
| ARC-03 | Home (`/`) | Header comum é compilado em HTML estático acessível antes do JavaScript. |
| ARC-03 | Quem somos (`/about/`) | Mesmo critério; a página continua um consumidor próprio. |
| ARC-03 | Como funciona (`/how-it-works/`) | Mesmo critério; a página continua um consumidor próprio. |
| ARC-10 | Home (`/`) | Rota e ordem permanecem explícitas no HTML; compartilha-se apenas o fragmento comum de build. |
| ARC-10 | Quem somos (`/about/`) | Mesmo critério para este consumidor. |
| ARC-10 | Como funciona (`/how-it-works/`) | Mesmo critério para este consumidor. |

A reauditoria consultou as 18 trilhas de fonte/prova em Product `main@7ed8afca55270793ba2e1efc1c29226c86624706` e `development@db2bb32c5ad07fbca653f27fe5280b1ffac01b19`: **36 verificações de blob, todas coincidentes com o crosswalk**; as três trilhas development-only estão ausentes em main conforme esperado. Isso confirma pins de arquivos, não equivalência semântica ou visual.

Há dois resultados de gate compartilhados, contados uma vez para as seis linhas: [NAV-005 public-header-browser no PR #608, head `bf6a1baffe9025b58e66c53997c928872ca9631f`](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46222073276/job/141218819757), sucesso com 124/124 cenários em Chromium/WebKit; e [ARC-13 inventory no mesmo head](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46222073409/job/141218800708), sucesso com testes de autoridade e proveniência. Os 15 caminhos compartilhados relevantes da amostra coincidem com o main atual; ainda assim, são resultados daquele head, não uma execução integral do main atual. Não foi confirmado um resultado equivalente no development atual, nem o resultado do teste diferencial manual `workflow_dispatch`.

**Limite de escopo:** essas seis linhas cobrem apenas os critérios explícitos desta fatia. Os DoDs completos de CMP-002/CMP-004 incluem outros passos e controles; a amostra não os encerra. Readback atual da API de branches informa `protected=false` e `required_status_checks.enforcement_level=off`, sem contexts/checks em Product `main@7ed8afc` e `development@db2bb32`; a enumeração de rulesets do repositório incluindo pais também retornou vazia. O endpoint direto de proteção segue 403, mas a leitura de branch disponível prova que os gates observados rodam sem enforcement de required checks nesses refs. Isso muda a recomendação de adoção: manter o recibo consultivo no piloto; uma garantia automática futura exigiria aprovação explícita para configurar regras e depois validar um verificador de recibo. Minutos ativos, espera e retrabalho continuam não medidos.

## Dois recortes de integração V5: local e Preview

| Recorte | Critério limitado | Evidência exata | Disposição e limite |
|---|---|---|---|
| TST-002 — Admin → Buyer | O mesmo registro V5 sintético, salvo e relido pelo Admin, chega à projeção Buyer e ao preço renderizado. | PR #661, head final `49d3adf63819832f7118c8bd17aa71af90ab9625`. Browser Admin [run #46335973409](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46335973409/job/141576269593) passou; Browser Buyer [run #46335973443](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46335973443/job/141576269972) passou, com `M2D_BUYER_ADMIN_V5_FIXTURE_SOURCE PASS` e `M2D_BUYER_V5_PRICE_CONSUMER PASS`. O valor foi salvo como 123456 centavos e renderizado como R$ 1.234,56. | A cadeia local foi comprovada. Store em memória e endpoint Buyer interceptado; não prova Identity/Blob hospedado, grant real ou persistência entre serviços. TST-002/DOM-001 continuam parciais. |
| DOM-010 — Admin Preview → Viewer | No Preview exato, publicação V5 ON mostra o preço no Viewer; OFF remove o preço após nova leitura. | PR #634, head `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`, deploy `6b0cdf6fdb1c1999eb5bd562`. [Run fixture #46341149936](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46341149936/job/141592887273) passou 6/6 testes e atestou marcador V5 desse commit, inicialmente OFF. As leituras manuais ON/OFF e renderização do Viewer estão registradas na [PR #665](https://github.com/EAKerber/MobiliPresenter2D/pull/665): ON na versão 4 mostrou R$ 900,00; OFF na versão 5 removeu o valor; sem cabeçalho de versão, a resposta 0.1 não continha preço. | A evidência registrada sustenta somente o Preview não produtivo. O corpo bruto da resposta 0.2 não foi capturado; o runtime manual não é um teste automatizado da PR #665. Aprovação/publicação em produção permanece desconhecida e DOM-010 parcial. |

### Pré-decomposição candidata TST-002 / DOM-001 — PR #661

O recorte seguinte foi separado em critérios observáveis para revisão humana. As três primeiras linhas descrevem a continuidade local comprovada; a quarta é um limite separado que precisa de prova do consumidor autorizado. As linhas ainda não foram reconciliadas por uma segunda auditoria independente.

| ID candidato | Contrato / consumidor | Critério atômico | Evidência e gate | Estado / limite |
|---|---|---|---|---|
| TST002-DOM001-admin-write | DOM-001 / Admin V5 | Admin salva itemBase[module-01] como preço tipado em payload V5 ao acionar Save. | PR #661 head 49d3adf; Admin hierarchy browser run #46335973409, job #141576269593. | Passou na fixture local em memória; não é persistência Identity/Blob hospedada. |
| TST002-DOM001-admin-readback | DOM-001 / Admin V5 | Após nova leitura, o Admin restaura o mesmo itemBase de 123456 centavos sem novo write. | Mesmo run/job acima, etapa “Verify native v5 admin Save and exact readback”; artefato sintético compartilhado pelo job. | Passou no recorte local; a persistência remota continua fora de escopo. |
| TST002-DOM001-buyer-project-and-render | DOM-001 / Buyer projection e página | O Buyer lê o mesmo registro sintético, aplica a projeção V5 real e renderiza R$ 1.234,56. | Flow layout browser run #46335973443, job #141576269972; log declara M2D_BUYER_ADMIN_V5_FIXTURE_SOURCE PASS e M2D_BUYER_V5_PRICE_CONSUMER PASS. | Passou localmente. A resposta /api/buyer-configuration foi interceptada; não prova o endpoint protegido nem grant/Identity hospedados. |
| TST002-private-buyer-grant-boundary | Contrato de autorização do Buyer; associação direta a ARC deve permanecer explícita | A sessão/grant autoriza apenas o consumidor Buyer e o endpoint rejeita acesso sem concessão válida. | Não executado pelo recorte #661: o browser interceptou a resposta antes do endpoint. A suite buyer-configuration-boundary existe, mas não foi contada como gate desse caminho sem run exato ligado à linha. | Não verificado nesta amostra. Não inferir aprovação nem falha. |

**Gates compartilhados:** registrar uma vez cada execução: Admin hierarchy #46335973409; Flow layout browser #46335973443; plano de impacto consultivo #46335973381 (plan #141576269815). Não multiplicar esses três runs por linha. O resultado consultivo M2D posterior ainda tratava o bite Admin→Buyer como candidato e mantinha aviso de dependência de TST-002 em relação ao fechamento do objetivo.

**Composição de entrega observada:** PR #661 alterou sete arquivos: dois scripts de browser/teste, um workflow, três documentos e o registro operacional; não alterou código de runtime do produto. O diff foi +231/−17 linhas. O intervalo entre criação e merge no GitHub foi cerca de 12 min 39 s, que é tempo de calendário da PR e não tempo ativo. Minutos humanos de implementação, documentação, espera e retrabalho continuam nulos/não medidos.

**Esforço para ambos:** minutos ativos, espera e retrabalho não foram registrados no momento da execução. Não reconstruir esses valores com horários de criação/merge, duração de workflow, linhas alteradas ou quantidade de checks. O que a amostra já evidencia são duas classes distintas de trabalho: cadeia local automatizada e prova hospedada de Preview com captura manual adicional. Não há base para calcular produtividade a partir delas.

## Disposição da aresta TST-022 → execução (#46347118573)

A revisão semântica rejeitou a aresta `TST-022 consumes artifact:run-impact-plan`. Embora o workflow se chame “Development test impact plan (advisory)”, o run #46347118573 foi `push`, com `inventory=success` e `plan=skipped`; o artefato produzido foi `tst-001-workflow-inventory`. Ele não prova validação do mapa de impacto nem dos casos históricos de caminho. O validador M2D verifica a estrutura das arestas, não sua semântica; a nota declara `semantic_validation: not_performed`.

### Atualização pós-integração

A PR #676 foi integrada em `development` no commit `42b2a560d5976ff4da23742bbd2f533411bad353`. A captura M2D #46355461024 leu a remoção da aresta falsa e mostrou `BT-TST-60-impact-history-slice` como `blocked_external`, pois ainda faltava uma evidência exata de execução do plano.

Depois, o check `plan` #141637302559 do run #46355113826 passou no head exato da PR #676, `039ece6d5d0696117a040fe47e43f5445b6556c8`; a etapa “Validate impact map, inventory evidence and historical path cases” foi concluída com sucesso. Esse resultado foi registrado na nota de TST-022 no commit `82907cbc61e9a16d62ff4cecf7d9f3d21be104ef`.

A captura M2D seguinte, #46355785016, passou no próprio `development@82907cb` e mostrou o recorte como `slice_review_candidate`, sem bloqueador externo. Ela ainda registra `objective:TST-022: asserted_dependency_pending`. Isso confirma que a nota corrigida foi consumida pelo grafo depois da integração. Confirma apenas a elegibilidade para revisão desse recorte: não é aprovação humana, fechamento do TST-022, execução nos heads atuais de `main` e `development`, nem validação de toda a matriz de caminhos, contratos e consumidores.

A causa observada foi uma combinação de evidência ligada à execução errada e validador que só checa a estrutura do grafo. O procedimento agora exige conferir a finalidade do workflow, o job/etapa realmente executado, o SHA e a conclusão antes de aceitar a aresta. Ainda não existe um verificador semântico automático; a revisão humana continua necessária. Nenhum código do produto ou gate crítico foi alterado.


## Auditoria comparativa de PRs e método (30/11)

A amostra abaixo foi inspecionada por diffs, arquivos tocados e checks de Actions. É uma comparação de composição e evidência, não de horas humanas. Datas de abertura/merge, linhas e quantidade de checks não são medidas de esforço.

| Cadeia | PRs e escopo observado | Evidência e implicação |
|---|---|---|
| Ferramenta → parser → snapshot | [#517](https://github.com/EAKerber/MobiliPresenter2D/pull/517) ferramenta, docs, exemplos e testes (8 arquivos, +692); [#580](https://github.com/EAKerber/MobiliPresenter2D/pull/580) parsing de objetivos em negrito (4 arquivos, +54/−9); [#645](https://github.com/EAKerber/MobiliPresenter2D/pull/645) captura ao vivo (1 workflow, +146). | #517 declara 16/16 testes CLI e 518 caminhos comparados; #580 e #645 tiveram checks consultivos. Run posterior #46356690609 validou estrutura, não semântica. O grafo melhora visibilidade, mas não decide se uma aresta prova o consumidor/critério. |
| Hygiene operacional | [#592](https://github.com/EAKerber/MobiliPresenter2D/pull/592) ferramenta/teste (2 arquivos, +237/−10); [#603](https://github.com/EAKerber/MobiliPresenter2D/pull/603) promoção equivalente em main; [#604](https://github.com/EAKerber/MobiliPresenter2D/pull/604) registros de disposição (2 arquivos); [#632](https://github.com/EAKerber/MobiliPresenter2D/pull/632) prova de aliases squash (6 arquivos). | Checks passaram com autorizações explícitas para aposentadoria de refs. Automatizar verificações repetitivas; preservar aprovação, identidade do alvo, retenção e trilha. Esta lane sensível não é modelo para reduzir gates de produto. |
| Buyer DTO | [#621](https://github.com/EAKerber/MobiliPresenter2D/pull/621) alterou projeção runtime, teste, inventário e browser (5 arquivos, +86/−10). | Doze execuções de Actions passaram, incluindo fronteira do endpoint Buyer e sessão/Access. Exemplo de pacote pequeno, mas com gates diferentes por consumidor e autorização. |
| DOM-010 Preview | [#634](https://github.com/EAKerber/MobiliPresenter2D/pull/634) fixture/infra (9 arquivos, +414/−1; ainda aberto); [#665](https://github.com/EAKerber/MobiliPresenter2D/pull/665) recibo manual Preview. | Fixture e checks exatos automatizam parte da coleta; ON/OFF no Preview dá evidência de ambiente, não autorização de produção. Separar automação, prova hospedada e aprovação. |
| ARC-03/10 e denominador | [#679](https://github.com/EAKerber/MobiliPresenter2D/pull/679) seis obrigações amostradas; [#682](https://github.com/EAKerber/MobiliPresenter2D/pull/682) seis candidatas DOM-010 e índice 125 IDs; [#683](https://github.com/EAKerber/MobiliPresenter2D/pull/683) diagnóstico do uso do grafo e amostra Admin→Buyer. | A documentação recente liga critério, consumidor, SHA, run e limites. Continua sendo amostra; não fecha denominator nem DoD completos. |
| Admin V5 → Buyer | [#661](https://github.com/EAKerber/MobiliPresenter2D/pull/661), 7 arquivos (+231/−17), dois scripts, workflow, docs e registro. | Admin e Buyer passaram em fixture local; resposta API foi interceptada, então grant/Identity/Blob hospedados não foram comprovados. Decompor renderização e autorização em obrigações distintas. |

A evidência depois da adoção do M2D mostra melhor rastreabilidade de amostras, não aceleração comprovada. Não há minutos prospectivos comparáveis de implementação, documentação, espera e retrabalho antes/depois. PR #634 aberto também não fornece ciclo fechado. Assim, não há base para taxa confiável nem para declarar ≤10 dias úteis plausível hoje.

### Método de piloto enxuto

1. Trabalhar por cadeia vertical contrato→consumidor→critério atômico; mapear fontes e dependências no M2D com SHA/ref fixos.
2. Conferir manualmente cada aresta contra workflow, job, etapa, SHA e resultado; dispor como aceita/rejeitada/desconhecida, com motivo. Zero ciclos/arestas inválidas é validação estrutural, não prova semântica.
3. Agrupar obrigações que compartilham implementação e gate; registrar o run uma vez e referenciá-lo nas obrigações cobertas. PR, check ou ID não é unidade de esforço.
4. Capturar prospectivamente minutos ativos por reconciliação, implementação, evidência/docs, validação e retrabalho. Medir espera separadamente com causa e dependência. Não inferir horas a partir de diff ou calendário da PR.
5. Expandir de 125/125 âncoras de ID já verificadas para o denominador contrato×consumidor×critério, família por família; duas auditorias reconciliam divergências antes de publicar taxa.
6. Manter unknown/partial se faltar consumidor, gate, autorização ou prova no destino exigido. Separar desenvolvimento, Preview, publicação e produção.

**Acelerar sem perda de garantia:** PRs menores por cadeia, templates curtos, automação de captura de SHAs/paths/status, reutilização de evidência compartilhada ainda válida, paralelismo de tarefas independentes e evitar repetir auditoria de blob sem mudança. **Adiar explicitamente:** narrativa duplicada, relatórios gerais a cada PR e mapeamento exaustivo de toda a arquitetura antes de concluir fatias autônomas; registrar impactos e pendências. **Não reduzir:** gates críticos de segurança/autorização, CI aplicável, revisão e aprovação requeridas, DoD, estabilidade de main, separação de ambientes ou autorização de operações sensíveis.

### Adoção e regras de parada

Executar cinco pacotes representativos (runtime/autorização, Preview, documentação, TST-004 e TST-022). Sucesso: recibos reproduzíveis com SHA e escopo; dependências dispostas; gates compartilhados contados uma vez; ativo/espera/retrabalho separados; divergências reconciliadas; zero gate crítico contornado. Só então estimar faixa de capacidade e calendário com dependências e margem. Se a taxa medida não sustentar dez dias úteis, rejeitar o prazo como previsão e informar o gargalo. Parar a fatia afetada por ref instável, evidência conflitante, falha de gate crítico, falta de autorização, ciclo/dependência sem resolução ou risco a main; não contornar removendo gates.

**Limites:** a amostra é intencional, mistura documentação, ferramenta, runtime e operação com riscos distintos, e ainda não mede esforço humano prospectivo. Volume de diff, checks e tempo de PR não foram convertidos em horas nem em IDs concluídos.

## Readback do registro de execução (30/11)

Leitura da ref `development` no momento desta observação: o registro Product `docs/architecture/plan-v0.9-execution-register.json` (blob `ad28311af2d4eba55e0860a58bec82ae40451fb8`) contém 125 IDs únicos. A distribuição atual de `reconciliation` é 22 `done`, 33 `partial` e 70 `unreviewed` (total 125); a leitura anterior usada nesta análise tinha 22/31/72. O estado editorial do plano não é estado de implementação.

Dimensões independentes no mesmo snapshot: `local` 16 done / 10 partial / 99 unknown; `development` 21 done / 28 partial / 75 unknown / 1 not_applicable; `main` 11 done / 29 partial / 79 unknown / 6 not_present; `technicalValidation` 20 done / 27 partial / 75 unknown / 3 not_applicable; `approvalPublication` 4 done / 109 unknown / 12 not_applicable. Estas colunas não devem ser somadas como IDs nem colapsadas numa única taxa: representam destinos e gates diferentes.

O Plano Diretor referenciado permanece no Design System `main`, blob `59bb530b14172eb9772b9f89bb62272173f4381c`. A captura foi uma leitura de conteúdo por refs remotas, não uma execução M2D no SHA atual; portanto, ela atualiza o readback estrutural dos contadores, mas não fecha denominator contrato×consumidor×critério, não mede esforço e não altera a estimativa de prazo. Antes de qualquer projeção, pin/reequilibrar as refs exatas e reconciliar as 70 linhas ainda `unreviewed`.

## DOM-010: decomposição candidata dos critérios do plano (30/11)

Fonte normativa: Design System `main`, Plano v0.9 blob `59bb530b14172eb9772b9f89bb62272173f4381c`, seção DOM-010, DoD específico de 30 itens. A tabela abaixo mapeia os itens para consumidores candidatos. Ela é uma leitura inicial do mesmo trecho normativo, não uma segunda auditoria independente e não altera o denominador canônico. Para obrigações contrato×consumidor×critério, itens que atravessam mais de um consumidor foram divididos (#09, #23 e #28). O critério #29 (executar testes DTO/endpoint/browser) é gate/evidência compartilhada, não uma obrigação de produto; contar cada run uma vez e associá-lo às linhas que realmente cobre. O item #30 é uma obrigação de registrar o limite da prova.

A proposta contém 31 linhas candidatas para revisão, cobrindo os 29 critérios de comportamento/evidência do DoD; item #29 fica no mapa de gates. Há onze linhas com evidência parcial herdada de recibos DOM-010 anteriores, mas nenhuma foi revalidada no head atual nesta leitura. “Não verificado” significa ausência de prova conferida nesta decomposição, não falha do produto.

| Critério do plano | Consumer candidato | Evidência/disposição atual |
|---|---|---|
| 01 — Confirmar campo no schema V5 | Schema/decoder V5 | Fixture V5 válido; não cobre regra de campo ausente. |
| 02 — Campo ausente equivale a OFF | Projeção pública de configuração | Não verificado nesta decomposição. |
| 03 — Rejeitar formatos inválidos | Validador do endpoint/configuração | Não verificado nesta decomposição. |
| 04 — Controle aparece na aba Preços | Admin UI — formulário de preços | Admin browser #46341149900: controle encontrado e acionado no harness local. |
| 05 — Controle indisponível se fonte não satisfaz V5 | Admin UI — capacidade da fonte | Não verificado nesta decomposição. |
| 06 — Checkbox altera somente o rascunho | Admin UI/store de draft | Admin browser #46341149900 verifica draft sem write até Save (API em memória). |
| 07 — Mensagem explicativa apropriada | Admin UI — feedback de publicação | Harness verifica mensagens de sucesso/erro; suficiência do texto explicativo não auditada. |
| 08 — Parâmetro público não concede autorização | Endpoint público / limite de autorização | Não verificado nesta decomposição. |
| 09 — Publicar ON somente em fixture controlada | Admin publish action + ambiente de fixture | Fixture de Preview começa OFF; ON no teste é projeção local. PR #665 reporta ON manual no Preview. |
| 10 — Confirmar persistência e readback | Admin/configuração persistida | Readback local #46341149900 e Preview manual #665 (versões 4/5); não é prova de produção. |
| 11 — Solicitar projeção pública 0.2 | Cliente de dados do Viewer | Fonte Buyer/Viewer pede 0.2; Preview #665 renderiza após ON. |
| 12 — Schema 0.2 quando autorizado | Endpoint público / serializer | Render consistente com 0.2, mas corpo bruto da resposta não foi capturado. |
| 13 — Expor somente basePriceCents elegível | Projeção pública | Scalar basePriceCents validado pelo consumidor; projeção hosted completa não capturada. |
| 14 — Sem preço para módulo oculto | Projeção pública / filtro de elegibilidade | Não verificado nesta decomposição. |
| 15 — Sem preço para regra inválida | Projeção pública / validação de regra | Não verificado nesta decomposição. |
| 16 — Sem preço para valor zero | Projeção pública / validação de valor | Não verificado nesta decomposição. |
| 17 — Sem fallback de priceBook | Projeção pública / origem autorizada | Não verificado nesta decomposição. |
| 18 — Sem margens/regras administrativas | Projeção pública / whitelist | Não verificado nesta decomposição. |
| 19 — Solicitar projeção legada 0.1 | Cliente de dados do Viewer / request sem header | GET sem header 0.1 reportado em Preview #665. |
| 20 — 0.1 não contém preços | Endpoint público / serializer 0.1 | Resposta 0.1 sem basePriceCents reportada em Preview #665. |
| 21 — Desativar permissão na fixture | Admin configuração / draft OFF | OFF/readback manual no Preview #665; confirmar autorização/rota em revisão. |
| 22 — Publicar novamente | Serviço/ação autenticada de publicação | Publicação OFF/readback v5 reportada em Preview #665; sem autorização de produção. |
| 23a — Revogar preços após OFF | Projeção/endpoint público | Sem corpo hosted pós-OFF; resultado inferido do Viewer e da leitura manual. |
| 23b — Revogar o bloco de preço no cliente | Viewer UI após nova leitura | Viewer recarregado sem rótulo/valor após OFF na PR #665. |
| 24 — Cache no-store | Endpoint HTTP / response headers | Não verificado nesta decomposição. |
| 25 — Viewer remove bloco visual de preço | Viewer UI | Viewer recarregado sem bloco de preço após OFF na PR #665. |
| 26 — Dimensões continuam exibidas | Viewer layout | Não verificado nesta decomposição. |
| 27 — Rótulo distingue preço base de orçamento total | Viewer UI / texto | Preview #665 mostra rótulo “Valor base do módulo”. |
| 28a — Responsivo | Viewer em breakpoints suportados | Não verificado nesta decomposição. |
| 28b — Atualiza ao trocar seleção | Viewer state/selection | Não verificado nesta decomposição. |
| 30 — Registrar garantia local versus publicação real | Registro de evidência/revisão | Fronteira Preview versus produção descrita na PR #665; revisão independente pendente. |

**Revisão necessária antes de canonizar:** confirmar o consumidor real de cada linha nas fontes; decidir se critério pode ser provado por um gate compartilhado; validar os splits 09/23/28 e a unidade do item 30; mapear as 30 linhas do plano aos jobs/etapas e SHAs exatos; registrar aprovação/autorização onde aplicável. Até então, manter a amostra fora do denominator oficial e estados dos IDs inalterados. Minutos ativos, espera e retrabalho não foram capturados por esta leitura; não usar esta decomposição para calcular ritmo ou prazo.

## Reconciliação de evidência DOM-010 com PR #634 e recibo #665 (30/11)

A leitura do código e dos jobs exatos separa fixture local, fixture seed do Preview e interação manual hosted:

- No head #634 `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`, o job [Admin browser #46341149900](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46341149900/job/141592886435) passou, incluindo a etapa “Verify native v5 admin Save and exact readback”. `tests/admin-v5-save-browser.cjs` substitui `getUser()` por usuário Admin stub e atende `/api/configuration` com estado em memória e validação V5 local. O fluxo verifica ON/OFF como rascunho antes de Save, write e readback após reload, conflito, readback adulterado, e estados de erro 404/503. Isso sustenta o comportamento do formulário e do cliente contra uma API de teste; **não** prova Identity, Blob ou persistência hospedada.
- No mesmo head, [fixture-contract #46341149936](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46341149936/job/141592887273) passou as etapas de inspeção da fonte, contrato isolado da semente e atestação do marcador live para aquele deploy. A fixture grava somente com branch/PR/site/deploy/SHA permitidos, recusa registro existente e inicia em OFF; a função de preparação calcula também uma projeção ON local. O marcador live atesta `initialPricePublication=false`, não publica ON nem prova preço 0.2 hospedado.
- A [PR #665](https://github.com/EAKerber/MobiliPresenter2D/pull/665) registra a inspeção manual no Deploy Preview da mesma fonte #634: Admin ON/readback na versão 4 e Viewer com “Valor base do módulo — R$ 900,00”; depois OFF/readback na versão 5 e Viewer sem rótulo/valor após reload; GET sem cabeçalho retorna 0.1, sete módulos, sem `basePriceCents`. O consumidor fonte pede 0.2 e valida o scalar antes de renderizar, mas o corpo bruto hosted 0.2 não foi capturado. É evidência do Preview, não de produção.

**Impacto na tabela candidata:** critérios 01/04/06/07/10/21 têm cobertura parcial local/Admin; 09 e 22 têm prova de fixture OFF no Preview/ação ON-OFF reportada manualmente, enquanto ON na projeção foi calculada localmente. Critérios 11–13/19–20/23a–b/25/27 têm evidência parcial de consumidor e/ou Preview, com as ressalvas acima. Critérios 02–03/05/14–18/24/26/28a–b seguem sem prova ligada a esta cadeia. Critério 29: os dois jobs #634 citados passaram, mas não equivalem a executar toda a matriz DTO/endpoint/browser; não somar o mesmo run mais de uma vez. Critério 30 tem documentação da fronteira, ainda sem revisão independente. Nenhum item foi promovido a “done” nesta leitura; a amostra ainda depende de revisão independente e de verificar o mapeamento aos contratos ARC aplicáveis.

**Limite:** os jobs #634 são do head exato `d8695cfc`; #665 documenta uma observação manual nesse mesmo Preview. Nenhum é execução atual de main/development ou validação de produção. Esforço humano ativo, espera e retrabalho não foram medidos prospectivamente.

## Segundo recorte: Buyer DTO, consumidor e autorização (PR #621)

A PR [#621](https://github.com/EAKerber/MobiliPresenter2D/pull/621), head exato `b8f499b733b6bd87a922c3630317a11f4f5bbaf7`, alterou `app/core/published-buyer-projection.js` para preservar `dimension` na allowlist explícita de eventos e ampliou `app/tools/test-published-buyer-projection.js`: eventos authored width/height/depth e dependências passam pelo projection/consume roundtrip; `adminOnlyNotes` é removido. A regressão corrigiu uma perda concreta entre o contrato V5 e o consumidor, sem alterar o browser script nessa PR.

| ID candidato | Contrato × consumidor × critério atômico | Evidência/gate exato | Limite |
|---|---|---|---|
| TST002-buyer-private-grant | TST-002 × endpoint Buyer × negar antes do armazenamento quando faltar grant/sessão válida e falhar fechado em erro de sessão/Identity. | [Configuration endpoint authorization boundaries #46229455145](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46229455145/job/141241781525), job `configuration-boundaries`, etapa Buyer endpoint authorization boundary passou; o log também mostra o teste do DTO. | Harness com Identity, sessão e stores stubados/in-memory; não é confirmação de Identity ou Blob hospedados. |
| DOM001-buyer-event-dto-dimension | DOM-001 × projeção DTO Buyer × manter `dimension` e semântica do evento authored na allowlist, removendo campos internos desconhecidos. | Mesmo run/job #46229455145; `app/tools/test-published-buyer-projection.js` termina `PASS` no exact head. O diff da #621 adiciona asserções para três eixos, dependency/event wire roundtrip e remoção de `adminOnlyNotes`. | Teste de projeção local; não comprova recebimento de uma gravação Admin hospedada. |
| DOM001-buyer-detail-dimension-consumer | DOM-001 × detalhe do módulo Buyer × aplicar evento set-dimension e exibir largura ajustada de 1.100 mm no detalhe/fatos técnicos. | [Flow layout browser #46229455433](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46229455433/job/141241782286), job browser; log registra `M2D_BUYER_DIMENSION_CONSUMER PASS` no exact head #621. | Fixture V5 local/loopback, com rota `/api/buyer-configuration` interceptada. Não é a mesma gravação que passa pelo endpoint com grant. |

No mesmo PR, o boundary job confirma separadamente negação sem grant antes de abrir storage, expiração, erro de sessão/Identity e leitura autorizada em fixture; isso não compõe uma única transação com o browser. A auditoria de inventário ARC-13 #46229455169 e o plano/inventory consultivo #46229455089 também passaram no exact head, mas são gates compartilhados de proveniência/impacto, não novas obrigações funcionais. O conjunto de 12 Actions runs ligados à PR #621 concluiu com sucesso; não converter 12 checks ou o diff de +86/−10 em 12 unidades ou horas.

**Decomposição e status:** três linhas candidatas, para duas IDs do plano, cobrindo DTO, renderer e autorização. Evidência automatizada forte para o limite local e os gates separados; evidência hospedada não foi estabelecida. `DOM-001` e `TST-002` permanecem parciais no registro. As linhas não são ainda canônicas: precisam de auditoria independente contra o DoD integral de cada ID e seus consumidores. Esforço humano ativo, espera e retrabalho da PR #621 não foram registrados; duração calendário de criação→merge é excluída da estimativa.


## Por que o snapshot M2D não aparece nas PRs (reauditoria de workflow, 30/11)

A configuração atual explica a ausência sem indicar que o binário/grafo esteja faltando:

- `.github/workflows/development-m2d-ops-live-snapshot.yml` só dispara em `push` para `development`, com filtros do workflow, `tools/m2d_ops/**`, registro e `design-system/**`. O próprio job faz checkout explícito de `ref: development`, depois fixa Product `main`/`development` e Design System `main`, executa os testes próprios do M2D e captura o snapshot entre refs estáveis.
- `.github/workflows/development-test-impact-plan.yml` dispara em PR para `development`, mas seu job `plan` testa o seletor/inventário e calcula bundles afetados no SHA da PR. Não chama o snapshot M2D nem as etapas `snapshot/validate/reconcile/candidates/context`.
- Portanto, o run consultivo da PR #684 (#46363003458) não é uma execução do grafo. Isso é consistente com a implementação: chamar o workflow live tal como está numa PR produziria leitura fixada na branch `development`, não do head candidato. É um limite deliberado/real do desenho do workflow, não evidência de que a ferramenta seja indisponível.

**Implicação para o piloto:** para avaliar uma alteração da ferramenta/notas/registro, a captura confiável ocorre depois que a mudança chega autorizadamente a `development`; isso preserva comparação de refs ao vivo e não atribui ao candidato um snapshot da base. Se o processo exigir decisão do grafo antes da integração, será necessário um modo candidato separado que faça checkout do `pull_request.head.sha`, fixe o plano DS e leia as refs sem escrita; não reutilizar o job atual fingindo que cobre esse SHA. Não adicionar esse modo ou gate neste piloto sem desenhar e revisar a autoridade, os filtros e os artefatos. Até que exista tal modo, manter o plano PR como checagem de impacto e usar o snapshot M2D pós-integração como readback consultivo; a disposição humana por obrigação/aresta ainda é necessária.


## Recibo M2D pós-integração da PR #684 (30/11)

O push documental da PR #684 integrou como `development@0884fa530f36b0f8bf89d6e905eb7865364b0e63` e disparou o workflow live que não roda em PR. [Run #46363491365](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46363491365) terminou com sucesso; duração de workflow foi 25 s, exclusivamente tempo automático, nunca esforço humano.

| Sinal | Resultado no run | Interpretação |
|---|---|---|
| Pins exactos | Product main `7ed8afca55270793ba2e1efc1c29226c86624706`; Product development `0884fa530f36b0f8bf89d6e905eb7865364b0e63`; Design System main `9613116b85c6db560659bc3c396c3e6c0ac7a76c`. | O Product development pin coincide com o commit que integrou a PR; DS plan pin declarado exacto. |
| Inventário | 125 objetivos registrados; diff de árvore Product 552 caminhos, coincidente com `git diff --name-only` independente; refs estáveis durante captura. | Confirma snapshot estrutural reprodutível, não fechamento das 125 IDs nem denominador de obrigações. |
| Testes da ferramenta | 21 testes próprios de `tools/m2d_ops` passaram. | Testam M2D, não aceitação do produto. |
| Grafo | 10 arestas; 0 inválidas; 0 ciclos; cinco bites `slice_review_candidate`. | Estrutura válida. Três bites mantêm `asserted_dependency_pending` para TST-002, TST-004 e TST-022; candidatos não são autorização nem prontidão. |
| Artefato | #15351347296, SHA-256 `b2acc4d5a4b65eff618331b7524253c575615910794859b0223416a66dc5ce39`, retenção até 14 dias. | Arquivo auxiliar expira em 14/12; este recibo durável guarda o readback principal, não substitui inspeção do artefato. |

### Disposição semântica provisória das dez arestas

Esta é uma leitura `agent-readonly`, não a disposição humana prevista no procedimento. As cinco arestas `requires` citam dependências textuais da versão pinada do Plano v0.9 (TST-002→TST-001; TST-004→TST-001/002; TST-022→TST-002/004). Aceitáveis como relações entre objetivos; não significam que todo bite precise esperar fechamento completo do objetivo precedente. As cinco `consumes` apontam para fatias delimitadas: PR #661 local Admin→Buyer; PR #665 Preview DOM-010; run anterior de snapshot TST-001; crosswalk #641 TST-004; readback #647 TST-001/TST-004. A amostra anterior deste documento valida os limites locais/Preview de #661/#665; #641 mapeia os dois helpers às chamadas reais e #647 registra sobreposição, preservando os gates vizinhos. O run antigo citado pela aresta TST-001 é evidência histórica; o novo #46363491365 é a leitura atual dos mesmos pins/contagem/diff.

**Diagnóstico consolidado:** a ferramenta agora executou no ref integrado e verificou sua própria estrutura; o gargalo restante não é ausência de execução. É semântica ainda declarada por agente, avisos sem disposição humana, cobertura de apenas cinco IDs e artefato temporário. O ledger contém duas disposições `agent-readonly` e zero humanas. Nenhuma aresta ou bite fecha objetivo, aprova execução, altera gate crítico ou prova consumer hospedado. Próximo passo: revisão humana de cada aresta e bite com aceitação/rejeição/motivo, transformar links em recibos duráveis, ampliar por família e capturar minutos humanos prospectivos. O recibo automatizado de 25 s não é um ponto de produtividade.


## Meta operacional atualizada — piloto M2D e 125 IDs (30/11)

**Meta de prazo:** manter “até 10 dias úteis” como meta condicional para concluir as obrigações únicas dos 125 IDs. A evidência atual não a confirma: o registro tem 125 IDs (22 done, 33 partial, 70 unreviewed), mas o denominador contrato × consumidor × critério segue incompleto e esforço humano prospectivo segue não medido. Os 22/33/70 são estados de reconciliação do registro, não uma taxa de conclusão nem quantidade de obrigações.

**Última observação disponível:** M2D live snapshot run #39 (#46456956956) passou em Product `development@1e811fced8cfd93025e7ad7dcfa3c1918c83be32`, com Product `main@7ed8afca55270793ba2e1efc1e29226c86624706` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`; o pin do plano v0.9 corresponde a `59bb530b14172eb9772b9f89bb62272173f4381c`. O snapshot verificou 125 IDs, 22 testes unitários, leitura estável de refs, tree delta exato e 10 arestas declaradas no piloto (0 inválidas/ciclos); cinco fatias continuaram candidatas, com avisos em TST-002, TST-004 e TST-022. O arquivo de notas tem autoridade `agent_assertion_not_verified` e nenhuma disposição humana. O workflow levou somente tempo de automação. Artifact #15395838348, digest `sha256:d69640da52077f11eadf143f6c5b453228e61a09ad70665d572910c3f2f70a4f`, expira em 14/12/2026.

### Resultado exigido antes de recalcular o prazo

1. Fechar uma tabela única para os 125 IDs: cada linha vinculada ao contrato/trecho normativo, consumidor real, critério atômico de aceitação e gate/evidência aplicável. Um critério compartilhado gera uma obrigação por consumidor apenas quando o comportamento esperado é distinto; gate compartilhado é registrado uma vez e referenciado. Registrar ambiguidades, N/A e critérios sem consumidor com justificativa, sem descartá-los por inferência.
2. Fazer dupla revisão independente das linhas e dependências. Resolver divergências citando a fonte e mantendo estados desconhecidos até a decisão. M2D e o grafo continuam consultivos; `slice_review_candidate` não é aprovação nem autorização.
3. Começar registro prospectivo, por sessão, de minutos humanos ativos de reconciliação, implementação, documentação/evidência, validação e retrabalho. Pausar o contador ativo durante espera e anotar espera separadamente com causa e dependência. Duração de Actions, ciclo de PR, linhas alteradas e número de checks ficam fora do esforço humano.
4. Amostrar os cinco recortes M2D (TST-001, TST-002, DOM-010, TST-004, TST-022), ARC-03/ARC-10 e ao menos uma cadeia de implementação e uma documental. São estratos intencionais, não amostra estatística. Não extrapolar para 125 até haver cobertura das classes e dependências que restam.

### Regra de decisão da meta de 10 dias úteis

Calcular, por classe de trabalho, esforço remanescente usando taxas observadas em obrigações auditadas; somar gates compartilhados uma vez; converter para calendário com a capacidade humana realmente disponível e esperas/dependências observadas; adicionar 20% de reserva explícita para variabilidade. Usar a maior estimativa entre a projeção por classe e a projeção global. A meta só permanece plausível se o resultado total, incluindo dependências externas e gates obrigatórios, couber em 10 dias úteis sem reduzir controles críticos. Sem denominador reconciliado ou sem medição suficiente por classe, reportar “não estimável ainda”, em vez de extrapolar.

A reserva de 20% é uma regra de planejamento proposta para o piloto, não um intervalo estatístico. Recalibrá-la após observar dispersão e retrabalho; não usá-la para mascarar bloqueios.

### Sequência enxuta e critérios de parada

- **Fase A — tornar a base auditável:** fixar plano/registro e refs; consolidar as 125 linhas normativas; gerar ledger único e deduplicar gates. Saída: contagem de obrigações, cobertura de critérios/consumidores e fila de ambiguidades.
- **Fase B — validar método e medir:** revisar relações do grafo e recibos dos cinco recortes; medir sessões humanas e waits; corrigir só inconsistências que alterem ordenação, evidência ou unidade de trabalho. Saída: taxa por classe, distribuição/retrabalho e dependências abertas.
- **Fase C — executar por fatias coesas:** priorizar cadeia independente com maior valor e menores bloqueios; produzir recibo mínimo no PR e reconciliar registro após integração em development. Manter desenvolvimento como buffer e promover seletivamente.
- **Parar a fatia afetada** diante de ref instável, SHA divergente, relação inválida/cíclica, evidência contraditória, gate crítico falho, falta de autorização ou risco à estabilidade de main. Não acelerar removendo gates, misturando desenvolvimento/publicação/produção ou convertendo fila de PR em esforço.

**Registro inicial da medição:** nenhuma sessão humana foi reportada neste recibo; campos de minutos são desconhecidos, não zero. O próximo incremento deve começar o log prospectivo antes da análise/implementação da primeira obrigação. Revisar a cada cinco recibos completos; se a captura consumir mais que a decisão que informa ou não mudar a ordem do trabalho, simplificar o recibo sem perder identidade de obrigação, evidência, tempo ativo e espera.


## Adjudicação independente Admin→Buyer e readback do Preview (30/11)

O relatório MD-003 Admin→Buyer conserva a diferença entre cinco asserções observáveis e quatro agrupamentos das auditorias independentes. O julgamento provisório agrupa três cadeias candidatas: round-trip Admin; entrega local do mesmo fixture pela projeção até o preço renderizado no Buyer; e fronteira separada de concessão do Buyer, ainda UNKNOWN. Nenhuma entra no denominador canônico antes do manifesto contrato × consumidor × critério; ARC por cadeia também permanece UNKNOWN. Escrita/leitura e projeção/renderização permanecem subasserções, sem contagem automática como obrigações distintas.

Na captura inicial do Preview #634 (d8695cfc, deploy 6b0cdf6fdb1c1999eb5bd562), a sessão autenticada apenas carregou o editor de hierarquia V5; nenhuma configuração foi salva naquela observação. Um readback posterior controlado está registrado no adendo abaixo. As fontes da amostra local #661 mantêm os mesmos blobs em development@5806b0b; os runs continuam históricos, não uma execução do head atual. Minutos ativos, espera e retrabalho continuam não medidos.


## Auditoria semântica do ledger candidato (30/11)

Relatório da auditoria independente: `docs/architecture/metrics/md-003-candidate-ledger-audit-2026-11-30.md`. Ela confirma que DOC-001–003 têm critérios já extraídos; OPS-NET-002 tem procedimento condicional com saída de cancelamento justificado; os cinco RM são propostas de método; e dez relações do piloto M2D não representam dez revisões humanas. A varredura encontrou 82 referências adicionais a IDs, normalizadas de 37 sufixos/ranges abreviados. Continuam apenas candidatos de interpretação, não edges ou bloqueios aceitos. Nenhum estado dos 125 IDs foi alterado.


## Classificação candidata do denominador (30/11)

Relatório: `docs/architecture/metrics/md-003-denominator-classification-2026-11-30.md`. A leitura independente classificou os 125 itens em trabalho meta, propostas ainda não aprovadas, engenharia de teste/gates e candidatos de comportamento. Essa separação não cria pesos nem fecha o denominador contrato × consumidor × critério. Estados 22/33/70, consumidor/gate unreviewed e esforço humano não medido permanecem inalterados.

O M2D live snapshot run #40 (#46459640468) confirmou o SHA integrado `0f9e1756e28d75a9cfa8ba789c060352c07e73d9`, 22 testes unitários, 125 IDs e 10 relações estruturais declaradas; sem inválidas ou ciclos. Artifact #15398665921, digest `sha256:625ab94aab627605e8896acaef8c0af54b3cfba37077e1996a046059883b2af3`, expira em 14/12/2026. A fonte de notas continua `agent_assertion_not_verified`, sem disposição humana.


## Adendo: readback hospedado posterior do Preview #634 (30/11)

Este adendo complementa a captura inicial acima; a observação de login continua correta para aquele momento, mas já não descreve todo o trabalho hospedado realizado depois. O crosswalk `docs/architecture/ci/dom-012-viewer-public-consumer-crosswalk-2026-11-30.md`, integrado pela PR #700 em Product development `86c09642af246bdbda26737f9f525b8f22d6f499`, e o recibo atualizado `md-002-dom010-preview-slice-2026-11-30.json` registram o readback posterior no Preview #634, deploy `6b0cdf6fdb1c1999eb5bd562`, fonte `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`.

Foram exercitados dois ciclos autenticados de ON→salvar/recarregar/ler de volta→OFF→salvar/recarregar/ler de volta. A configuração terminou em V5 versão 9, publicação OFF. Durante ON, o Viewer público renderizou o preço base do módulo 01. A chamada GET sem cabeçalho retornou `PublicModulePresentation2D 0.1`, sete módulos e sem `basePriceCents`; após o OFF final e reload, o Viewer não mostrou o preço. Nenhum estado de produção foi lido ou escrito.

**Limite de separação:** isso é evidência não produtiva de DOM-010 e do consumidor público Viewer. Não chamou `/api/buyer-configuration`, não validou Identity nem a concessão privada do Buyer, e não capturou o corpo bruto da projeção 0.2. Portanto, a terceira cadeia privada Admin→Buyer continua UNKNOWN; TST-002/DOM-001 continuam parciais e DOM-010/DOM-012 também não são fechados. Minutos ativos, espera e retrabalho não foram medidos.


## Recibo M2D pós-integração da PR #708 (30/11)

A integração documental da PR #708 chegou a `development@1b7c322791b5220ab9410752aeacab5182516570`. O workflow M2D live snapshot [run #46489619000, execução #52](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46489619000) concluiu com sucesso no SHA exato. Durante a captura, Product `main@7ed8afca55270793ba2e1efc1e29226c86624706`, Product `development@1b7c322791b5220ab9410752aeacab5182516570` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c` permaneceram estáveis; o pin do plano v0.9 foi `59bb530b14172eb9772b9f89bb62272173f4381c`.

| Sinal | Resultado | Interpretação |
|---|---|---|
| Inventário estrutural | 125 IDs registrados; refs lidas de forma estável. | Não fecha o denominador contrato × consumidor × critério. |
| Testes da ferramenta | 22 testes próprios de `tools/m2d_ops` passaram. | São testes do M2D, não testes de aceitação do produto. |
| Grafo piloto | 10 arestas declaradas; 0 inválidas; 0 ciclos. | Cinco recortes continuam `slice_review_candidate`; avisos de dependência declarada permanecem em TST-002, TST-004 e TST-022. Disposição humana: zero. |
| Artefato | #15410958975; SHA-256 `b583ba334bd0713302ffd0db7032a83daecfcb5545c09b8994e24534be46bc0b`; expira em 14/12/2026. | Evidência auxiliar temporária; este recibo preserva o readback principal. |

**Limite:** execução e estrutura consultivas não aprovam arestas, não fecham IDs, não demonstram esforço humano nem sustentam uma previsão. A duração do workflow é automação. A próxima etapa continua sendo disposição humana rastreável por candidato e medição prospectiva de minutos ativos, espera e retrabalho.


## Recibo M2D pós-integração da PR #709 (30/11)

O snapshot live [run #46492163887, execução #53](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46492163887) concluiu com sucesso no Product `development@8f90efcebcd13a8530f373be924de0ec545af7bd`, posterior à integração da PR #709. Leu Product `main@7ed8afca55270793ba2e1efc1e29226c86624706` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`; o pin do plano permaneceu `59bb530b14172eb9772b9f89bb62272173f4381c`. O job confirmou a janela estável das refs antes e depois da captura.

| Sinal | Resultado | Interpretação |
|---|---|---|
| Inventário estrutural | 125 IDs registrados; captura concluída com pins estáveis. | Não fecha o denominador de obrigações contrato × consumidor × critério. |
| Testes da ferramenta | 22 testes próprios de `tools/m2d_ops` passaram. | Não são testes de aceitação do produto. |
| Grafo piloto | 10 arestas declaradas; 0 inválidas; 0 ciclos. | Cinco bites seguem `slice_review_candidate`; TST-002, TST-004 e TST-022 têm avisos de dependência declarada; disposições humanas: zero. |
| Artefato | #15411209398; SHA-256 `5c1f5979cf9d5e741b9ef0cf02788c76959c176ae2810293d99129d8a8621b5b`; expira em 14/12/2026. | Evidência auxiliar temporária; este recibo mantém a leitura principal. |

**Limite:** run estrutural consultivo não aprova dependências, não valida Admin/Buyer, não fecha IDs e não mede esforço. Os runs funcionais da PR #661 permanecem históricos, sem repetição no head atual. O próximo passo é continuar a adjudicação das obrigações e registrar esforço humano prospectivamente, com espera e retrabalho separados.

## Recibo M2D após a integração da PR #710 (30/11)

O snapshot live [run #46494315264, execução #54](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46494315264) concluiu com sucesso em Product `development@d7370ddb11cb63e546b4c004621226c904446cf5`. Durante a captura, Product `main@7ed8afca55270793ba2e1efc1e29226c86624706`, Product `development@d7370ddb11cb63e546b4c004621226c904446cf5` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c` permaneceram estáveis. O pin do plano v0.9 foi `59bb530b14172eb9772b9f89bb62272173f4381c`.

| Sinal | Resultado | Interpretação |
|---|---|---|
| Inventário estrutural | 125 IDs registrados; 561 caminhos de diferença entre as árvores Product; a lista coincide exatamente com o `git diff --name-only` independente. | Confirma somente a leitura estrutural e sua reprodutibilidade; não fecha o denominador contrato × consumidor × critério. |
| Testes da ferramenta | 22 testes próprios de `tools/m2d_ops` passaram. | São testes da ferramenta M2D, não testes de aceitação do produto. |
| Grafo piloto | 10 arestas declaradas; 0 inválidas; 0 ciclos. | BT-TST-60 continua `slice_review_candidate`, com aviso `asserted_dependency_pending` de TST-022 e sem bloqueador externo. Não é aprovação humana nem fechamento de TST-022. |
| Artefato | #15414225669; SHA-256 `99a398e391de9a81ef72eb69a105f2aa6295972f18e8b784d2bf4bfa7c73a167`; expira em 14/12/2026. | Evidência auxiliar temporária; este recibo preserva a leitura principal. |

**Limites:** o snapshot confirma refs estáveis, a consistência estrutural e os testes da ferramenta. Não valida os consumidores funcionais, não aprova relações do grafo, não fecha objetivos nem mede minutos ativos, espera ou retrabalho. O run #46494315382 no mesmo SHA foi um evento `push`: inventário passou, mas o job `plan` foi pulado. A evidência de TST-022 permanece limitada ao job plan bem-sucedido no head exato da PR #676, conforme registrado acima; esse recorte não demonstra a matriz completa de impacto.



## Reavaliação ARC-13 e snapshot posterior à PR #712 (30/11)

A revisão independente da amostra ARC-13 encontrou divergência sobre agrupar ou separar os três textos visíveis da navegação. A decisão do recorte revisado é separá-los: `navigation.environments`, `navigation.howItWorks` e `navigation.about` são valores distintos, e o teste de fonte os verifica separadamente. Compartilhar fonte e gate reduz execuções duplicadas, mas não combina critérios que podem falhar individualmente. A amostra v2 em `md-002-arc13-menu-theme-sample-v2-2026-11-30.json` substitui a contagem candidata de 15 por **21 linhas** (sete critérios por rota). Isso não altera o denominador completo nem constitui aprovação humana.

Na revalidação exata de Product `main@7ed8afca55270793ba2e1efc1e29226c86624706`, Product `development@f1cf2ceef700fbd4da72fb3e0036820204cd0025` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`, 32/32 comparações disponíveis de blobs de 17 caminhos de fonte, workflow e prova coincidiram. O readback não prova execução dos gates ARC-13 no head atual.

A auditoria também mantém duas lacunas visíveis no mapa de prova:

- O teste de contrato verifica conteúdo Auto/Escuro, mas não compara o texto visível depois de mudar para Claro. O gate de navegador verifica o `aria-label` e a presença do controle, não o texto visível desse estado.
- O teste de contrato verifica `aria-label` e `title`; o gate de navegador público verifica o `aria-label`, não o `title`.

Os gates ARC13-INTEGRITY e DEV-PUBLIC-NAV continuam sem resultado de head atual nesta amostra. O NAV-005 do `main` não conta como gate para uma PR destinada a `development`. A amostra permanece candidata, limitada a três páginas públicas; ARC-04, Viewer, Admin/Configurador, outras strings localizáveis, aprovação humana e esforço prospectivo ficam fora.

### Evidência atual do recorte de impacto TST-022

A PR #712 executou o gate consultivo de impacto no head exato `e23784209a6a71317cc4798fd4d0fd3a8de34643`: run [#46497668706](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46497668706), job `plan` e `inventory` concluídos com sucesso; o job `plan` validou o mapa de impacto, os casos históricos e os bundles. A PR alterou apenas documentação e registro, então a execução atualiza a evidência do seletor sobre o mesmo código e testes do head integrado `f1cf2ceef700fbd4da72fb3e0036820204cd0025`. No push pós-integração, run #603 passou apenas `inventory`; `plan` foi pulado pelo trigger.

O M2D live snapshot pós-integração [run #46497866562, execução #55](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46497866562) passou em `development@f1cf2ceef700fbd4da72fb3e0036820204cd0025`, com Product `main@7ed8afca55270793ba2e1efc1e29226c86624706` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c` estáveis.

| Sinal | Resultado | Interpretação |
|---|---|---|
| Inventário estrutural | 125 IDs; 562 caminhos de diferença Product; igualdade com a comparação independente de caminhos. | Confere estrutura e snapshot, não fecha o denominador. |
| Testes da ferramenta | 22 testes próprios de `tools/m2d_ops` passaram. | Não são testes de aceitação do produto. |
| Grafo piloto | 10 arestas declaradas; 0 inválidas; 0 ciclos. BT-TST-60 permaneceu `slice_review_candidate`, aviso de dependência de TST-022 e sem bloqueador externo. | Cálculo consultivo; sem decisão humana e sem fechamento integral. |
| Artefato | #15414992643; SHA-256 `4ee2e05b8c167e5574d6698013250b4130131898cfc590eb6d6994dae0bd8260`; expira em 14/12/2026. | Evidência auxiliar; o recibo preserva o resultado. |

**Limites:** a execução #602 fortalece a evidência da fatia de seletores e caminhos históricos, mas não fecha TST-022 nem comprova todos os consumidores, riscos e assertions. A execução #55 também não aprova arestas, comportamento de produto, a amostra ARC-13 ou qualquer ID completo. Nenhuma captura mediu minutos humanos ativos, espera ou retrabalho; a previsão continua sem base.


## Current ARC-13 theme gate readback (2026-11-30)

The bounded 21-row sample in `md-002-arc13-menu-theme-sample-v2-2026-11-30.json` remains a historical candidate set. Its earlier note that visible light-mode text was unasserted is superseded for the current bounded scope by the evidence below; the original sample is retained unchanged for provenance.

- Product `main` remains `7ed8afca55270793ba2e1efc1e29226c86624706`; Product `development` is `fd2a6065b66f6a85939ff6407d1b994766cf4b85`; Design System `main` remains `9613116b85c6db560659bc3c396c3e6c0ac7a76c`. Current development tree `e7a449bc1a17c364c3353c5a4f59138147168227` is identical to the PR #716 head tree.
- The exact-tree public NAV gate run #150 (Actions run `46503013553`, PR head `e7c23b73f243d91516aff8adf5cd59a4eff5fd54`) passed 124 scenarios in Chromium and WebKit. It checks the visible Auto/Claro/Escuro label and the matching dynamic `aria-label` and `title` during automatic and explicit theme changes.
- The ARC-13 provenance and determinism run #377 (Actions run `46502228088`) passed on `d9f5cbfb1495d4217eeba4c490a0defa4ae6ee98`. The only tree change from that head to current development is the public-navigation browser test file; the ARC-13 workflow inputs, including `tests/ui-theme-contract.cjs`, are unchanged.
- The current candidate coverage gap for visible mode copy and dynamic accessible name/title is closed for this bounded sample. This does not create human dispositions, approve all 21 candidates, establish the full 125-ID effort denominator, or close MD-002.

The exact pin and run evidence is in `md-002-arc13-theme-gate-readback-2026-11-30.json` (blob `6374a94866628f9c2a27da46a85b553e998ee9f2`).

## Delegated disposition and current readback of the ARC-13 sample (2026-11-30)

The delegated read-only judge reviewed the historical v2 sample (21 rows: three public routes × seven criteria) against Product `development@4a91df85626838b78ca296a7d585a64f02056207`. The bounded decision is to accept all 21 as **supported for the working inventory**. This is a technical disposition under the user's delegated judgment instruction; it is not a human approval, a canonical full-scope denominator, or completion of any full plan ID. The old sample and its earlier evidence states remain unchanged.

Current evidence: ARC-13 inventory run [#46502228088](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46502228088) passed on `d9f5cbf`. The exact current development diff contains only documentation and the public-navigation browser test; ARC-13 workflow and its own relevant inputs did not change. Development browser run [#46506016758](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46506016758) passed on the exact current SHA `4a91df85626838b78ca296a7d585a64f02056207`, with 124 Chromium/WebKit scenarios, including all three visible navigation labels on the public route matrix. The current source readback confirms 15/15 main pins; in development, 15 sample pins still match and two test pins were superseded by later theme/menu and visible-link assertions. Exact source/test/workflow blobs are in the new disposition artifact.

Counting rule: keep each visible navigation key × route as a distinct acceptance fact, but count the shared header/control implementation and each shared workflow only once for effort. The 21 rows do not represent 21 of the 125 plan IDs; the explicit row-to-ID crosswalk remains to be made. The current register has 125 unique IDs with reconciliation states 22 done, 34 partial, 69 unreviewed at the pinned ref. These are state counts, not a completion percentage. A data-quality check found that the aggregate embedded beside M2D run #53 (head `8f90efc`) said 22/33/70 even though direct counting of entries on that same SHA already gives 22/34/69. This PR corrects only that aggregate and pins its source ref; it changes no per-ID status. Run #53 remains a dated M2D result, not an exact-head gate for the current development SHA.

Effort remains unmeasured: active, waiting and rework minutes are null; no unique-obligation denominator supports a forecast. The ten-day target remains unsupported. Next, establish the row-to-register-ID crosswalk and continue with a separate Viewer/publication consumer slice; keep ARC-04 visual evidence separate.

Evidence artifact: `docs/architecture/metrics/md-002-arc13-candidate-disposition-2026-11-30.json`.


## ARC-13 row-to-register crosswalk (2026-11-30)

The 21 bounded public menu/theme rows are linked many-to-many as evidence for LOC-001 and LOC-002; the 12 static page rows also support LOC-004, and the 9 dynamic menu/theme rows support LOC-005. This is not a 1:1 mapping to 21 of the 125 IDs. LOC-003 is the already-completed foundation; LOC-006 (Admin/Configurator), ARC-04 visual equivalence, and GIT-014 are not inferred from this sample. No per-ID status, denominator, or effort state changed. The exact row mapping and limits are recorded in `docs/architecture/metrics/md-002-arc13-register-crosswalk-2026-11-30.json`.

The next narrow action is a fresh exact-development run of the existing Viewer lifecycle/navigation gate; its lifecycle assertions already exist, so no duplicate source/test code is proposed. After that, use one exact-head hosted Preview batch for the public projection boundary and keep DOM-010/012 partial until their full DoD is evidenced.


## Adjudicação de 26 textos runtime do Admin (30/11)

O recibo aditivo `docs/architecture/arc13/loc006-admin-runtime-copy-adjudication-2026-11-30.json` registra o parecer de fonte sobre 26 ocorrências candidatas em Product `development@791af7d90a628f62489298cc6c7e8bb8692a8695` (tree `7ac5c244219fbd2bb8bfdaa074e7f2164d38616a`). A classificação provisória separa 23 rótulos/templates fixos do catálogo Admin, um nome editável de material vindo da configuração V5 e duas ocorrências mistas entre template de interface e rótulos de entidades. Os dois casos mistos permanecem em revisão.

O scanner `tools/arc13/scan-ui-inventory.py` continua emitindo `unreviewed` para esses sinks e ainda não oferece uma entrada determinística de pareceres revisados. Portanto, o parecer não altera os 26 registros gerados, as contagens canônicas, o denominador ou o estado parcial de LOC-006. O passo seguinte é recapturar a linhagem no head exato atual, especificar e validar o overlay reproduzível, e só então promover classificações em lote. O recibo de linhagem anterior permanece intacto; este artefato corrige aditivamente seus pins de fonte, a aritmética da fila e o alcance do readback hospedado.

O Admin autenticado foi revisado anteriormente no Preview #634 em fonte `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`; isso substitui a afirmação antiga de que não houve leitura autenticada naquele preview, mas não comprova o head atual. Não é necessário pedir novo login para repetir esse resultado histórico.


## Pós-integração do overlay LOC-006 e refresh da fila (30/11)

A PR [#722](https://github.com/EAKerber/MobiliPresenter2D/pull/722) foi integrada por squash em Product `development@508212aeb428c74eeababf9d9c375a8c4b23ec7c`. No head exato da PR, o ARC-13 [run #46516542164](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46516542164) passou com o validador novo; o plano de impacto [run #46516542428](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46516542428) passou. Após a integração, ARC-13 [run #46516875689](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46516875689) e plano [run #46516875620](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46516875620) passaram no head atual. O validator exige IDs únicos, ocorrência e fonte exatas, receipt de origem intacto e classificação gerada ainda `unreviewed`; o inventário permaneceu reproduzível.

O overlay registra 23 textos fixos `ui-visible`, um rótulo de material autorável no V5 e dois valores mistos retidos como `unknown`. O inventário automático permanece com 1.035 ocorrências não revisadas, incluindo 263 associadas ao Admin; nenhum estado global ou per-ID foi promovido no gerador. O refresh exato `docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2127Z.json` corrige a validação embutida obsoleta de 248: os arrays contêm 245 IDs únicos (grupos runtime 26 e configuração 15, não 27/16) e reconcilia os candidatos sem link exato: 24 foram resolvidos pelo overlay, dois continuam retidos e a fila restante tem **221 candidatos**. A composição é 174 textos/acessibilidade, 15 de configuração do produto, 8 diagnósticos, 15 referências técnicas, 2 símbolos, 2 runtime mistos retidos e 5 formatações dinâmicas.

Product `main@7ed8afca` e Design System `main@9613116` permaneceram inalterados. A leitura autenticada do Admin no Preview #634 segue limitada ao source SHA histórico `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`; não prova o head atual e não exige novo login. Minutos ativos, espera e retrabalho continuam não medidos; LOC-006 permanece parcial.


## Segundo overlay LOC-006 e fila atualizada (30/11)

A PR [#724](https://github.com/EAKerber/MobiliPresenter2D/pull/724) integrou o segundo lote de revisão e generalizou o validador para múltiplos overlays independentes. O head exato `ed6157c3fd7443dac54ab4eb79ffdbb1eef35911` passou ARC-13 [run #46518997312](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46518997312), incluindo validação dos dois overlays, e plano [run #46518997164](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46518997164). Após a integração, Product `development@24c5c775da6b7fe94a3c0cdd4121f598a3cc79fc` passou ARC-13 [run #46519173241](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46519173241) e plano [run #46519173135](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46519173135).

As duas camadas registram 41 IDs: 34 com disposição classificada e 7 retidos como `unknown`. O inventário gerado permanece em 1.035 itens, todos `unreviewed`; os 263 itens associados ao Admin também permanecem assim. O refresh `docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2140Z.json` fixa o estado exato: a fila caiu para **211 candidatos** (174 de interface/acessibilidade, 5 de configuração do produto retidos, 8 diagnósticos, 15 referências técnicas, 2 símbolos, 2 casos runtime retidos e 5 formatações dinâmicas). O gate validou as ocorrências selecionadas, as fontes e os receipts sem alterar o inventário.

Product `main@7ed8afca` e Design System `main@9613116` continuam intactas. A revisão autenticada do Admin segue limitada ao Preview #634 e ao SHA histórico já registrado; minutos ativos, espera e retrabalho continuam não medidos. LOC-006 permanece parcial.

## Correção de validação do terceiro overlay e fila LOC-006 (30/11)

A revisão pós-merge detectou que a PR [#726](https://github.com/EAKerber/MobiliPresenter2D/pull/726) incluiu o terceiro overlay nos filtros de caminho do ARC-13, mas não na lista de comandos do validador. Assim, seu run #46522327281 passou validando apenas os dois overlays anteriores; não é evidência para os 129 candidatos novos. A descrição da PR foi corrigida.

A PR [#728](https://github.com/EAKerber/MobiliPresenter2D/pull/728) corrigiu os SHA-256 das fontes e acrescentou a chamada de validação ausente. No head exato `31757c94681a412cc9df8236413bbd41088a77ae`, o ARC-13 [run #46524632634](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46524632634) validou explicitamente os três overlays; o plano [run #46524632589](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46524632589) também passou. A integração deixou Product `development@50c63841c0a2b3453f0f8519bd09fd376cbeb850`. A linhagem corrigida [`docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2214Z.json`](https://github.com/EAKerber/MobiliPresenter2D/blob/development/docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2214Z.json) é a referência atual de pins e validação.

Os três overlays cobrem 170 IDs: 163 classificados e 7 retidos como `unknown`. O inventário gerado permanece com 1.035 entradas `unreviewed`, incluindo os 263 itens associados ao Admin. A fila atual segue em **82 candidatos**: 45 de interface/acessibilidade, 5 de configuração do produto mantidos em espera, 8 diagnósticos, 15 referências técnicas, 2 símbolos, 2 casos runtime mantidos em espera e 5 formatações dinâmicas.

Product `main@7ed8afca55270793ba2e1efc1c29226c86624706` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c` permanecem inalteradas. O login do Preview #634 continua associado ao source SHA histórico `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`; isso não prova acesso autenticado no head atual. Minutos ativos, espera e retrabalho não foram medidos. LOC-006 permanece parcial.


## Quarto overlay LOC-006 e fila atualizada (30/11)

A PR [#730](https://github.com/EAKerber/MobiliPresenter2D/pull/730) integrou 18 disposições exatas: 6 identificadores/referências, 2 mensagens de estado, 2 rótulos de interface e 8 destinos diagnósticos. A categoria `diagnostic` registra o papel do sink; não transforma mensagens recebidas da Identity/API ou detalhes de validação em copy fixa. O head exato `7bed9b3f368b9b1ec3579292599cd2b4def954a8` passou ARC-13 [run #46525721074](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46525721074), que validou explicitamente quatro overlays, e o plano [run #46525720842](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46525720842).

Os quatro overlays cobrem 188 IDs, com 181 disposições classificadas e 7 retidas como `unknown`. O inventário gerado continua com 1.035 entradas `unreviewed`, incluindo as 263 associadas ao Admin. A fila caiu de 82 para **64 candidatos**: 35 de interface/acessibilidade, 5 de configuração mantidos em espera, 15 referências técnicas, 2 símbolos, 2 casos runtime mantidos em espera e 5 formatações dinâmicas. Os oito sinks diagnósticos anteriores foram classificados como tal, sem afirmar copy fixa.

A linhagem atual [`docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2222Z.json`](https://github.com/EAKerber/MobiliPresenter2D/blob/development/docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2222Z.json) fixa esses números e os pins. Product `main@7ed8afca55270793ba2e1efc1c29226c86624706` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c` permanecem inalteradas. LOC-006 segue parcial; esforço ativo, espera e retrabalho não foram medidos.


## Quinto overlay LOC-006 e fila atualizada (30/11)

A PR [#732](https://github.com/EAKerber/MobiliPresenter2D/pull/732) integrou 30 disposições delimitadas: 14 referências DOM, 2 símbolos de ordenação, 1 estado numérico do paginador, 1 dado de email autenticado, 2 rótulos fixos, 7 conteúdos editáveis V5 e 2 nomes comerciais de catálogo. O polyfill genérico de `replaceChildren` foi mantido em `unknown`/held por poder receber qualquer valor.

O head exato `d5b283c420049d7e9d9cc58b7df07a7b354e1fc9` passou ARC-13 [run #46527893920](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46527893920), que validou os cinco overlays, e o plano [run #46527894198](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46527894198). Após o squash, Product `development@a5fb536d9925b9e6d97c68b0389ff1d9a1a2e171` foi confirmado por comparação remota.

Os cinco overlays cobrem 218 IDs: 210 classificados e 8 retidos. O inventário gerado continua com 1.035 registros `unreviewed`, incluindo os 263 associados ao Admin. A fila caiu de 64 para **35 candidatos**: 24 de interface/acessibilidade, 5 de configuração em espera, 1 polyfill retido, 3 formatações dinâmicas e 2 casos runtime mistos em espera. A linhagem [`docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2235Z.json`](https://github.com/EAKerber/MobiliPresenter2D/blob/development/docs/architecture/arc13/loc006-admin-current-candidate-lineage-2026-11-30T2235Z.json) fixa as contagens e pins.

Product `main@7ed8afca55270793ba2e1efc1c29226c86624706` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c` permanecem inalteradas. LOC-006 continua parcial. Minutos ativos, espera e retrabalho não foram medidos.

## Readback M2D #101 e encerramento da sincronização derivada (2026-12-02)

A última execução do modelo legado, [run #101](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46798892826), capturou Product `main@7ed8afca55270793ba2e1efc1e29226c86624706`, Product `development@8f8df51bb5e1af8a1c404ed3a6e86c11dcc8c09f` e Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`, com pin do plano `59bb530b14172eb9772b9f89bb62272173f4381c`. O run passou snapshot e 27 testes da ferramenta; validou 125 IDs, 10 arestas declaradas, zero arestas inválidas/ciclos e cinco fatias consultivas. A reconciliação registrada naquele snapshot era 22 concluídos, 41 parciais e 62 sem revisão; são contagens de estado, não percentual de esforço. O artefato auxiliar `15564693037` (`sha256:430ab344691d1686ea9834ba7151f6608ec3927d9118a1c1e3c0a291c530950c`) expira em 16/12/2026.

## Auditoria e transição do readback automático (2026-12-02)

A auditoria do Product `development@e3dfd6fcdb52d7592c056d1fc18cec9678f5d231` encontrou um único consumidor executável das chaves derivadas `latestReadback` e `registerReconciliation`: o próprio workflow `development-m2d-ops-live-snapshot.yml`, que as escrevia após comparar a projeção `--output-only` com o sincronizador legado. `ops.py` calcula os dados a partir das fontes e não consome esses campos; nenhum consumidor de runtime do produto foi encontrado. Os testes do sincronizador verificam tanto o modo sem escrita quanto a compatibilidade, equivalência e idempotência do modo legado.

Os runs #99 (`46793667827`), #100 (`46796108245`) e #101 (`46798892826`) projetaram artefatos reais no runner e confirmaram igualdade com a gravação legada. Isso cobre três capturas consecutivas, sem provar qualquer escopo futuro. A identidade, integridade e validade dos artefatos foram conferidas; as saídas não promovem estados arquiteturais nem decisões humanas. Como o ponteiro persistido era uma representação derivada do estado corrente, a última captura foi registrada acima como recibo histórico versionado antes da retirada dessas chaves do registro.

Nesta entrega, o workflow passa a validar e exibir a projeção sem escrita, sem permissão de conteúdo para escrita, sem comparar com campos persistidos e sem criar commits. O resumo e o artefato de 14 dias servem para inspeção operacional; decisões e provas necessárias depois da retenção ficam nos recibos versionados e nas PRs aplicáveis. O modo legado permanece disponível e testado para rollback manual. O comportamento pós-integração deverá ser confirmado no primeiro run do workflow após a mudança; até lá, essa parte permanece pendente.
