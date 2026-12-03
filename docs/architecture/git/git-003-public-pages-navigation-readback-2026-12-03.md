# GIT-003 — Navegação pública e carrossel de ambientes

**Captura:** 2026-12-03  
**Refs exatas:** Product `main@03245cd333ec74a261bdc234dc3af2113514a559` / tree `205aa24569bb064eed8ef38d0fbe85ac350bc058`; `development@56174252bbafd81788f88cbd6092965145f6154f` / tree `0b44ddbdc517b44b9f2f2f935fabc8b720704c0d`.  
**Inventário estrutural:** [git-008 de 2026-12-03](git-008-main-development-tree-diff-2026-12-03.json), captura recursiva completa.

## Diferença de CSS do carrossel

O recorte mobile de `app/landing/landing.css` é a diferença de produto desta revisão:

- `main` (blob `ba7986155558b09b335f506da9cc125ed84f8ac7`): `.environment-track { display:flex; width:max-content; gap:8px; }`
- `development` (blob `d2ce868ccf8f97021f839fc1824a66078b1332b8`): `.environment-track { display:flex; gap:8px; }` com comentário dizendo que a largura intrínseca pode acrescentar rolagem fantasma no WebKit.

No Deploy Preview imutável do head exato de development, deploy `6b11b2cc35b14455f380c41a` READY em `56174252`, a medição Chromium em 390×844 encontrou viewport 362 px, rolagem total 739 px e distância máxima 377 px; a borda final do último cartão ficou em 739,316 px, cerca de 0,316 px além do limite (arredondamento de `scrollWidth`). Na produção imutável da main, deploy `6b10e7c2c5ba5d73e261945f` READY em `03245cd`, a mesma medição encontrou viewport 362 px, rolagem total 742 px, distância máxima 380 px e 2,684 px de espaço final. Ambos os estados foram aceitos pela tolerância atual de ±8 px; isso não demonstra diferença material de uso.

## Cobertura de navegador e gatilhos

A execução #171 (`47015230035`, commit `78964f2e26dabde5066863891e728339049a9e96`) passou os 124 cenários NAV-004/NAV-005 em Chromium e WebKit. Os blobs de CSS e teste nessa execução são iguais aos de development@561742. O job serve a aplicação estática local; por isso, o resultado WebKit não prova o comportamento hospedado no Deploy Preview.

Os gatilhos atuais estão separados por destino:

- `nav005-public-header-browser.yml` em main e development dispara somente em PRs com base em `main`; as listas de caminhos divergem.
- `development-public-navigation-semantic.yml` dispara em PRs/pushes para `development` e declara `workflow_dispatch`; seu runner também é local e o arquivo existe apenas em development. Não há nesta captura um gate WebKit hospedado que consuma o deploy exato.

## Disposição

O readback Chromium hospedado mostra um desvio pequeno e dentro da tolerância. A cópia atual de WebKit passou sobre os mesmos blobs de fonte/teste, porém somente no servidor local do workflow. Manter `GIT-003` parcial e não alterar o CSS por inferência; obter uma medição WebKit do deploy exato antes de recomendar port ou mudança de layout. A árvore inteira contém 662 diferenças e este recorte não aprova integração ampla.
