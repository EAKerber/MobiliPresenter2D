# M2D Operations — piloto

A CLI continua somente de leitura: Python 3.10+ e Git, sem dependências instaláveis, servidor ou banco. O workflow de snapshot em `development` executa a captura e, após validação, um segundo job sincroniza apenas o readback mais recente e as contagens derivadas no registro. O grafo e as propostas de slices continuam consultivos; não são autoridade para mudar estado, aprovar entrega ou publicar.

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

Preserve o plano, decisões, contratos e recibos históricos. Não crie uma segunda tabela dos 125 IDs. O snapshot contém as afirmações do registro por conveniência de leitura, derivadas a cada consulta, sem se tornar autoridade paralela. A diferença entre implementação existente e encerramento formal é preservada.

Uma evidência de escopo declarado é comparada com as entradas exatas (modo, tipo, OID) da árvore do destino. `declared_scope_unchanged` significa somente que o escopo fornecido não mudou; não garante abrangência, validade semântica, sucesso de teste ou publicação. Um recibo pode sobreviver a alterações não relacionadas.

O contexto identifica tanto títulos Markdown quanto itens do plano apresentados em negrito, com intervalos de linhas e critérios de conclusão quando reconhecidos. Esses trechos são pistas para leitura da fonte, não avaliação automática de cumprimento; formatos não reconhecidos podem continuar sem extração.

Para disposições de divergência, a reutilização entre observações exige fingerprint da diferença, pin do plano e escopos declarados em ambos os destinos. Sem esses escopos, vale apenas para a observação original. A decisão continua identificada como `agent_asserted_*`, nunca como prova independente.

## Segurança e adoção

### Projeção operacional de readback

`tools/m2d_ops/sync_readback.py --output-only` emite JSON no schema `M2DOpsReadback/1` a partir do artefato de snapshot validado. O modo verifica a consistência do pacote, o selo da observação, as contagens, os IDs e os relatórios de dependência; escreve apenas em stdout, sem alterar o registro ou `GITHUB_OUTPUT`.

O workflow em `development` usa somente essa projeção. Confirma a identidade e a validade do artefato, mantém registro e `GITHUB_OUTPUT` inalterados e publica o resumo corrente no resumo do próprio run. O artefato auxiliar expira após 14 dias. A projeção não autentica a origem, não captura refs atuais por si só, não representa aprovação, integração ou publicação.

O estado corrente e as métricas derivadas são calculados a cada captura; não são gravados no registro nem geram commits automáticos. Decisões e evidências que precisem permanecer disponíveis são preservadas na PR ou no recibo versionado da unidade correspondente. O artefato temporário serve para revisão e reprodução dentro da janela de retenção, não como única prova durável.

### Compatibilidade legada e rollback

O modo padrão de `sync_readback.py` permanece disponível e testado para recuperação manual controlada. Ele pode gravar `pilotControl.latestReadback` e `pilotControl.registerReconciliation`, mas não é chamado pelo workflow normal. Reverter a alteração do workflow restaura o caminho legado e o teste existente continua cobrindo sua equivalência e idempotência.

A projeção sem escrita foi executada em três capturas reais consecutivas (#99–#101) e comparada ao resultado legado. As três tiveram sucesso e igualdade dos campos projetados. Essa amostra confirma a equivalência no recorte validado; não transforma o modo legado em consumidor externo nem prova equivalência para outros escopos.


`.github/workflows/development-m2d-ops-live-snapshot.yml` mantém a captura somente de leitura e só habilita o job de escrita após o snapshot passar. O sincronizador verifica os SHAs exatos de Product main/development e Design System main, integridade e pin do plano, IDs e arestas, contagens e identidade/validade do artefato. Ele altera apenas `pilotControl.latestReadback`, `pilotControl.registerReconciliation` e `updatedAt` no registro. Não promove estados individuais nem registra disposições humanas.

Antes do commit, o job confirma novamente que as três refs ainda são as capturadas. Se uma delas mudou, falha sem publicar dados desatualizados. O commit usa push normal para `development`, sem força ou bypass; se a proteção da branch impedir push direto, o job falha fechado. O marcador `[m2d-readback-sync]` evita recursão. A captura registra o SHA de desenvolvimento anterior ao commit de metadados, que é o código efetivamente observado.

A automação não instala dependências nem altera gates de produto. `SOURCE-READBACK.md` separa as fontes remotas consultadas das provas sintéticas. Não publique os snapshots integrais sem revisão: podem conter metadados operacionais ou caminhos internos.
