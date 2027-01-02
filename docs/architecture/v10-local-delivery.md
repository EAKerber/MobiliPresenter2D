# Entrega local v1.0

## Estado e limites

A linha de base está fixada em `plan-v1.0-execution-register.json`. O plano v0.9 e suas emendas continuam no Design System. O registro separa recortes locais de integração e homologação hospedada. Os 79 IDs não representam 79 entregas concluídas.

O laboratório de lavanderia é local e não está publicado. O contexto comercial usa os contratos existentes do Viewer e V5. A administração de campanhas, vínculos e recursos comerciais e a área de negociações exigem Identity e armazenamento Netlify válidos. A autorização e os cálculos são refeitos no servidor. O responsável decidiu pelo endereço por empreendimento, inclusão manual de unidades, comissão sobre o líquido após desconto e contrato imprimível com revisão manual. Assinatura permanece futura.

## Verificação

Executar `npm run pages:sync`, `npm run build`, os testes descritos em `localVerification` no registro, `node app/tools/test-access-policy.mjs` e `node app/tools/test-core.js`. Testar os navegadores locais aplicáveis antes de homologação. Os testes locais não comprovam Identity, Blobs, publicação ou revisão assistiva hospedados.

## Publicação e recuperação

Consultar o painel oficial da equipe antes de qualquer lote hospedado. O painel é atualizado por hora. Em 01/01/2027 mostrou 0/300 minutos, 0 builds simultâneos e 444 no período anterior. Builds recentes do Produto levaram 15–21 segundos. Planejar até 5 minutos para um lote com até dois builds, mais 15 minutos de reserva operacional. Reavaliar se surgirem outros builds ou a medição estiver desatualizada. Registrar os builds reais e o saldo após o lote.

Usar development como buffer. Revisar o diff e os checks no SHA exato antes de promover seletivamente para main. A promoção pode iniciar um deploy de produção. Não fazer bypass, merge integral da árvore, migração de dados ou limpeza automática. Para recuperar código, reverter o commit da promoção após analisar efeitos de dados e deploy; snapshots comerciais emitidos permanecem imutáveis.

## Evidências e reexecução

Registrar o SHA de destino, o comando, resultado e contexto de cada verificação. Uma árvore idêntica permite reaproveitar a observação de conteúdo, preservando os SHAs de origem e integração. Isso não substitui checks exigidos no SHA de destino nem prova o comportamento de um deploy.

Reexecutar os checks aplicáveis quando mudar uma fonte, contrato, consumidor, fixture, configuração de execução ou contexto relevante. A seleção de testes é consultiva. Caminhos desconhecidos, diff vazio ou mudanças na infraestrutura de CI acionam o conjunto conservador. Os workflows e checks obrigatórios permanecem vigentes.

Para fontes fixadas por ARC-13, executar a pré-checagem de pins e a validação de crosswalk. Divergência exige revisão da fonte e das ocorrências antes de atualizar o pin. Preservar evidência histórica e não tratar a troca de hash como validação.

## Gates

O inventário estático dos SHAs de base contém 37 workflows em main, 76 em development e 34 caminhos compartilhados. A extração não apresentou avisos de parsing. A comparação identifica gatilhos e sinais de escrita, sem provar equivalência de asserções ou proteção efetiva. Manter checks obrigatórios e seletor conservador até validar as configurações reais.

## Pendências imediatas

Revisar o lote e os checks em development; validar acesso autenticado, persistência, isolamento e concorrência em ambiente hospedado; conferir os documentos originais de apoio e a matriz de componentes. Medir custo efetivo dos gates e confirmar proteções e checks exigidos. As decisões de endereço, inclusão, comissão e texto contratual estão registradas em `v10-execution-batches.md`.

O lote #1700 já foi integrado em development. O recorte seguinte permanece local até a revisão dos checks. A evidência hospedada sintética do lote anterior não comprova autenticação nem concorrência do novo recorte.


## Recorte local de verificação comercial e de cena

Base de development: 4a85a84e6eb3c4f92750e5606553e72e8db08e43.
Novas capturas e emissões exigem preço de cada serviço selecionado no escopo correto. A leitura de contratos antigos permanece preservada.
O teste integrado resolve duas campanhas pelo V5, captura preços distintos, emite contratos e confirma uma venda sem alterar o snapshot.
O navegador compara os limites declarados da lavanderia aos pixels dos SVGs em desktop e celular.
A suíte de contratos do workflow v10 passou localmente com 191 testes; o laboratorio passou em 1280x900 e 390x844.
Não houve novo deploy nem validação autenticada hospedada neste recorte.

## Iluminação por cena

O cálculo identifica luzes pelas entidades da cena e exige preço válido para cada luz visível. IDs de outras cenas não entram na estimativa. Os testes sintéticos cobrem múltiplas luzes e ausência de preço, sem publicar preços para a lavanderia. A suíte local passou em 197 testes. Cenas sem seleção de pedra não exigem preço de pedra; seleções explícitas inválidas bloqueiam a estimativa.

## Vínculos de cena no cálculo comercial

O resolvedor aceita um registro imutável de cenas revisadas fornecido pelo servidor. O registro padrão continua limitado à cozinha. O teste V5 usa uma segunda identidade sintética com geometria de referência existente, valida a captura e rejeita vínculos ausentes ou incompatíveis. A lavanderia real ainda não possui recursos comerciais aprovados.

O servidor seleciona os recursos revisados por versão de cena e rejeita versões desconhecidas. Um teste exercita duas identidades sintéticas no mesmo resolvedor, com preços independentes. A cozinha permanece a única cena registrada por padrão.

## Integração dos recortes de cena e inventário

A PR #1739 foi integrada em development no squash `bf2d923947328a82ed2701f4e46e72cd079d7b70`, com árvore `c453a5671410ae8a4abaff3d19b6f11393eb5817` idêntica ao candidato `ae002503bed5dfe6f6adcb67041f3b087a1c5980`. Quinze workflows passaram. Não houve nova prévia solicitada nem prova autenticada hospedada deste recorte. A lavanderia permanece sem publicação comercial.

No Design System, a PR #165 foi integrada em main no squash `ee3a86c7c9ccc148a501be6319da1993f8153e07`. A árvore `41608fc37c0f7568e7f7f4ff90f26e923aaa366e` corresponde ao candidato `904df20270558067fab2e05072d4c4f24dcabebe`. O inventário abrange nove workflows e distingue efeitos declarados de efeitos comprovados. A main do Produto não foi promovida.

## Lote local de paginação, acessibilidade e efeitos de CI

A #1740 integrou o registro no squash `f3158dc5bd4388cfaaca1aba16000e036a65bd44`. A #1741 integrou as regras padrão por cena em `9e12001665822ee0783d0b1738a86c798fa30e90`, com 11 workflows de push bem-sucedidos.

O próximo recorte permanece local. A listagem comercial percorre registros autorizados em páginas e preserva a navegação de contratos históricos. Os painéis aninhados do Admin expõem sua relação acessível e recebem foco. A análise de workflows associa efeitos declarados às condições de execução de cada etapa. A verificação estática não comprova efeitos hospedados.

Foram aprovados 138 testes direcionados, a navegação comercial em Chromium e o teste de hierarquia do Admin em Chromium. Os inventários locais foram regenerados e os vínculos de origem conferidos. Sem deploy ou homologação hospedada deste recorte.

A revisão local de promoção passou a exigir observação completa de capacidade da equipe e correspondência entre builds ativos e projeção. A suíte operacional passou em 63 testes sintéticos. A ferramenta continua consultiva e não acessa o painel nem executa deploy.

O diretório de clientes agora permite carregar páginas além dos primeiros 100 resultados autorizados. Um cursor ausente no escopo atual exige nova busca. Testes sintéticos cobrem 215 clientes com escopos diferentes, recusa de acesso e navegação por teclado em Chromium. Sem publicação deste recorte.

A #1742 integrou em development no squash fbca734b6096c38492523946966b948dd429622b, árvore ddeafbf0c3b13cd9e8d3a94a4b42324d268b3277. Os 12 workflows de push passaram. O usuário informou 14/300 minutos no painel da equipe. A produção permaneceu no deploy anterior.

O configurador de campanha resolve recursos físicos por identidade e manifesto. Duas cenas sintéticas são testadas sem permitir fallback para recursos da cozinha. O estudo de lavanderia permanece fora da publicação comercial.
