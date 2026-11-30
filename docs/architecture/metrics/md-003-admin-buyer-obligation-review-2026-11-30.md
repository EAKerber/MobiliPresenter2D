# Revisão independente da amostra de obrigações Admin→Buyer

**Data:** 2026-11-30
**Product development observado:** 6e03a488fa8fadbfb2a52c3d84f7ec3e2d013180
**Fonte funcional:** PR #661, head exato 49d3adf63819832f7118c8bd17aa71af90ab9625
**Plano canônico DS:** 59bb530b14172eb9772b9f89bb62272173f4381c
**Auditorias:** duas leituras independentes, feitas sobre a mesma amostra e fontes.

## Evidência e escopo

Os três workflows associados à PR #661 passaram no mesmo head: Admin hierarchy browser #46335973409/job 141576269593, Flow layout browser #46335973443/job 141576269972 e plano consultivo #46335973381. O último é de inventário/impacto e não substitui aceitação funcional.

No Flow layout browser, o job executa primeiro o save/readback Admin V5, grava uma fixture temporária e depois passa esse arquivo ao teste Buyer. Os logs registram M2D_ADMIN_V5_BUYER_FIXTURE_READY, M2D_BUYER_ADMIN_V5_FIXTURE_SOURCE PASS e M2D_BUYER_V5_PRICE_CONSUMER PASS. A fixture contém itemBase[module-01] como amount de 123456 centavos e o Buyer renderiza R$ 1.234,56. A resposta de /api/buyer-configuration continua interceptada; o endpoint protegido não é exercitado.

O mesmo teste e workflow permanecem nos blobs atuais de development. Isso confirma que o código que produziu a prova ainda está presente; não transforma a captura histórica em execução do head de development.

## Obrigações candidatas

| Chave candidata | Contrato / consumidor | Critério | Estado da evidência |
|---|---|---|---|
| TST002-DOM001-admin-write | DOM-001 / Admin V5 | Save grava itemBase[module-01] como amount, 123456 centavos, no payload V5. | PASS no browser local com store e Identity stub/in-memory. |
| TST002-DOM001-admin-readback | DOM-001 / Admin V5 | Nova leitura restaura 123456 centavos sem nova gravação. | PASS na mesma execução local; há asserção separada de reload e putCount. |
| TST002-DOM001-buyer-projection | DOM-001 / projeção Buyer | A fixture salva pelo Admin passa pela projeção Buyer real antes do DTO entregue à página. | Parcial: projeção real é chamada, mas não há asserção independente do campo DTO e a resposta da rota é interceptada. |
| TST002-DOM001-buyer-render | DOM-001 / página Buyer | A página renderiza o valor base projetado de R$ 1.234,56 para module-01. | PASS no browser local, usando a mesma fixture do save/readback no job Flow. |
| TST002-private-buyer-grant-boundary | TST-002 / endpoint Buyer autorizado | A concessão válida autoriza somente o Buyer e ausência/concessão inválida falha fechada. | UNKNOWN nesta amostra; o browser intercepta /api/buyer-configuration. |

Estas são cinco linhas candidatas para revisão, não cinco unidades aceitas no denominador. A escrita e a releitura são asserções distintas; a regra canônica ainda não define se formam uma obrigação de round-trip ou duas. A projeção e a renderização são camadas distintas; a projeção não tem assertion própria do DTO nesta execução. Preservar essa incerteza em vez de escolher uma contagem por conveniência.

## Mapeamento ARC e status

TST-002 e DOM-001 são os IDs diretos desta amostra. O plano relaciona DOM-001 de forma ampla a ARC-11, ARC-12 e ARC-16, mas as duas auditorias não encontraram regra que atribua cada linha candidata a um ARC específico. Manter ARC por linha como UNKNOWN até haver crosswalk explícito. Não associar a linha privada do Buyer ao contrato público Viewer ou DOM-010.

Os resultados citados são prova local no head da PR #661. Não provam Netlify Identity, sessão/grant real, Netlify Blob, publicação hospedada, produção, aprovação editorial nem esforço humano. Os minutos ativos, espera e retrabalho não foram medidos.

## Gates compartilhados

Contar cada execução uma vez: Admin hierarchy #46335973409, Flow layout browser #46335973443 e plano consultivo #46335973381. As duas primeiras cobrem as linhas candidatas locais; não multiplicar runs pelo número de obrigações.

## Disposição

- Manter TST-002 e DOM-001 parciais.
- Manter as cinco linhas como candidatas fora do denominador canônico até congelar a regra para round-trip, projeção/render e ARC por linha.
- Preservar a fronteira de grant como UNKNOWN; planejar prova negativa/positiva em harness autorizado separado, sem promover a fixture local a prova hospedada.
- Não atualizar o percentual ou a previsão de prazo com estas linhas ou com duração de PR/workflow.

## Adjudicação da amostra Admin→Buyer e limites (30/11)

As duas leituras independentes concordam sobre a evidência e seus limites, mas agrupam os registros de forma diferente: uma lista cinco asserções (escrita, leitura, projeção, renderização e concessão); a outra agrupa projeção e renderização e lista quatro candidatas. A contagem de asserções não deve virar contagem de obrigações.

**Julgamento provisório por contrato × consumidor × critério:** conservar três cadeias candidatas neste recorte, sem incluí-las ainda no denominador canônico:

1. **Admin V5, salvar e reabrir:** um round-trip; escrita e leitura são evidências distintas do mesmo critério de restauração. Passou no fixture local em memória.
2. **Entrega de preço no Buyer:** um fluxo do mesmo fixture pela projeção até o preço renderizado. O render passou localmente; a resposta de API foi interceptada e não há assertion independente do campo DTO, então a projeção continua parcial.
3. **Concessão de acesso do Buyer:** fronteira de autorização separada; permanece UNKNOWN nesta amostra.

Este agrupamento evita contar etapas internas de um fluxo como obrigações independentes. Se o manifesto canônico definir critérios autônomos para projeção e renderização, eles poderão ser separados com justificativa. ARC exato por cadeia continua UNKNOWN; TST-002 e DOM-001 permanecem parciais. Não há minutos ativos, espera ou retrabalho medidos.

## Readback de proveniência no development atual (30/11)

O Product development avançou de 6e03a488fa8fadbfb2a52c3d84f7ec3e2d013180 para 5806b0b95f2cc732214594a79ecf69455216a0b2. A comparação exata encontrou quatro arquivos alterados: o recibo piloto, o registro e dois arquivos do M2D Operations (tools/m2d_ops/ops.py e tools/m2d_ops/tests/test_ops.py). Os três arquivos que sustentam os runs históricos da PR #661 mantêm os mesmos blobs nos dois heads:

| Fonte | Blob nos dois heads |
|---|---|
| .github/workflows/flow-layout-browser.yml | 3e0167343fe718e9f0b676641da2f980df273571 |
| tests/admin-v5-save-browser.cjs | fa1209673ddcd4817f3d6b426054d5fe039a0573 |
| tests/buyer-v5-browser.cjs | 658484289d5c7f5cdfd747d871898e38a86d5443 |

A comparação de 4d43a62 até 5806b0b encontrou somente um documento de cobertura do grafo; os três blobs acima foram relidos no head 5806b0b. Isso confirma que o workflow e os testes usados na evidência histórica continuam presentes sem alteração no head atual. Não transforma os runs #46335973409, #46335973443 e #46335973381 em execução do head atual, nem acrescenta prova de Identity/Blob hospedado, grant real, publicação ou esforço humano.

## Preview #634 — leitura autenticada do Admin (30/11)

A leitura inicial da aba do Preview #634, deploy 6b0cdf6fdb1c1999eb5bd562, confirmou apenas que o painel Admin V5 carregou; naquela observação ainda não houve gravação. Essa limitação foi superada parcialmente por um readback autenticado posterior, registrado no crosswalk da PR #700 e detalhado no recibo DOM-010 atualizado. A evidência posterior não altera as três cadeias Admin→Buyer nem prova concessão privada do Buyer; consultar a seção abaixo.


## Readback posterior do Preview #634: escopo separado do Buyer

No deploy exato `6b0cdf6fdb1c1999eb5bd562`, originado do head `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`, foram feitos dois ciclos de publicação V5 ON/OFF com salvar, recarregar e ler de volta. A configuração terminou na versão 9, com publicação OFF. Enquanto ON, o Viewer público mostrou o preço base do módulo 01; uma chamada sem cabeçalho retornou o contrato 0.1 com sete módulos e sem `basePriceCents`; após o OFF final, o preço desapareceu. O readback está registrado em `docs/architecture/ci/dom-012-viewer-public-consumer-crosswalk-2026-11-30.md` na Product development `86c09642af246bdbda26737f9f525b8f22d6f499`.

Esse teste exercitou o limite de publicação de preço do Viewer público em Preview. Não chamou `/api/buyer-configuration`, não validou Identity ou concessão privada do Buyer, não capturou o corpo bruto 0.2 e não leu/escreveu produção. Portanto, a cadeia de grant continua UNKNOWN; DOM-011/TST-002 não recebem prova hospedada por este recorte, e DOM-010/DOM-012 seguem parciais.
