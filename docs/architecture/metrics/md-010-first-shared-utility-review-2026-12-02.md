# MD-010 — Revisão do primeiro pacote vertical compartilhado

**Data:** 2026-12-02  
**Product:** main@7ed8afca55270793ba2e1efc1e29226c86624706; development@e599f009ff958517b2f959b27df9b6cefe6ed882, árvore 6cc889fc34046aee3cc4bbd3d1f4b85feb9fc2c7  
**Design System:** main@9613116b85c6db560659bc3c396c3e6c0ac7a76c; plano v0.9 blob 59bb530b14172eb9772b9f89bb62272173f4381c

## Pacote escolhido

A primeira família pequena com consumidores conhecidos é a utilidade acessível .visually-hidden, compartilhada entre:

- o texto de marca acessível do Admin em app/admin.html;
- o título real da página Config em app/config/index.html.

Ela mantém conteúdo disponível a tecnologias assistivas sem receber foco. A regra única está em app/ui-theme.css. A utilidade Config .sr-only continua separada porque tem consumidores e uso distintos; não deve ser fundida por semelhança de nome.

## Critérios do plano

| Critério MD-010 | Leitura neste recorte |
|---|---|
| Família pequena e consumidores conhecidos | Confirmado: dois consumidores de texto não focável, Admin e Config. |
| Papel semântico e decisão homologada | Parcial: o papel de texto assistivo está explícito no markup e CSS. Não achei recibo de aprovação ARC específico do pacote; a aprovação histórica não é inferida. |
| CSS/JS realmente carregados | Confirmado para o CSS. CSS-00 mapeia ui-theme.css como última folha nos oito shells; a folha e os dois shells permanecem nos hashes atuais listados abaixo. |
| Baseline visual e funcional | Parcial: gates verificam geometria computada, semântica e não focabilidade. Não há recibo raster antes/depois desta migração. |
| Duplicação real de autoridade | Confirmado: a regra não aparece em app/admin/admin.css nem em app/styles.css; .sr-only é uma regra distinta e permanece local. |
| Menor implementação compartilhada | Confirmado: uma regra em app/ui-theme.css, sem mudança de runtime nesta revisão. |
| BT-10/BT-20 e testes de integração | Parcial: a suíte browser compartilhada passou no head exato da PR #797; PR #504 também registrou gates de browser no head exato. Não atribuo a estes recibos BT-10/BT-20 formal sem mapeamento nominal e assertivo desses gates. |
| Aprovação operacional antes da mudança | Desconhecido no histórico. O pacote já existia antes desta revisão; não há evidência suficiente de que a aprovação precedeu a implementação. Nenhuma alteração CSS foi feita aqui. |
| Comparação antes/depois | Parcial: as propriedades funcionais finais são verificadas; falta comparação direta vinculada ao estado pré-extração. |
| Integração e duplicação editável | Confirmado em main e development. PR #504 integrou a extração em main; PR #481 integrou em development; PR #797 restaurou o contrato de ownership que faltava em development. |

## Fontes e validação

### Fontes atuais em development@e599f009ff958517b2f959b27df9b6cefe6ed882

| Caminho | Blob |
|---|---|
| app/ui-theme.css | 4fe3fb02fff44cc38e55ce6bee2569bdf48b4d15 |
| app/admin/admin.css | a0649f7c42071200f83617592251e4698951245a |
| app/styles.css | 95c0f6e0b4819244fc588ba69c22f80199cfd293 |
| app/admin.html | 0d3b32daf6099643c82e739380a3eee6f14464bb |
| app/config/index.html | 612db51043e915bf22bd6522fd9940c245071b24 |
| tests/ui-theme-browser.cjs | 88c30c62222a85eecf5cc5329e913f2d4bd99385 |
| .github/workflows/mobile-browser.yml | c228a92f067457ed8400c78716228051394fba83 |
| tests/ui-theme-contract.cjs | d3ce2fab6c4e5ac8b891521f35c177bba53c4fdb |

O CSS-00 de 02/12 (blob aea58d120422c67a85ef6ee13e3df92fa8b39725) registra os oito shells, a ordem das folhas e os consumidores. A releitura atual confirma que os três arquivos CSS e os dois shells listados acima mantêm esses blobs em development. Na árvore atual de main, app/ui-theme.css é 2a4f7029637b76f97b2df24ff747ecdaa499a838; app/admin/admin.css e app/styles.css também não definem .visually-hidden.

### Gates, sem misturar evidências

- PR #504: extração integrada em main no squash be7b279bbac904a987bf9638af2c4dfb3ea72bdd, a partir do head 74a0ec7175b76bb5eddf57900464107f6284eb71. O recibo existente reporta os 10 workflows do head exato aprovados e browser assertions de ownership, geometria, texto acessível e foco.
- PR #797: head 35394d1b4726e7b579eb9dd48b64b08107b98d96, árvore 6809efac139d8214a34567760917fc2ad1363044; Mobile browser run #46886397504 e impact plan #46886397255 passaram. O job do browser inclui Verify theme controls across all shells. O arquivo tests/ui-theme-browser.cjs tinha blob 88c30c62222a85eecf5cc5329e913f2d4bd99385 no head e no merge 30cedd477b4dedbc4a2839c54ca275ccff9367ec; esse mesmo blob permanece em development@e599f009ff958517b2f959b27df9b6cefe6ed882. Assim, a asserção restaurada foi executada no head final da PR #797. Isso é prova do gate naquela PR e paridade dos arquivos relevantes, não uma execução da árvore inteira atual.
- O run #46808042289 pertence à PR #779 e usou um blob anterior de tests/ui-theme-browser.cjs; ele não substitui a validação mais recente da PR #797.
- Após a PR documental #819, os gates de inventário e plano passaram no head exato, e o snapshot M2D pós-merge passou em development@e599f009ff958517b2f959b27df9b6cefe6ed882. Eles validam inventário/estrutura, não a suíte CSS.

Nenhum teste foi iniciado manualmente nesta revisão; as execuções acima são recibos de CI já existentes. Nenhuma mudança de CSS, publicação ou produção foi feita.

## Disposição

Marcar MD-010 partial em reconciliação, development, main e validação técnica. O pacote escolhido e sua integração são verificáveis; o DoD integral ainda não está demonstrado porque falta o recibo de aprovação operacional anterior à implementação e uma comparação direta antes/depois. Não há justificativa técnica para alterar novamente o CSS neste momento.

**Próximo passo:** preservar este pacote como primeiro recorte; antes de declarar MD-010 completo, localizar uma decisão de aprovação já existente ou registrar a decisão aplicável sem reescrever a história, e fechar uma comparação funcional antes/depois com os mesmos consumidores e propriedades.

## Comparação direta do pacote extraído

O pai 94560aa9c4dfc2871a6eb1035b6ecaa283224453 de be7b279b contém a regra em ambos os estilos locais. Os blobs originais são 81b115d4a15409d5c46ba5590a19ef587d785a0f (Admin) e eb346a41ad91f6dc53875cb954e9018fdc1dd713 (Config). As nove declarações e a ordem são idênticas à regra compartilhada após a extração. O contrato tests/ui-theme-contract.cjs fixa a regra histórica e compara a regra atual. O gate tests/ui-theme-browser.cjs verifica geometria, texto acessível e foco nos dois consumidores reais. A comparação cobre a utilidade e seus consumidores. O recibo de aprovação operacional anterior à extração continua desconhecido.
