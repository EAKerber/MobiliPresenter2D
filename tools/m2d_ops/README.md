# M2D Operations — piloto

A CLI continua somente de leitura: Python 3.10+ e Git, sem dependências instaláveis, servidor ou banco. Desde a PR #777, o workflow de snapshot em `development` executa a captura e projeta o readback validado somente em leitura; não sincroniza contagens no registro nem cria commits derivados. O grafo e as propostas de slices continuam consultivos; não são autoridade para mudar estado, aprovar entrega ou publicar.

## Uso

O exemplo usa repositórios **já disponíveis localmente** e refs locais de rastreamento remoto, previamente atualizadas por um operador autorizado. A CLI não executa fetch, checkout, merge, push, delete, testes de produto ou deploy; também não lê arquivos não commitados. Não execute em cópias em que não confia. Guarde as saídas fora do working tree.

```sh
python tools/m2d_ops/ops.py snapshot \
  --repo /isolado/MobiliPresenter2D \
  --main refs/remotes/origin/main \
  --development refs/remotes/origin/development \
  --ds-repo /isolado/MobiliPresenter2D_DesignSystem \
  --ds-ref refs/remotes/origin/main > /tmp/m2d-observation.json

python tools/m2d_ops/ops.py validate /tmp/m2d-observation.json
python tools/m2d_ops/ops.py status /tmp/m2d-observation.json
python tools/m2d_ops/ops.py context /tmp/m2d-observation.json DOM-010
python tools/m2d_ops/ops.py candidates /tmp/m2d-observation.json --objective
python tools/m2d_ops/ops.py reconcile /tmp/m2d-observation.json --bundle public-navigation
python tools/m2d_ops/ops.py handover /tmp/m2d-observation.json
```

Também aceita SHAs completos como refs. O `snapshot` fixa os commits, lê blobs por identidade, compara árvores, registra a base de merge quando única e relê as refs solicitadas no fim. Em caso de mudança observada, falha sem emitir um snapshot parcial. Não é uma transação entre os repositórios, nem comprova frescor remoto; SHA fixado não é sinônimo de HEAD atual. A observação é autocontida e seu hash detecta alterações acidentais, não prova autenticidade.

`status`, `context`, `candidates`, `reconcile`, `handover` e `validate` aceitam `--notes <arquivo.json>` opcional. As notas são proposições explícitas do agente, não fatos descobertos. Não há comando que grave notas, estado ou um recibo no Git. `examples/notes.json` é inteiramente ilustrativo; adapte a partir de uma observação real, nunca copie uma prova fictícia como válida.

## Demonstração sem acesso ao GitHub

```sh
python -m unittest discover -s tools/m2d_ops/tests -v
python tools/m2d_ops/demo.py /tmp/m2d-demo
python tools/m2d_ops/ops.py status /tmp/m2d-demo/observation.json
python tools/m2d_ops/ops.py context /tmp/m2d-demo/observation.json DOM-010
```

`demo.py` cria dois repositórios descartáveis dentro de uma pasta nova, com três IDs sintéticos e divergência bidirecional. Não usa nenhum repositório real. O handover ilustrativo está em `examples/demo-handover.md`; os outros resultados são gerados pelo demo.

## O que está implementado

| Comando | Função | Limite |
|---|---|---|
| snapshot | Leitura imutável de refs, árvores, registro, plano e mapa de impacto | Sem transporte remoto, CI ou deploy |
| status | Contagem de afirmações registradas por dimensão, diferenças exatas, recibos históricos | Não é estimativa de progresso real |
| context | Registro, trecho/posição do plano, relações, artefatos, candidatos e evidências | Extração textual incompleta; decisão humana/agente |
| candidates | Reconciliação de IDs abertos, diferenças, sugestões de grupos e propostas de bites | Não decide ordem, coesão ou aprovação |
| reconcile | Classificação de mudança por lado, modo/tipo/blob e possíveis bundles | Sem análise semântica autônoma |
| handover | Markdown conciso ou JSON integral gerado sob demanda | Não altera documento canônico |
| validate | Integridade da observação, correspondência do anexo, pin do plano, relações inválidas e ciclos | Não certifica DoD, testes nem semântica |

## Contratos de entrada existentes

- Produto: `docs/architecture/plan-v0.9-execution-register.json` (`PlanV09OperationalRegister/1`).
- Design System: `docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md`.
- Produto, opcional: `tools/ci/test-impact-bundles.json` (`M2DTestImpactMap/1`).
- Notas: recibos históricos `MergedPrHeadCleanupReceipt 0.1` podem ser fornecidos sem copiar ou reexecutar a rotina de higiene. A CLI os exibe como recibos fornecidos, não como inventário atual autenticado.

A análise de impacto é sugestiva: `fnmatch` não replica integralmente a semântica de filtros do GitHub Actions. A ausência de correspondência **não** autoriza pular gates. O mapa de impacto continua pertencendo à ferramenta existente.

## Documentação

A unidade mínima de integração é um recorte tecnicamente coeso, com contrato/consumidores e validação aplicáveis, que possa entregar valor sem importar alterações independentes. Use as regras D01–D04 já aprovadas em `docs/work/D01_D04_APPROVED_INTEGRATION_POLICY_2026-10-26.md`, o template existente e a autoridade de `CURRENT_STATE.md`: preserve `main`, use `development` como buffer, extraia seletivamente com origem e destino verificáveis e não confunda revisão de fonte, gate local, prova hospedada, merge ou publicação. As dependências e fronteiras ainda não comprovadas permanecem no registro único; não crie outro recibo ou etapa mecânica para cada PR.

Preserve o plano, decisões, contratos e recibos históricos. Não crie uma segunda tabela dos 125 IDs. O snapshot contém as afirmações do registro por conveniência de leitura, derivadas a cada consulta, sem se tornar autoridade paralela. A diferença entre implementação existente e encerramento formal é preservada.

Uma evidência de escopo declarado é comparada com as entradas exatas (modo, tipo, OID) da árvore do destino. `declared_scope_unchanged` significa somente que o escopo fornecido não mudou; não garante abrangência, validade semântica, sucesso de teste ou publicação. Um recibo pode sobreviver a alterações não relacionadas.

O contexto identifica tanto títulos Markdown quanto itens do plano apresentados em negrito, com intervalos de linhas e critérios de conclusão quando reconhecidos. Esses trechos são pistas para leitura da fonte, não avaliação automática de cumprimento; formatos não reconhecidos podem continuar sem extração.

Para disposições de divergência, a reutilização entre observações exige fingerprint da diferença, pin do plano e escopos declarados em ambos os destinos. Sem esses escopos, vale apenas para a observação original. A decisão continua identificada como `agent_asserted_*`, nunca como prova independente.

## Segurança e adoção

### Projeção operacional de readback

`tools/m2d_ops/sync_readback.py --output-only` emite JSON no schema `M2DOpsReadback/1` a partir do artefato de snapshot validado. O modo verifica a consistência do pacote, o selo da observação, as contagens, os IDs e os relatórios de dependência; escreve apenas em stdout, sem alterar o registro ou `GITHUB_OUTPUT`.

O workflow em `development` usa somente essa projeção. Confirma a identidade e a validade do artefato, mantém registro e `GITHUB_OUTPUT` inalterados e publica o resumo corrente no resumo do próprio run. O artefato auxiliar expira após 3 dias; projeções não consumidas pelo readback ficam apenas no run. A projeção não autentica a origem, não captura refs atuais por si só, não representa aprovação, integração ou publicação.

O estado corrente e as métricas derivadas são calculados a cada captura; não são gravados no registro nem geram commits automáticos. Decisões e evidências que precisem permanecer disponíveis são preservadas na PR ou no recibo versionado da unidade correspondente. O artefato temporário serve para revisão e reprodução dentro da janela de retenção, não como única prova durável.

### Compatibilidade legada e rollback

O modo padrão de `sync_readback.py` permanece disponível e testado para recuperação manual controlada. Ele pode gravar `pilotControl.latestReadback` e `pilotControl.registerReconciliation`, mas não é chamado pelo workflow normal. Reverter a alteração do workflow restaura o caminho legado e o teste existente continua cobrindo sua equivalência e idempotência.

A projeção sem escrita foi executada em três capturas reais consecutivas (#99–#101) e comparada ao resultado legado. As três tiveram sucesso e igualdade dos campos projetados. Essa amostra confirma a equivalência no recorte validado; não transforma o modo legado em consumidor externo nem prova equivalência para outros escopos.

## Execução orientada ao encerramento (v1)

Autoridade normativa: [protocolo geral no DS, PR #150](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/pull/150); aplicar como autoridade integrada somente após merge no DS. Plano v0.9 e seu pin permanecem intactos.

`candidates` acrescenta a visão `execution` sem substituir as chaves legadas; `context` inclui eixos ainda abertos, critérios extraídos, recibos, afinidades e fontes relevantes. Objetivo reconciliado mas com eixo desconhecido/parcial continua visível na visão de encerramento. Eixos registrados são afirmações, não esforço estimado; não inferir conclusão automática.

```sh
python tools/m2d_ops/ops.py execution /tmp/m2d-observation.json --notes tools/m2d_ops/pilot-v5-notes.json
python tools/m2d_ops/ops.py execution --issues /tmp/issues.json
python tools/m2d_ops/ops.py execution /tmp/m2d-observation.json --pr-history /tmp/pr-history.json
```

A primeira forma usa o adaptador do registro v0.9; a segunda usa um **export JSON fornecido** de GitHub Issues (array de objetos REST com number/html_url/title/body/state; PRs excluídas; URL é identidade; closed não é DoD), sem nova fonte canônica ou consulta remota, nem dependência do snapshot v0.9. Um snapshot opcional pode fornecer contexto Git/ARC, sem misturar seus IDs com as Issues. O núcleo de agrupamento não tem denominador fixo. A terceira aceita array de metadados de PR fornecido (number, title, opcional objectives e paths); IDs podem ser declarados ou extraídos do título, sem deduzir coesão pela proximidade temporal. A saída é consultiva; não inventar estimativa de tempo.

As afinidades usam contratos, consumidores e bundles do mapa de impacto com ID textual exato, relações declaradas e referências de evidência compartilhadas; revisar significado, rollback, dependências, autoridade e risco. A matriz ARC existente é lida do blob commitado, sem duplicação, e sua identidade de pins é conferida contra development. Não substitui prova de execução. Recibos opcionais podem declarar `requiresExactRef: true` e `sourceRef` SHA integral: igualdade de conteúdo não substitui referência exata. Se não houver escopo ou referência suficiente, manter desconhecido. Nunca usar a saída para pular gates obrigatórios.

A visão é gerada sob demanda e não altera os 125 IDs, estado, CI, publicação, ou higiene. A projeção histórica sync_readback continua específica do v0.9. O exemplo CMP-017 #871–882 é testado como diagnóstico de fragmentação, não como autorização para fundir ou remover asserções. O próximo agente deve usar a visão para compor um pacote real de conclusão, reunir provas e atualizar o registro no mesmo pacote, não abrir PRs adicionais para simples readback.

## Saúde operacional do Actions (consultiva)

`python tools/m2d_ops/ops.py actions-health /tmp/actions-observation.json` lê uma observação fornecida (`M2DActionsObservation/1`: repository, observedAt UTC, coverage e runs com IDs REST, timestamps, status/conclusion, jobs e jobsComplete). O adaptador de coleta é externo à CLI; o job de readback existente captura em modo sombra, com `actions: read`, e inclui o diagnóstico no resumo/log, sem novo workflow, alterações ao registro, cancelamentos ou retries. A coleta é limitada aos primeiros 100 registros por estado ativo e aos 100 concluídos mais recentes, com até 30 consultas de jobs de candidatos. Cobertura incompleta ou consultas falhas são explicitadas; ausência de achados não comprova saúde. A janela de 30 minutos é desde a última atualização, não tempo efetivo de fila. `waiting` é distinguido de uma fila sem jobs; todos os jobs concluídos só é afirmado para uma lista completa observada no mesmo attempt/estado. Sucesso posterior é por workflow ID, não grupo de concorrência (a API não fornece o grupo resolvido). O diagnóstico não atribui causa raiz ou autoriza gate, mutação ou encerramento. Incidente de 2/7 de dezembro de 2026 motivou os testes sintéticos; não usar IDs históricos como configuração.

### Revisão local de promoção

`python tools/m2d_ops/promotion_review.py registro.json` confere observações fornecidas sobre base, candidato, evidências, efeitos, recuperação, concordância e orçamento. Use `--now` para reproduzir a avaliação. O resultado é consultivo e exige verificação dos SHAs e das permissões reais antes de integrar.

A função `check_agreement` compara requisitos efetivos observados na base com checks do SHA candidato e distingue ausência, ambiguidade e proteção desconhecida. Uma lista vazia confirmada significa ausência de checks exigidos e não comprova cobertura semântica.

### Controle de prévias Netlify

Para uma PR de desenvolvimento sem necessidade de prova hospedada, inclua `[skip netlify]` no título da PR. Para commits enviados diretamente a uma branch, inclua o marcador na mensagem do commit. A prévia exige retirar o marcador do título e enviar um novo commit. Verifique os deploys e o consumo da equipe antes de solicitar uma prévia. Consulte a [documentação do Netlify](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/#skip-a-deploy).
