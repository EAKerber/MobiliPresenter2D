# Auditoria semântica do ledger candidato MD-003

**Data:** 2026-11-30  
**Product development observado:** `1e811fced8cfd93025e7ad7dcfa3c1918c83be32`  
**Product main observado:** `7ed8afca55270793ba2e1efc1e29226c86624706`  
**Design System main observado:** `9613116b85c6db560659bc3c396c3e6c0ac7a76c`  
**Plano v0.9:** `EAKerber/MobiliPresenter2D_DesignSystem/main`, blob `59bb530b14172eb9772b9f89bb62272173f4381c`  
**Ledger de entrada:** Product development blob `3ed0e15b2e09345deb440f72004f1c06918ba2a4`, apontando para o registro `e6d4952509da4b365caae4180fc0363712f857e9`.

## Readback operacional exato

Após integrar a documentação da PR #691, o snapshot M2D executou no Product development exato `1e811fced8cfd93025e7ad7dcfa3c1918c83be32`, no run [#46456956956](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46456956956), com artifact #15395838348 (digest `sha256:d69640da52077f11eadf143f6c5b453228e61a09ad70665d572910c3f2f70a4f`, retenção até 14/12/2026).

- Product main: `7ed8afca55270793ba2e1efc1e29226c86624706`.
- Product development: `1e811fced8cfd93025e7ad7dcfa3c1918c83be32`.
- Design System main: `9613116b85c6db560659bc3c396c3e6c0ac7a76c`; o pin do plano corresponde.
- 125 IDs registrados; 22 testes unitários do M2D passaram.
- O piloto reportou 10 relações declaradas, 0 inválidas e 0 ciclos; cinco fatias permaneceram `slice_review_candidate`, com avisos de dependência em TST-002, TST-004 e TST-022.
- Isso valida a estrutura lida, não transforma as relações em decisões humanas. `tools/m2d_ops/pilot-v5-notes.json` declara autoridade `agent_assertion_not_verified`; seu ledger contém duas disposições `agent-readonly` e nenhuma disposição humana. O ledger candidato, portanto, deve reportar **zero dependências revisadas por pessoas**, separando as dez arestas estruturais do piloto.

O snapshot é evidência de leitura do estado dos repositórios. Não mede esforço humano, não fecha o denominador e não promove o Product main.

## Adjudicação de extração e escopo

Duas leituras independentes do plano e do ledger foram reconciliadas. A auditoria é somente leitura; não altera os estados de reconciliação dos 125 IDs.

1. **Critérios presentes e capturados:** DOC-001/002/003 têm listas explícitas sob “Critérios:” (plano linhas 12275, 12285 e 12298), já presentes no ledger. Não são parser misses.
2. **Procedimento condicional:** OPS-NET-002 não tem bloco formal de DoD, mas possui procedimento de 12 passos e saída terminal: aplicar e fazer readback, ou cancelar com justificativa se OPS-NET-001 concluir que a configuração já está adequada (linhas 11694–11709). Não classificar como trabalho sem semântica de conclusão; manter condicional e sujeito a aprovação.
3. **Sem DoD positivo definido:** MD-007 (501–516), MD-009 (535–546), TOK-03 (2441–2484), FND-02 (2527–2573) e FND-03 (2575–2612) têm procedimento/saída ou critérios de seleção, mas não definem suficiência positiva. Manter HOLD até fronteira humana de aceitação.
4. **Propostas de método:** RM-01–05 (308–393) são revisões propostas, não requisitos de implementação homologados. Não contar como comportamento de produto nem como “defeitos” do parser.
5. **Referências abreviadas:** o parser registra 145 menções diretas a IDs do registro. Uma varredura dos 107 hints encontrou mais 82 candidatos normalizados em 37 linhas: 36 sufixos abreviados com “/” e 46 expansões de intervalo com “…” . Exemplos: `GIT-001/002`, `CMP-002…005`, `DOM-006…013`, `TST-009…024`. Preservar o texto original e guardar os IDs expandidos como candidatos de interpretação; isso não cria 82 edges nem dependências duras. G2, UX-04, BT, AR2 e EST são referências externas/contextuais, não IDs deste registro.
6. **Denominador:** DoD composto ainda não equivale a obrigação atômica. Separar o progresso do plano (125 IDs) do denominador de comportamento `contrato × consumidor × critério`. IDs de inventário, documentação, operação e infraestrutura de testes continuam no plano, mas não contam automaticamente como comportamento.
7. **Consumidores e gates:** os campos permanecem não auditados no ledger até leitura de código, consumidor exato e execução de gate no head aplicável. Uma execução compartilhada pode cobrir vários critérios, mas deve ser contada uma vez.

## Limites de sobreposição e escopo

- Os contratos públicos Viewer (DOM-010/012), o Buyer privado (DOM-011) e a política transversal (DOM-013) têm consumidores/fronteiras diferentes; não os colapsar.
- CMP-017 distingue configuração inicial do Configurador, visibilidade inicial e atual do Viewer e publicação do preço base; caixas parecidas não significam a mesma obrigação.
- CMP-005 depende do comportamento compartilhado de CMP-003, não da conclusão visual integral de CMP-004.
- CSS-01 trata da classificação de 98 pares incertos, não de 98 defeitos. Agrupar causas iguais sem apagar a proveniência dos consumidores.
- Catálogo, teste e workflow existentes de LOC são evidência de infraestrutura; não comprovam migração de todos os consumidores.

## Disposição e próximo passo

- Manter a reconciliação do registro em 22 done / 33 partial / 70 unreviewed; o snapshot não altera estados.
- Corrigir o ledger para distinguir DoD formal, procedimento condicional, propostas de método, menções diretas e candidatos normalizados.
- Revisar as dependências pelo contexto de cada fonte antes de promovê-las a relações do grafo. A normalização sintática é só uma fila de revisão.
- Construir o denominador com consumidor real e critério atômico; manter gate por critério e contagem de execução compartilhada sem duplicação.
- Iniciar captura prospectiva de minutos humanos quando houver sessão de implementação; os campos ativos, espera e retrabalho continuam não medidos. Sem denominador e esforço observado por classe, prazo permanece não estimável.
