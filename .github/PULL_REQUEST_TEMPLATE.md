<!-- Para PR ligado a um pacote de trabalho (v0.9 ou backlog posterior), use a seção no próprio PR; remova somente se não aplicável. Não crie recibo separado. -->

### Unidade coesa / M2D (quando aplicável a qualquer backlog)
- Resultado e obrigações que este pacote pretende encerrar; evidências reaproveitadas e lacunas ainda abertas:
- Se fragmentado, motivo concreto (risco, rollback, dependência, autoridade, bloqueio ou concorrência):
- Escopo: ID(s) ou contrato × consumidor × critério:
- Dependência: aceita / rejeitada / em aberto / não aplicável — motivo:
- Evidência: SHA exato + gate/run, ou motivo da pendência:
- Preflight: base/head, escopo, conflitos, decisão e owner; checks aplicáveis no head e motivo dos skips. Check aplicável ausente ou fixture inválida mantém HOLD. Conferir regras efetivas da branch antes de integrar.
- Esforço prospectivo (min, aproximado; arredonde a 5): trabalho direto __ | retrabalho __ | espera bloqueante __ | não medido:
- Rollback/readback: camada afetada; ação para código/configuração/dados/efeitos externos; verificação pós-reversão (ou registrar que o pacote só altera código e o gate de validação):
