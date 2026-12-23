# Continuidade do Plano Diretor v0.9

O registro canônico é [plan-v0.9-execution-register.json](../architecture/plan-v0.9-execution-register.json). Consulte o [protocolo do Design System](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/EXECUTION_PROTOCOL.md) e o [plano v0.9](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md). O registro separa reconciliação, desenvolvimento, main, validação e publicação.

## Ponto de retomada

- Product `development@b979dcbf5c035e092e2a920bf6ff61ce07187670` após #1316. #1315 corrigiu a liberação da cena do Viewer e #1316 cancelou atalhos interrompidos. A higiene de #1316 excluiu a branch exata com readback PASS no run 51204543867.
- Product `main@a9af28cd8956cb7eb7188dead00ce15a443becef` permanece separado. A candidata seletiva local `814d86462c704237c2487a285fec1cccc0eaac88` passou a suíte completa. A revisão automática bloqueou abrir sua PR contra main sem autorização específica. A branch remota ainda está em `f6715e18`; não há PR nem merge para main. Revalidar após autorização.
- Design System `main@65409d92f4eddb701eddcc606c3f6acd7b00e265`. A [#152](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/pull/152) propõe preservar links históricos e corrigir dois resíduos editoriais; segue aberta. Confirmar head, gates e autorização antes de integrar.
- A higiene de #1315 concluiu no [run 51202880010](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/51202880010). Verificar o recibo antes de inferir exclusão. Sete recibos antigos preservaram referências por sobreposição ou deriva de inventário. A causa específica da deriva permanece desconhecida. Reconsultar cada resultado pelo mecanismo autorizado.

A leitura de PRs em 2026-12-22 não encontrou nenhuma aberta no Produto e somente #152 no Design System. Manter #152 aberta até autorização específica e confirmação dos controles aplicáveis. O head documental é a0c49bccfc169e89e0382af1955fb2c14dbf38b5. A ausência de checks não comprova aprovação. Reconsultar antes de integrar.

## Próximas ações

1. Atualizar as refs remotas e consultar PRs, checks e deploys atuais. Os SHAs acima são um ponto de referência histórico.
2. Usar `tools/m2d_ops/ops.py snapshot`, `execution` e `context` com as refs atualizadas para escolher um pacote coeso. O resultado é consultivo. O registro mantém os 125 IDs e os critérios pendentes.
3. Priorizar as lacunas de produto e consumidor ainda abertas. Manter separado o fluxo positivo de identidade/armazenamento que requer fixture isolada, a revisão assistiva real e as decisões visuais humanas.
4. Integrar pacotes validados em development. Promover seletivamente para main somente com autoridade e gates aplicáveis. Reutilizar evidências com escopo e SHA adequados.

## Limites

A seleção de testes é consultiva e preserva os controles obrigatórios. Uma prévia pronta não comprova publicação. Não gravar em produção para validar um fluxo, nem remover refs fora da higiene autorizada. Manter evidências temporárias com retenção limitada.
