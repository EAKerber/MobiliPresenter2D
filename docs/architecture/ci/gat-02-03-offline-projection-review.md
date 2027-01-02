# GAT-02/03 — repetição de contratos offline de projeção

Base examinada 5b9a801341ff315d14be8bde3dad7cad55bab6e2. Os hashes normalizados e as âncoras exatas estão em gat-02-03-offline-projection-review.json.

| Comando | Asserção e risco | Contextos e decisão |
|---|---|---|
| node app/tools/test-v5-endpoint-safety.js | O endpoint administrativo recusa 401/403 antes de abrir armazenamento de prévia ou produção. O mesmo script verifica também gravação, migração e resultados incertos. | Executado por buyer-configuration-boundary, development-access-dto-boundary e development-cp-public-dto-parity. Repetição do script offline no mesmo código. Os demais passos dos três jobs têm escopos distintos. |
| node app/tools/test-published-buyer-projection.js | A projeção do Buyer omite a origem administrativa e campos privados introduzidos na fixture. O script também cobre hierarquia e regras V3/V5. | Os mesmos três jobs executam o mesmo script offline. A repetição não comprova autorização do endpoint Buyer ou comportamento do navegador. |

## Casos que não autorizam substituição

- node --check app/tools/test-v5-endpoint-safety.js verifica sintaxe e não executa as negativas de acesso.
- A verificação do endpoint Buyer em tests/buyer-configuration-endpoint.test.mjs protege outro recurso, com sessão temporária, e verifica contadores de leitura antes e depois da autorização. O teste de projeção puro não comprova isso.
- O job de navegador no fluxo de paridade usa um servidor local e Chromium. A repetição dos scripts Node não comprova esse comportamento.
- Os gatilhos, caminhos, condições e demais comandos dos workflows diferem. A coincidência de script não torna os checks intercambiáveis nem autoriza removê-los. Resultados não são transferidos entre SHAs.

Os testes de revisão conferem os hashes dos arquivos, os comandos executados nos jobs identificados e as âncoras das asserções. O leitor de comandos é limitado às formas simples presentes nestes workflows. Qualquer alteração exige nova revisão. A execução local dos dois scripts passou. As decisões permanecem parciais e não alteram os gates.

    node --test tests/ci/gat02-03-offline-projection-review.test.cjs
    node app/tools/test-v5-endpoint-safety.js
    node app/tools/test-published-buyer-projection.js