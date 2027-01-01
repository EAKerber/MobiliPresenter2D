# Entrega local v1.0

## Estado e limites

A linha de base está fixada em `plan-v1.0-execution-register.json`. O plano v0.9 e suas emendas continuam no Design System. O registro separa recortes locais de integração e homologação hospedada. Os 79 IDs não representam 79 entregas concluídas.

O laboratório de lavanderia é local e não está publicado. O contexto comercial usa os contratos existentes do Viewer e V5. A administração de campanhas, vínculos e recursos comerciais e a área de negociações exigem Identity e armazenamento Netlify válidos. A autorização e os cálculos são refeitos no servidor. O responsável decidiu pelo endereço por empreendimento, inclusão manual de unidades, comissão sobre o líquido após desconto e contrato imprimível com revisão manual. Assinatura permanece futura.

## Verificação

Executar `npm run pages:sync`, `npm run build`, os testes descritos em `localVerification` no registro, `node app/tools/test-access-policy.mjs` e `node app/tools/test-core.js`. Testar os navegadores locais aplicáveis antes de homologação. Os testes locais não comprovam Identity, Blobs, publicação ou revisão assistiva hospedados.

## Publicação e recuperação

Consultar o painel oficial da equipe antes de qualquer lote hospedado. O painel é atualizado por hora. Em 01/01/2027 mostrou 0/300 minutos, 0 builds simultâneos e 444 no período anterior. Builds recentes do Produto levaram 15–21 segundos. Planejar até 5 minutos para um lote com até dois builds, mais 15 minutos de reserva operacional. Reavaliar se surgirem outros builds ou a medição estiver desatualizada. Registrar os builds reais e o saldo após o lote.

Usar development como buffer. Revisar o diff e os checks no SHA exato antes de promover seletivamente para main. A promoção pode iniciar um deploy de produção. Não fazer bypass, merge integral da árvore, migração de dados ou limpeza automática. Para recuperar código, reverter o commit da promoção após analisar efeitos de dados e deploy; snapshots comerciais emitidos permanecem imutáveis.

## Gates

O inventário estático dos SHAs de base contém 37 workflows em main, 76 em development e 34 caminhos compartilhados. A extração não apresentou avisos de parsing. A comparação identifica gatilhos e sinais de escrita, sem provar equivalência de asserções ou proteção efetiva. Manter checks obrigatórios e seletor conservador até validar as configurações reais.

## Pendências imediatas

Revisar o lote e os checks em development; validar acesso autenticado, persistência, isolamento e concorrência em ambiente hospedado; conferir os documentos originais de apoio e a matriz de componentes. Medir custo efetivo dos gates e confirmar proteções e checks exigidos. As decisões de endereço, inclusão, comissão e texto contratual estão registradas em `v10-execution-batches.md`.

O lote #1700 já foi integrado em development. O recorte seguinte permanece local até a revisão dos checks. A evidência hospedada sintética do lote anterior não comprova autenticação nem concorrência do novo recorte.
