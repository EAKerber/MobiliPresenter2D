# Classificação candidata do denominador v0.9

**Data:** 2026-11-30  
**Product development:** `0f9e1756e28d75a9cfa8ba789c060352c07e73d9`  
**Product main:** `7ed8afca55270793ba2e1efc1e29226c86624706`  
**Design System main:** `9613116b85c6db560659bc3c396c3e6c0ac7a76c`  
**Plano v0.9:** `EAKerber/MobiliPresenter2D_DesignSystem/main`, blob `59bb530b14172eb9772b9f89bb62272173f4381c`  
**Registro Product:** leia `development`; estados atuais do conjunto 125 IDs continuam 22 done / 33 partial / 70 unreviewed.

## Readback mais recente

M2D live snapshot run [#46459640468](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46459640468) passou no SHA de Product development acima. O run fixou Product main, Product development e Design System main durante a leitura; verificou o pin do plano, 125 IDs, tree delta exato e 22 testes unitários. O piloto computou 10 arestas declaradas, 0 inválidas, 0 ciclos e cinco fatias candidatas; ficaram três avisos ligados a TST-002, TST-004 e TST-022. O artifact #15398665921 (digest `sha256:625ab94aab627605e8896acaef8c0af54b3cfba37077e1996a046059883b2af3`) expira em 14/12/2026. A fonte de notas se identifica como `agent_assertion_not_verified`; isso é readback estrutural, não julgamento humano nem fechamento do denominador.

## Resultado das três leituras independentes

Os agentes fizeram uma classificação semântica somente leitura usando o texto do plano, o registro e arquivos/runs quando estavam diretamente disponíveis. A classificação abaixo separa o trabalho do plano das possíveis obrigações de comportamento. **Nenhum rótulo é aceitação humana, estado de conclusão, gate comprovado ou unidade canônica.**

| Família / quantidade | Classe candidata | Tratamento no denominador de comportamento |
|---|---|---|
| GIT, 25 | processo de repositório e integração | manter no progresso do plano; não contar como comportamento do produto |
| OPS-NET, 2 | política operacional condicional | manter no progresso operacional; OPS-NET-002 depende de decisão/aprovação e pode terminar cancelada com justificativa |
| MD, 10 | método e inventário arquitetural | trabalho meta; não contar como comportamento |
| DOC, 3 | qualidade e consolidação documental | trabalho meta; seus critérios já estão extraídos |
| RM, 5 | propostas de revisão de método | fora da implementação homologada até aprovação |
| FND, 3 | fundamentos e contratos compartilhados | candidato; exige consumidor real e critério de aceitação, não contar por família |
| TOK, 4 | tokens e publicação de tokens | candidato do Design System; mapear contrato e consumidores |
| CSS, 6 | extração/conformidade CSS em consumidores | candidato; CSS-01 classifica 98 pares incertos, não 98 defeitos; preservar proveniência ao agrupar causas |
| CMP, 17 | contratos de componentes e composição | candidatos de comportamento; preservar fronteiras de consumidor |
| CMP-018/019, 2 | lifecycle e build/runtime transversal | cross-cutting técnico; não duplicar por componente |
| DOM-001/002, 2 | inventário/separação arquitetural | trabalho meta; não somar como comportamento |
| DOM-003–014, 12 | contratos de domínio e consumidores | candidatos de comportamento, mantendo separados Viewer público, Buyer privado e política transversal |
| LOC-001/002/007/008, 4 | inventário, classificação e validação do catálogo | trabalho de método/infraestrutura; não provar migração |
| LOC-003, 1 | catálogo pt-BR | candidato de produto; precisa de critérios por chave/consumidor |
| LOC-004/005/006, 3 | consumidores estáticos, dinâmicos e administrativos | candidatos de comportamento localizado |
| TST, 26 | engenharia de testes, gates e governança | manter no progresso técnico; não contar como comportamento do produto |

As quantidades somam 125. Não são pesos de esforço nem percentuais. Há sobreposições de consumo e gates compartilhados; não some IDs ou asserções como se cada linha fosse independente.

## Controles contra dupla contagem

- DOM-010 (preço público no Viewer), DOM-011 (Buyer privado), DOM-012 (DTO público restrito) e DOM-013 (política de acesso) cruzam-se, mas representam fronteiras diferentes.
- No fluxo Admin→Buyer, tratar save/readback como uma cadeia candidata; Buyer projection/render como outra; grant privado como terceira, ainda UNKNOWN. Continuam fora do denominador canônico até fixar critério e ARC.
- TST-006/007, TST-009/011, TST-012/013/014/021 e TST-015/016/019 podem compartilhar execução, mas testam propriedades diferentes; cada execução real conta uma vez.
- LOC-007 e TST-020 são complementares; catálogo presente não prova que os consumidores estão migrados.
- CMP-017 contém contratos distintos para início do Configurador, visibilidade inicial/atual do Viewer e publicação do preço base; controles visualmente parecidos não os tornam equivalentes.
- CMP-005 depende do comportamento compartilhado em CMP-003, não da conclusão visual integral de CMP-004.
- A análise e execução de M2D continuam advisory; suas cinco fatias são candidatas de revisão, não instruções para implementar ou reduzir gates.

## Evidência de código disponível e limites

No recorte Buyer, a fixture local salva e relê o mesmo valor e chega ao renderer, mas a rota de API é interceptada e o store é em memória; isso não comprova Identity/Blob/grant hospedado. No recorte de localização, `app/core/ui-copy.js` e o teste/workflow de integridade existem, mas a cobertura desses arquivos não demonstra migração completa de todos os consumers. As evidências de Preview #634 e #665 são não-prod; não as promover a leitura de produção.

## Próxima decisão operacional

1. Fixar para cada grupo se o critério do plano é meta, qualidade técnica compartilhada ou comportamento de produto.
2. Para candidatos de comportamento, preencher contrato × consumidor efetivo × critério atômico e apontar teste/gate no SHA exato; manter UNKNOWN enquanto faltar uma perna.
3. Auditar e qualificar as dependências normalizadas do ledger por texto e contexto; nenhuma entra como bloqueio duro automaticamente.
4. Registrar esforço humano ativo, espera e retrabalho prospectivamente em uma sessão de execução. Não inferir prazo a partir de contagem de IDs, número de checks ou tempo de workflow.

Até que os passos 1–4 sejam atendidos, a fração 22/33/70 segue sendo apenas reconciliação editorial dos 125 IDs. O denominador comportamental e o prazo continuam não estimáveis.
