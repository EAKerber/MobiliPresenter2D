# Revisão semântica das referências normalizadas do MD-003

**Data:** 2026-11-30
**Product development de origem:** 86c09642af246bdbda26737f9f525b8f22d6f499
**Product main:** 7ed8afca55270793ba2e1efc1e29226c86624706
**Design System main:** 9613116b85c6db560659bc3c396c3e6c0ac7a76c
**Plano v0.9:** EAKerber/MobiliPresenter2D_DesignSystem, blob 59bb530b14172eb9772b9f89bb62272173f4381c
**Fonte de candidatos:** docs/architecture/metrics/md-003-obligation-candidate-ledger-2026-11-30.json

## Resultado

Duas leituras independentes, divididas por linhas e reconciliadas pelo agente coordenador, revisaram as 37 linhas de referência abreviada que expandem IDs internos do inventário. As 36 abreviações com barra expandem 36 referências internas; as expansões com reticências acrescentam 46 IDs, totalizando 82 candidatos de referência. A expansão preserva a notação original do plano e não cria relações automaticamente.

Uma busca lexical simples encontrou 38 campos de dependência contendo barra ou reticências. A linha GIT-013 na 9772 contém TOK/CSS como categorias e também menciona diretamente TST-016; não é uma referência abreviada entre IDs internos e fica fora das 37 linhas/82 expansões. G2, UX-04 e ARC-03C também são referências contextuais externas, não IDs do registro.

Esta é uma revisão semântica somente leitura do texto do plano. Os rótulos abaixo são candidatos de interpretação do agente, não aceitação humana, não fechamento do DoD e não edges aprovadas no grafo. Em especial, consumes significa que um recorte parece usar um contrato, resultado ou evidência; isso não implica ordem serial. requires só deve ser adotado depois de fixar a condição de entrada e provar o consumidor.

| ID do plano | Linha e notação original | IDs internos expandidos | Interpretação candidata |
|---|---|---|---|
| FND-03 | 2578: FND-01/02 e matriz G3 | FND-01, FND-02 | Coordenação por família; consumes apenas em escopos específicos. Não exigir ambos globalmente. |
| CMP-004 | 3571: CMP-002/003 | CMP-002, CMP-003 | Consome composição e controlador descritos nos contratos; candidata forte a consumes, sem bloqueio da análise inicial. |
| CMP-007 | 3756: CMP-001 e CMP-005/006 | CMP-001, CMP-005, CMP-006 | Referência para análise de slots; consumes limitado a inventário/evidência disponível, não pré-condição de conclusão. |
| DOM-005 | 5335: DOM-003/004 | DOM-003, DOM-004 | Candidata ambígua: contratos V5 ajudam como contexto, mas o texto trata de caminhos históricos de migração/downgrade. |
| DOM-006 | 5374: DOM-001/002 | DOM-001, DOM-002 | Consome inventário de autoridade e separação entre autoria/projeção/estado; candidata forte a consumes. |
| DOM-014 | 5793: DOM-006…013 | DOM-006 a DOM-013 | Coordenação ampla; revisar consumo por componente e consumidor antes de registrar qualquer edge. |
| LOC-006 | 6127: LOC-005, DOM-009/011 | LOC-005, DOM-009, DOM-011 | Consome limites de localização e de dados comerciais; candidata, mantendo o escopo Admin separado da migração de conteúdo. |
| LOC-007 | 6173: LOC-003…006 | LOC-003 a LOC-006 | Validação estática parece consumir catálogo/schema e textos extraídos; candidata forte a requires/consumes, ainda sem edge aprovada. |
| LOC-008 | 6213: LOC-001…007 | LOC-001 a LOC-007 | Consolidação final provavelmente requer esses resultados para fechar abrangência; separar LOC-003–007 de LOC-008 para evitar ciclo com testes. |
| TST-004 | 7166: TST-001/002 | TST-001, TST-002 | Consome baseline de CI e mapa assertion→contrato→risco; isso não exige execução serial para começar a auditoria. |
| TST-005 | 7212: TST-001/004 | TST-001, TST-004 | Consome baseline e alcance/comandos dos workflows para determinar a política efetiva. |
| TST-009 | 7403: DOM-003/004, TST-002 | DOM-003, DOM-004, TST-002 | Consome contratos de migração/readback e matriz de assertions para os critérios cobertos. |
| TST-011 | 7494: DOM-010/012 | DOM-010, DOM-012 | Consome contratos de preço público e projeção restrita para testar autorização e apresentação. |
| TST-012 | 7540: CMP-002…005 | CMP-002 a CMP-005 | Consome contratos de navegação e estados para validar variantes públicas e Viewer. |
| TST-013 | 7580: DOM-006/007, TST-006 | DOM-006, DOM-007, TST-006 | Candidata forte a consumes; TST-006 pode ser pré-condição somente para o caminho de fixture/configuração que o teste exercita. |
| TST-018 | 7826: TST-003/004 | TST-003, TST-004 | Coordenação/referência metodológica; o texto não estabelece que uma auditoria seja pré-condição da outra. |
| TST-019 | 7884: TST-015…018 | TST-015 a TST-018 | Possível consumes de evidência visual; manter candidata até ligar contratos e capturas concretas. |
| TST-020 | 7935: LOC-003…008 | LOC-003 a LOC-008 | Consumo amplo de catálogo/consumidores; não exigir o intervalo todo sem decomposição. Há risco de ciclo com LOC-008 se o fechamento de LOC exigir esta prova. |
| TST-021 | 7977: TST-012…016 e TST-020 | TST-012 a TST-016, TST-020 | Coordenação e consumo seletivo de lacunas; não tratar todos como gates obrigatórios. |
| TST-022 | 8029: TST-002/004 | TST-002, TST-004 | Consome mapa de assertions e alcançabilidade dos workflows; candidata forte. |
| TST-025 | 8225: TST-005, TST-009…024 | TST-005, TST-009 a TST-024 | Referência ampla a gates relevantes; decompor por impacto e não exigir todo o intervalo. |
| TST-026 | 8284: TST-001/002/025 | TST-001, TST-002, TST-025 | Recibo operacional consome baseline, matriz de assertions e resultados de validação; candidata forte. |
| GIT-003 | 9312: GIT-001/002 | GIT-001, GIT-002 | Snapshot de GIT-001 é insumo forte e pode ser pré-requisito do readback; GIT-002 é referência documental, não pré-condição universal. |
| GIT-005 | 9410: GIT-003/004 | GIT-003, GIT-004 | Consome classificação da divergência e disposição das PRs para montar o DAG. |
| GIT-007 | 9499: GIT-003/006 | GIT-003, GIT-006 | Consome diferenças classificadas e unidades de integração para selecionar extrações. |
| GIT-008 | 9551: GIT-005/007 | GIT-005, GIT-007 | Consome DAG e estratégia de extração; a redação do método pode avançar em paralelo. |
| GIT-009 | 9598: GIT-005/006 | GIT-005, GIT-006 | Consome estrutura de pacotes e unidades de integração para formatar o contrato de PR. |
| GIT-012 | 9730: CMP-002/003/004, TST-012 | CMP-002, CMP-003, CMP-004, TST-012 | Revisão pode começar antes; esses resultados são gates de conteúdo para concluir/preflight a PR NAV-005. |
| GIT-014 | 9812: LOC-001/002, fonte ARC-03C | LOC-001, LOC-002 | Consome inventário/documentação; ARC-03C é fonte contextual. Não implica implementação do catálogo. |
| GIT-016 | 9889: TST-004/005, contrato UX-04 | TST-004, TST-005 | Consome análise de alcançabilidade/política; UX-04 é contrato externo ao registro, não ID. Não exigir conclusão integral desses IDs para revisar o dispatch. |
| GIT-017 | 9927: TST-006/007 | TST-006, TST-007 | Candidatas fortes a pré-condições de validação do browser glass; limitar ao fixture e ao conjunto que esse recorte usa. |
| GIT-018 | 9972: GIT-002, TST-002/004 na parte documental | GIT-002, TST-002, TST-004 | Consumo documental explicitamente limitado; não converter em dependência global. |
| GIT-021 | 10162: GIT-019/020 | GIT-019, GIT-020 | Consome inventário de higiene e política de preservação; precedência plausível, mas manter candidata. |
| GIT-022 | 10212: GIT-003/004/019/021 | GIT-003, GIT-004, GIT-019, GIT-021 | Consome classificação de conteúdo, PRs e estado de batches para elegibilidade de refs; candidata forte. |
| GIT-023 | 10269: GIT-010/011, TST-025 | GIT-010, GIT-011, TST-025 | Consome preflight, readback e gates de publicação; candidata forte para o pipeline. |
| GIT-024 | 10341: GIT-006/010/023 | GIT-006, GIT-010, GIT-023 | Consome unidade de integração, preflight e pipeline para definir rollback; precedência provável, ainda candidata. |
| GIT-025 | 10395: GIT-011/018/023/024 | GIT-011, GIT-018, GIT-023, GIT-024 | Consome readback, documentação, pipeline e rollback; GIT-018 pode ser relatado como pendente, não é necessariamente pré-condição. |

## Limites e próxima ação

- Nenhuma das 82 expansões foi promovida a edge aprovada. Os rótulos distinguem consumo provável de pré-condição e conservam as ambiguidades.
- Para transformar uma candidata em relação útil ao grafo, registrar a condição concreta: qual consumidor, artefato/critério, SHA, evidência e se é bloqueio temporal (`requires`) ou somente entrada (`consumes`).
- Priorizar as relações de fechamento por caminho, não famílias inteiras; testar ciclos potenciais antes de alterar o grafo. Em especial, decompor LOC-008 e TST-020, e evitar exigir o intervalo TST-009…024 como um único pacote.
- G2, UX-04, ARC-03C e TOK/CSS ficam como referências externas ou categorias até receberem identidade própria; não são inventadas como IDs do registro.
- Este documento não mede minutos humanos, espera ou retrabalho. A revisão não altera os estados dos 125 IDs, não fecha MD-003 e não atualiza o denominador canônico.
- A leitura depende do plano pinado e do estado Product dev fixado na origem; antes de qualquer edge aprovada, refazer a validação se o plano ou os refs mudarem.