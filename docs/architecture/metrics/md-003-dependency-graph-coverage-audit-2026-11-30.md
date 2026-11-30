# Auditoria de cobertura do grafo de dependências — 2026-11-30

## Resumo executivo

A ferramenta M2D Operations V5 foi executada e validada no run #40. O baixo uso do grafo tem duas causas distintas:

1. **Limite de autoridade intencional:** menções de dependência no Plano v0.9 são dicas consultivas. Só relações declaradas e revisadas em `tools/m2d_ops/pilot-v5-notes.json` entram no grafo. Isso evita converter texto ambíguo em bloqueio.
2. **Fila de revisão incompleta:** o extrator conserva a frase original, mas só captura IDs completos. Em abreviações por barra e intervalos, ele deixa de expor vários IDs como candidatos revisáveis. Além disso, critérios escritos em listas/tabelas fora de títulos DoD não são reconhecidos como critérios.

A primeira causa é uma proteção válida. A segunda é uma lacuna corrigível: a ferramenta deveria listar candidatos expandidos com proveniência e exigir revisão humana antes de qualquer aresta.

## Evidência fixada

- Plano v0.9: `EAKerber/MobiliPresenter2D_DesignSystem@main`, blob `59bb530b14172eb9772b9f89bb62272173f4381c`.
- Registro dos IDs: `EAKerber/MobiliPresenter2D@development`, blob `bb052334c76252ced0129c35df0604c4aff1c0c3`.
- Código M2D: `tools/m2d_ops/ops.py`; notas V5: `tools/m2d_ops/pilot-v5-notes.json`.
- O run #40 foi bem-sucedido no commit `2ff969240afc6845871dbb76afece0652f4dff58`: conferiu 125 IDs, verificou 552 caminhos entre refs e confirmou dez arestas sem ciclos. O ledger #688 depois entrou em `development` como documentação; não houve snapshot M2D pós-#688.

## O que o leitor encontra no plano

- Os 125 IDs têm uma seção identificável no plano.
- 114 IDs têm ao menos um bloco de critério reconhecido; 11 não têm bloco reconhecido.
- Dos 114 blocos, 110 IDs usam texto em prosa; quatro IDs (OPS-NET-001 e DOC-001/002/003) usam lista. Há 30 itens explícitos de checklist nessas quatro seções.
- Os 11 sem bloco não são seções vazias. RM-01 a RM-05 descrevem requisitos em listas/tabelas; MD-007 e MD-009 descrevem procedimentos; FND-03 tem uma matriz; TOK-03, FND-02 e OPS-NET-002 têm texto de prioridade/dependência sem DoD capturado. Logo, “critério não encontrado pelo parser” deve abrir triagem, nunca ser lido como “sem critério”.

Exemplos de fonte: [RM-01, linhas 308–327](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md#L308), [RM-03, linhas 342–361](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md#L342), [RM-04, linhas 362–376](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md#L362), [RM-05, linhas 377 em diante](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md#L377), [FND-03, linhas 2575 em diante](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md#L2575).

## Dependências escritas versus grafo atual

- Há 107 linhas de dependência, com 151 menções a IDs; 145 menções apontam diretamente a IDs do registro e seis apontam a referências externas: AR2-01/02/03/04, TOK-002 e UX-04.
- 37 linhas usam barra ou intervalo, por exemplo `TST-001/002`, `CMP-002…005` e `TST-009…024`. Uma decomposição sintática apenas para revisão produz 119 referências candidatas nessas linhas; 24 IDs distintos aparecem nessa decomposição mas não na lista `mentions` atual do leitor. Todas as expansões candidatas pertencem ao registro, mas isso não prova que cada menção seja um bloqueio `requires`.
- As notas V5 têm dez arestas curadas: cinco `requires` e cinco `consumes`. Elas cobrem cinco IDs do plano (TST-001/002/004/022 e DOM-010). As demais 120 IDs não estão cobertas por essas notas de piloto.
- O código de candidatos usa as arestas declaradas nas notas; `plan_hints` não cria arestas. Portanto, o grafo não está ignorando dependências que a ferramenta já tenha validado: a maior parte do plano ainda não passou por revisão semântica e registro explícito.

## Uso seguro e eficiente a partir daqui

1. Gerar, por linha de origem, candidatos expandidos de barra/intervalo e preservar a expressão original, o ID de origem e o número da linha.
2. Para cada candidato, revisar manualmente se a relação é `requires`, `consumes`, `validates`, `related_to` ou apenas contexto. Não inferir bloqueio pelo verbo “depende” sozinho.
3. Começar pela família TST (13 linhas abreviadas) e GIT (15), depois DOM (3), LOC (3), CMP (2) e FND (1). Revisar os intervalos em lote; só promover relações com motivo e evidência.
4. Para critérios fora do bloco DoD, manter texto-fonte como candidato não estruturado e atomizar em obrigações somente após decisão humana. Começar por RM-01 a RM-05, cuja descrição já fornece estrutura de pacote, níveis de prova e integração.
5. Ligar cada obrigação atômica aos consumidores reais no código e aos workflows/assertions que os cobrem. Contar um gate compartilhado uma vez por pacote, não uma vez por ID.
6. Iniciar recibos de esforço ativo, espera, retrabalho e execução de gates na próxima sessão humana de implementação.

## Efeito na meta

O piloto e o ledger resolvem a conferência do universo de IDs e deixam visível parte da lacuna de extração. Ainda não fecham o denominador contrato × consumidor × critério, não medem esforço humano e não justificam a meta de até dez dias úteis. Nenhum gate crítico deve ser removido com base nesta auditoria; o grafo segue consultivo, e desenvolvimento continua como buffer separado de main/publicação/produção.
