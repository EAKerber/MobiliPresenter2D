# GIT-003 — Classificação residual de páginas públicas

**Captura:** 2026-12-03  
**Refs exatas:** Product `main@03245cd333ec74a261bdc234dc3af2113514a559`; `development@56174252bbafd81788f88cbd6092965145f6154f`; merge base `221b54b2a41ecc8c338d1bf2cf67280cf165ce95`.  
**Árvores:** completas, `truncated=false`; main 833 arquivos, development 1.384. [Inventário completo](git-008-main-development-tree-diff-2026-12-03.json): 6 caminhos só em main, 557 só em development, 99 caminhos compartilhados com blobs diferentes (662 diferenças). O compare de commits é 68 main-only e 1.003 development-only; esses números são história, não funcionalidades.

## Delta em relação à captura de 2026-12-02

A árvore atual acrescenta 21 caminhos apenas em development e um novo caminho compartilhado com blobs diferentes; 19 pins de blobs previamente inventariados mudaram. O novo código `app/admin/admin-tabs-keyboard.js` é do Admin e está fora do recorte de páginas públicas (família CMP-017). O caminho compartilhado `tests/viewer-base-price-publication.test.cjs` tornou-se divergente após a captura anterior e pertence ao contrato de publicação/preço do Viewer (DOM-010/TST-011), não é uma mudança de runtime público. Os outros 20 dos caminhos adicionados são registros/evidências documentais; preservá-los como documentação não exige port de runtime. Os caminhos e blobs estão listados no JSON citado.

## Páginas públicas e assets

Os shells de páginas, tema/menu e ativos visuais já têm readbacks por família; esse inventário não transforma diferença de blob em diferença funcional. Para a regra móvel de `.environment-track`, consultar o [readback de navegação](git-003-public-pages-navigation-readback-2026-12-03.md). Em Chromium hospedado, os dois heads ficaram dentro da tolerância atual. WebKit passou no gate local para os mesmos blobs exatos, mas ainda não foi medido no deploy hospedado. Nenhum port CSS é indicado sem essa medida.

Os outros recortes classificados continuam separados e vinculados a seus consumidores: [configuração/Buyer](git-003-config-v5-buyer-readback-2026-12-02.md), [Viewer/máscaras](git-003-viewer-mask-family-readback-2026-12-02.md), classificação do header público e inventário de caminhos main-only. Nenhum dos recortes equivale à disposição semântica dos 662 caminhos completos.

## Estado

Não há base para integrar a árvore inteira. Os seis caminhos exclusivos de main já têm disposição no relatório específico; diferenças de conteúdo, implementação, documentação, testes e workflows continuam em famílias. GIT-003 segue parcial enquanto não houver prova WebKit hospedada para o carrossel e classificação completa das diferenças materiais restantes por consumidor/ID. A próxima ação é obter a medição WebKit no head/deploy exato e continuar a triagem por família, sem alterar main.
