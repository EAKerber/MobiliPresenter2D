# GIT-003 — Classificação residual de páginas públicas

**Leitura atual:** 2026-12-03T19:56Z  
**Refs exatas:** Product `main@03245cd333ec74a261bdc234dc3af2113514a559`; `development@c46443b9fd1bb2128d1a9b55b70288a3ddfae71d`; merge base `221b54b2a41ecc8c338d1bf2cf67280cf165ce95`.  
**Árvores completas:** main `205aa24569bb064eed8ef38d0fbe85ac350bc058` (833 arquivos); development `4dc7f4b6be35891a918bfa02f574f34549664e47` (1386 arquivos). A comparação por arquivo encontra 6 exclusivo em main, 559 exclusivos em development, 99 caminhos compartilhados com conteúdo diferente e 728 iguais. [Inventário estrutural atual](git-008-main-development-tree-diff-2026-12-03.json). A comparação de commits é 68 commits exclusivos em main e 1005 em development; isso descreve ancestralidade, não funcionalidades.

## Evidência hospedada concluída

PR #887, head `5ebfd523bd0f925d0ab61fb3ad67b30391468ebc`, foi integrada por squash em development como `c46443b9fd1bb2128d1a9b55b70288a3ddfae71d`. A árvore do head da PR é `4dc7f4b6be35891a918bfa02f574f34549664e47`; a árvore integrada atual é `4dc7f4b6be35891a918bfa02f574f34549664e47`. O Deploy Preview #887 está READY (`6b11c4904c4980afee4841e7`, commit_ref `5ebfd523bd0f925d0ab61fb3ad67b30391468ebc`). O check `hosted-public-webkit` passou no head exato; o gate local `public-nav-contract` também passou em 124 cenários nos dois engines. Isso fecha somente a lacuna de execução WebKit hospedada para o contrato público de navegação; não fecha a disposição semântica completa do delta.

## Caminhos exclusivos de main

Os seis arquivos exclusivos de main continuam os mesmos: dois workflows e três manifestos de governança de higiene para development, mais o relatório histórico do inventário ARC-13 sobre main. Nenhum deles altera o runtime do produto. Não há funcionalidade pública de main neste recorte que exija promoção; preservar a autoridade de main e não integrar a árvore inteira.

## Classificação residual

Os relatórios por consumidor seguem separados: [configuração/Buyer](git-003-config-v5-buyer-readback-2026-12-02.md), [Viewer/máscaras](git-003-viewer-mask-family-readback-2026-12-02.md), [navegação pública](git-003-public-pages-navigation-readback-2026-12-03.md) e os inventários ARC-13. A existência de diferenças de blob não prova diferença funcional. A classificação por consumidor/ID das diferenças materiais restantes continua incompleta, portanto GIT-003 permanece parcial.

**Próxima ação:** continuar a disposição semântica dos caminhos materiais restantes por consumidor e obrigação, reutilizando os readbacks existentes; manter separados os seis arquivos de governança/main-only e não propor integração ampla.
