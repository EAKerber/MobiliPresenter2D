# M2D Operations V5: roteiro e recibo do piloto de medição

**Escopo:** orientar a revisão humana dos cinco recortes do piloto e coletar dados para recalibrar o Plano Diretor v0.9. Este documento é procedimento consultivo. Não autoriza execução, merge, publicação ou produção; não altera gates nem substitui aprovações existentes.

## Resposta sobre a ferramenta

O repositório já contém a ferramenta M2D Operations V5, o grafo de dependências e a semântica de recortes em `docs/architecture/m2d-operations/` (PRs #670 e #672). O snapshot de 30/11 executou o grafo: 11 relações, zero inválidas e zero ciclos. Não há evidência de que falte instalar outra ferramenta.

O que faltou foi transformar a saída consultiva em rotina de revisão e recibo. Use este roteiro e preencha um recibo por recorte. O grafo informa dependências; a pessoa revisora decide aplicabilidade, escopo e autorização. Não apague avisos para fazer um recorte parecer pronto.

## Diagnóstico do uso atual

O uso do grafo não falhou por ausência da ferramenta: o workflow `.github/workflows/development-m2d-ops-live-snapshot.yml` executa `snapshot`, `validate`, `status`, `reconcile`, `candidates` e `context`; também falha diante de pin divergente, aresta inválida ou ciclo. O limite está depois do cálculo:

- As notas `tools/m2d_ops/pilot-v5-notes.json` declaram `authority: agent_assertion_not_verified`. As 11 arestas são entradas declaradas/revisadas no arquivo, não descoberta independente pelo programa.
- O estado `slice_review_candidate` é consultivo. Os cinco recortes não têm, no snapshot, uma disposição humana registrada por recorte; três mantêm avisos de dependência do objetivo completo.
- A execução salva observação e relatórios em artefato de Actions com retenção de 14 dias. Isso ajuda a reproduzir a captura por um período curto, mas não é um recibo durável no registro.
- O recibo atual não mede minutos ativos, espera ou retrabalho. Portanto, nem grafo, PR cycle time, nem checks permitem calcular esforço observado.

**Falha de método identificada:** calcular dependências foi confundido com concluir a revisão operacional. A correção de piloto é exigir revisão humana rastreável, registrar justificativa/resultado em fonte durável e medir esforço prospectivamente. Não tornar o workflow obrigatório ou ampliar seu poder de bloqueio antes de validar essa rotina e conhecer a política efetiva de checks.

## Passos por rodada

1. **Fixar a observação:** anotar ID da observação, SHA do commit, refs e blob do Plano v0.9. Confirmar que as refs ficaram estáveis durante a coleta. Se mudaram, atualizar a observação antes de interpretar.
2. **Executar e inspecionar o grafo:** registrar relações `requires` e `consumes`, origem e justificativa de cada relação aceita ou rejeitada, dependências ausentes, ciclos e arestas inválidas. Ciclo, aresta inválida, pin divergente, ref instável ou dependência sem resolução interrompem a interpretação daquele recorte; preserve o estado desconhecido e investigue.
3. **Definir obrigações únicas:** decompor cada ID em linhas de **contrato × consumidor real × critério de aceitação**. Anexar provas e gates relevantes à linha. Se o mesmo teste/gate cobre várias linhas, registrar sua execução uma vez e referenciar o resultado; não multiplicar o trabalho pelo número de consumidores.
4. **Revisar o limite do recorte:** para `scope_kind: slice`, escrever o que está dentro e fora e manter `objective_completion_claim: false`. Registrar avisos de dependência do objetivo completo. `slice_review_candidate` significa apenas candidato a revisão, nunca pronto para executar ou aprovado.
5. **Mapear prova e gate:** para cada obrigação, registrar consumidor observado, critério, teste/gate, SHA exato testado, resultado e link. Diferenciar checks automáticos, revisão humana, Preview, publicação e produção. Preview ou fixture local não prova produção.
6. **Medir esforço separado do tempo decorrido:** registrar minutos ativos por etapa (reconciliação, implementação, documentação/evidência, validação e retrabalho). Registrar espera separada, causa e dependência aguardada. PR aberto→merge, linhas alteradas e quantidade de checks não são horas de trabalho.
7. **Atualizar o registro só com prova:** manter `unknown` ou `partial` quando faltar critério, consumidor, gate ou aprovação. Não fechar um ID inteiro com evidência de uma fatia. Outra pessoa deve conseguir reproduzir a leitura pelos SHAs e links.

## Amostra inicial e interpretação

Revisar os cinco recortes do piloto (#672): TST-001 (snapshot), TST-002 (Admin→Buyer local), DOM-010 (Preview), TST-004 (mapa de gates V5) e TST-022 (impact map). São tipos diferentes de trabalho, mas uma amostra intencional pequena, não estatística. Acrescentar pelo menos uma obrigação de implementação/consumidor real e uma de documentação/evidência. Não converter candidatos, IDs, PRs ou checks em unidades de esforço.

A amostra ARC-03/ARC-10 mapeia seis slots contrato×consumidor e 18 caminhos de fonte/prova; ainda não fecha o denominador nem registra um gate por critério de cada slot. Completar isso antes de usar tempos para projetar prazo.

## Recibo copiável (um por recorte)

```text
Observação / execução V5:
Commit SHA / refs estáveis? / blob do plano:
Recorte e escopo (inclui / exclui):
ID(s) relacionados; fechamento do objetivo alegado? (slice deve ser não):
Grafo: arestas requires/consumes aceitas e justificativa:
Avisos / bloqueios externos / ciclos / arestas inválidas:
Obrigações únicas:
  - contrato | consumidor | critério | evidência | SHA | gate/teste | run/link | resultado
Gates compartilhados (registrar cada execução uma vez e referenciar):
Tempo ativo (minutos por etapa):
  - reconciliação:
  - implementação:
  - documentação/evidência:
  - validação:
  - retrabalho:
Espera (minutos, causa, dependência, pessoa/sistema aguardado):
Retrabalho (minutos, causa, prevenção possível):
Aprovação/autorização exigida e estado:
Estado do registro antes→depois / próxima ação:
Revisor e data:
```

## Critérios de adoção e interrupção

- **Adoção após cinco recibos:** exigir SHA e escopo reproduzíveis, obrigações sem duplicação, gates compartilhados contabilizados uma vez e esforço ativo separado da espera. Se faltar algo, corrigir o procedimento antes de ampliar a amostra.
- **Recalcular ritmo:** reportar minutos ativos por obrigação concluída e classe de trabalho, faixa observada e limites da amostra. Incluir espera e dependências ao converter capacidade em calendário; não chamar o resultado de garantia.
- **Alvo de até 10 dias úteis:** mantê-lo condicional. Só tratá-lo como plausível se a capacidade medida cobrir o denominador reconciliado com margem para gates, dependências e interrupções; caso contrário, declarar o gargalo e uma faixa mais honesta.
- **Parar e preservar:** ref instável, evidência divergente, dependência inválida/cíclica, gate crítico falho, falta de autorização, mudança de escopo ou risco à estabilidade de `main` interrompem a etapa afetada. Não contornar removendo gates ou publicando/integrando sem autorização.

## Verificação de fonte do recorte TST-004 (30/11)

**Disposição desta leitura:** o recorte de mapeamento de fonte e chamadas V5 está sustentado para revisão técnica nos pins abaixo; isso não é aprovação humana do piloto, fechamento do TST-004, evidência de gate obrigatório ou autorização para consolidar/remover invocações.

| Ref | `test-v5-normal-save.js` | `test-v5-endpoint-safety.js` |
|---|---|---|
| Product main `19f6e2f6a257767af4833988950d3b04b8542f6a` (pin da revisão #641) | `1e0377916e9d38b441c609bd3a55e28beb824bbe` | `fe16a7d94c254f1f8b7d860ef897816d6a04e399` |
| Product development `7cb319ffca7613c299252b1f8de0985181440495` (pin da revisão #641) | `1e0377916e9d38b441c609bd3a55e28beb824bbe` | `1634ef10b00f45ba56dc4807c2f00d4607af7ee1` |
| Product development atual `cf22a27c1547e823cf1f0f7fd394f35cd49a64c1` (#675 merge) | `1e0377916e9d38b441c609bd3a55e28beb824bbe` | `1634ef10b00f45ba56dc4807c2f00d4607af7ee1` |

A comparação de `7cb319f` a `development` encontrou 35 commits posteriores, sem alteração dos dois helpers acima. No inventário completo dessa comparação, o único workflow modificado foi `.github/workflows/flow-layout-browser.yml`; portanto, os caminhos de workflow e as chamadas V5 descritos no relatório #641 não sofreram alteração nesse intervalo. Main continua no pin exato usado por #641. A revisão fonte confirma o cruzamento declarado: normal-save é executado por Viewer em main e por Viewer+Buyer em development; endpoint-safety é executado pelos conjuntos Buyer, Access e Viewer nos dois refs.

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

A reauditoria consultou as 18 trilhas de fonte/prova em `main` e `development`: **36 verificações de blob, todas coincidentes com o crosswalk**; as três trilhas development-only estão ausentes em main conforme esperado. Isso confirma pins de arquivos, não equivalência semântica ou visual.

Há dois resultados de gate compartilhados, contados uma vez para as seis linhas: [NAV-005 public-header-browser no PR #608, head `bf6a1baffe9025b58e66c53997c928872ca9631f`](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46222073276/job/141218819757), sucesso com 124/124 cenários em Chromium/WebKit; e [ARC-13 inventory no mesmo head](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46222073409/job/141218800708), sucesso com testes de autoridade e proveniência. Os 15 caminhos compartilhados relevantes da amostra coincidem com o main atual; ainda assim, são resultados daquele head, não uma execução integral do main atual. Não foi confirmado um resultado equivalente no development atual, nem o resultado do teste diferencial manual `workflow_dispatch`.

**Limite de escopo:** essas seis linhas cobrem apenas os critérios explícitos desta fatia. Os DoDs completos de CMP-002/CMP-004 incluem outros passos e controles; a amostra não os encerra. O inventário de rulesets retornou vazio, mas a leitura de proteção de branch retornou 403; portanto, os gates observados não podem ser classificados como checks obrigatórios efetivos. Minutos ativos, espera e retrabalho continuam não medidos.
