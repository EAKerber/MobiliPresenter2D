# Continuidade do Plano Diretor v0.9

O registro canônico é [plan-v0.9-execution-register.json](../architecture/plan-v0.9-execution-register.json). Consulte o [protocolo do Design System](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/EXECUTION_PROTOCOL.md) e o [plano v0.9](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md). O registro separa reconciliação, desenvolvimento, main, validação e publicação.

## Ponto de retomada

Leitura em 2026-12-26 UTC. Revalidar as referências antes de agir.

- Produto development @ 5f5f6616a4e3735bd8ea7d150ea7aaf7444f4225 após #1396. A #1395 integrou o mapeamento de 26 grupos de assertions; a #1396 corrigiu os gatilhos dos controles de acesso e preços. Os gates de acesso, navegador, PostgreSQL descartável e preço passaram.
- Produto main @ c6e2ee1a13bff13b2762ecab32af976710a1c17d após a promoção seletiva #1397. Os gates pós-merge de acesso e preço passaram. A higiene automática de #1396 e #1397 retornou exclusão com preservação e readback nos runs 52019850888 e 52020401784.
- O deploy de produção publicado continua 6b303b90cb50baf237ccae04, commit 0d2ae29e1858bb0423bf041689bd90dd83bd7e2d. As promoções posteriores citadas alteram testes e CI; não constituem prova de nova publicação.
- Design System main @ 4a26d15c1a21c993d432a136e7f5455ea974d3fc. Nenhuma PR aberta na consulta. Produto: #1373 draft, head c10508f437c738879f60cd084ef2ae22dcf6e410, para main. Preservar o trabalho de acesso; a homologação positiva exige armazenamento isolado e conta autorizada.
- GIT-006 e GIT-022 têm fronteiras e limpeza verificadas nos dois destinos. TST-002 e TST-004 continuam parciais fora dos recortes verificados. A revisão humana visual/assistiva e os originais de DOC-002 permanecem pendentes.

## Próximas ações

1. Atualizar refs, PRs, gates e deploys. Usar snapshot, execution e context do M2D Operations sobre as refs atuais para selecionar um pacote coeso de obrigações abertas.
2. Priorizar implementação e consumidores com evidências reutilizáveis. Integrar em development após gates; promover seletivamente para main quando todos os critérios aplicáveis estiverem cumpridos.
3. Não usar produção como fixture. Para #1373, manter a prova hospedada positiva em espera até haver identidade e armazenamento isolados; continuar as frentes independentes.
4. Revisar os estados visuais e assistivos apenas com a autoridade necessária. Localizar os originais de DOC-002 e verificar seus hashes. Preservar estados parciais quando faltar prova.

## Limites

A seleção de testes é consultiva e preserva os controles obrigatórios. Uma prévia pronta não comprova publicação. Não gravar em produção para validar um fluxo, nem remover refs fora da higiene autorizada. Manter evidências temporárias com retenção limitada.
