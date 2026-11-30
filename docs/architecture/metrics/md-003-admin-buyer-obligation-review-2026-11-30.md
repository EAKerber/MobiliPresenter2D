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