<!-- Para PR ligado a um pacote de trabalho (v0.9 ou backlog posterior), use a seção no próprio PR; remova somente se não aplicável. Não crie recibo separado. -->

### Unidade coesa / M2D (quando aplicável a qualquer backlog)
- Resultado e obrigações que este pacote pretende encerrar; evidências reaproveitadas e lacunas ainda abertas:
- Se fragmentado, motivo concreto (risco, rollback, dependência, autoridade, bloqueio ou concorrência):
- Escopo: ID(s) ou contrato × consumidor × critério:
- Dependência: aceita / rejeitada / em aberto / não aplicável — motivo:
- Evidência: SHA exato + gate/run, ou motivo da pendência:
- Base e origem: branch-alvo + SHA da base e head, PRs/commits de origem e contrato aplicável:
- Alterações e não objetivos: arquivos gerados, comportamento e limites do pacote:
- Testes: comandos ou gates aplicáveis, resultados no SHA exato e verificações não aplicáveis com motivo:
- Critério de conclusão (DoD): obrigação, consumidor, resultado verificável e condição pendente, se houver:
- Preflight: base/head, escopo, conflitos, decisão e owner; checks aplicáveis no head e motivo dos skips. Check aplicável ausente ou fixture inválida mantém HOLD. Conferir regras efetivas da branch antes de integrar.
- Decisão de integração: GO / HOLD, responsável e motivo. Separar aprovação, merge e publicação:
- Readback após merge: método, SHA no destino, arquivos/contratos verificados e gates de destino. Se houver publicação, registrar ambiente, versão e verificação em campo separado:
- Esforço prospectivo (min, aproximado; arredonde a 5): trabalho direto __ | retrabalho __ | espera bloqueante __ | não medido:
- Rollback/readback: camada afetada; ação para código/configuração/dados/efeitos externos; verificação pós-reversão (ou registrar que o pacote só altera código e o gate de validação):

### Rollback por classe
Selecione as classes afetadas e registre no pacote a ação específica, os efeitos persistentes, a informação a preservar e a verificação após a reversão.

| Classe | Ação inicial e verificação |
|---|---|
| CSS/tokens | Reverter o pacote de estilos e recompilar. Verificar cascata, temas e consumidores. |
| Header/HTML | Restaurar a fonte autoral, regenerar e conferir manifesto e rotas. |
| Controlador JS | Reverter o comportamento e testar estado, eventos e foco. |
| Catálogo pt-BR | Restaurar chaves e consumidores juntos. Verificar referências e nomes acessíveis. |
| Projeção pública | Restaurar o contrato compatível e testar a API com dados sintéticos. |
| Preços públicos | Desativar a publicação quando autorizado e verificar a API. Registrar eventual exposição anterior. |
| Auth | Restaurar a política segura e verificar permissões e sessões. |
| Schema/persistência | Preservar backup e definir recuperação compatível com dados já gravados antes de reverter. Verificar leitura e escrita isoladas. |
| Assets | Restaurar arte aprovada e verificar hashes, referências e cache. |
| CI | Restaurar workflow e testes. Verificar os checks e preservar a evidência necessária. |
| Docs | Restaurar a referência anterior e conferir autoridade e links. |
| Branch hygiene | Verificar retenção dos objetos antes de excluir. Recuperar a referência apenas quando possível e autorizado. |

Para efeitos externos, registre a ação compensatória e o responsável. Evite reset destrutivo e force push em branches compartilhadas.
