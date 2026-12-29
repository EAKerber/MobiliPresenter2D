# GIT-003 — leitura atual do delta de runtime

**Captura:** 2026-12-03  
**Repositório:** `EAKerber/MobiliPresenter2D`  
**Refs exatas:** `main@03245cd333ec74a261bdc234dc3af2113514a559`; `development@a252c7c42ae5906e7cf66ab59a0ef0f06b3c3ac1`.  
**Escopo:** comparar árvores completas e classificar os caminhos de aplicação ainda relevantes. Este recibo não recomenda igualar as árvores nem substitui a classificação de todos os 125 IDs.

## Resultado estrutural

As duas árvores recursivas foram lidas sem truncamento: 953 caminhos em `main` e 1.738 em `development`.

| Relação entre árvores | Quantidade |
|---|---:|
| Só em `main` | 6 |
| Só em `development` | 791 |
| Mesmo caminho, blobs diferentes | 135 |
| Mesmo caminho, blob idêntico | 812 |

Os seis caminhos exclusivos de `main` são dois workflows de higiene, três manifests de disposições/retirada ligados a refs exatas e um snapshot ARC-13 histórico. **Nenhum caminho de aplicação existe somente em `main`.** Os dois caminhos de aplicação exclusivos de `development` são `app/admin/admin-tabs-keyboard.js` e `app/core/scene-component.css`.

Entre caminhos compartilhados com conteúdo diferente, 36 pertencem a `app/`. A árvore de aplicação de `development` não mudou entre a captura GIT-003 em `c46443b9fd1bb2128d1a9b55b70288a3ddfae71d` e o head atual; os recibos de aplicação daquela captura continuam apontando para os mesmos blobs. Isso não valida automaticamente cada diferença visual.

## Disposição dos recortes revisados

| Caminhos | Disposição |
|---|---|
| `app/core/published-configuration.js` e `app/tools/test-published-configuration.js` | A versão atual de `development` passa `scene` ao normalizador na leitura V3 publicada. A correspondente versão de `main` não passa esse contexto. O teste atual de desenvolvimento cobre registros V3 sem o mapa `objectAssets` e registros parciais, recuperando somente defaults cuja autoridade pertence à cena e preservando valores explícitos. O head de aplicação atual mantém os blobs já validados pela PR #779 e seu gate exato. É uma evolução presente em `development`; não há código de `main` para portar para esse destino. Isso não prova comportamento de Identity/Blob hospedados. |
| `app/viewer/INTEGRATION.md` | A seção adicional em `development` registra a topologia compartilhada do renderer e é documental/datada. Preservar como anotação daquele estado; não copiar para `main` como se fosse uma mudança de runtime ou decisão estética. |
| `app/viewer/viewer.css`, `app/core/scene-component.css`, `app/viewer/index.html` e `app/config/index.html` | `main` mantém regras estruturais da cena no CSS do Viewer. `development` carrega uma folha compartilhada antes das folhas próprias do Viewer e do Configurador, mantendo no CSS do Viewer a skin e os estados locais. A mudança é uma extração arquitetural para dois consumidores, não uma função ausente em `main` que precise ser importada para `development`. A equivalência visual exata entre os dois destinos não foi medida neste recibo; manter esse ponto como desconhecido e usar os gates visuais próprios antes de qualquer promoção. |
| Restantes caminhos de aplicação | Os mapas GIT-003 existentes cobrem famílias públicas, Admin/V5, Viewer/máscaras e menu/tema; esta captura não converte mera menção a um caminho em prova de equivalência. Os caminhos ainda sem disposição semântica explícita devem permanecer na fila. |

## Conclusão

A comparação atual não encontrou implementação de runtime exclusiva de `main` a ser integrada em `development`. As diferenças de aplicação revisadas são evolução própria da branch de desenvolvimento ou extração compartilhada; nenhuma justifica merge de árvore ou reversão para copiar a estrutura de `main`. O contrato visual Viewer/Configurador continua sem prova comparativa neste recibo.

GIT-003 permanece parcial: ainda falta classificar as demais diferenças de conteúdo, testes, workflows, documentação e evidências por intenção, consumidor, precedência e gate. A contagem de commits exclusivos não é tratada como contagem de funcionalidades.

**Validação:** leitura das duas árvores recursivas exatas; readback dos arquivos de aplicação citados; confirmação de que os blobs `app/**` não mudaram desde a captura `c46443b`. Nenhum código de produto foi modificado e nenhum teste foi executado nesta revisão.


## Readback de 2026-12-27

Product main@c2e92047d9b8f02e792e0fffd4ad9d73a19dab12 e development@46cc193495a4570f3465a61977c0c92e03a068da. As árvores recursivas têm 8 caminhos exclusivos de main, 578 exclusivos de development e 109 caminhos compartilhados com blobs distintos. Os números descrevem caminhos, sem equivalência com funcionalidades.

### Disposição dos caminhos exclusivos de main

| Caminhos | Decisão |
|---|---|
| .github/workflows/branch-hygiene-development-audit.yml, .github/workflows/branch-hygiene-development-retirement.yml | Preservar os controles de auditoria e retirada vinculados à main. Não copiar a autoridade de exclusão para development. |
| ops/branch-dispositions-development.json, ops/branch-hygiene-development-batch.json, ops/branch-hygiene-development-retirement.json | Preservar disposições e lotes fixados a refs e aprovações históricas. Não reutilizar como autorização atual de exclusão. |
| docs/architecture/arc13/inventory-refresh-main-2026-11-21.md | Preservar recibo histórico específico de main. |
| tests/arc13-classification-coverage.test.cjs | A cobertura de IDs e conflitos existe em development em tests/arc13-residual-consumers.test.cjs. O teste local passou. Não copiar o nome antigo. |
| tests/ci/public-gate-concurrency.test.cjs | Os contratos ARC-13 e NAV-005 existem em development em tests/ci/workflow-readiness-contract.test.cjs. Os seis testes locais do arquivo passaram. |

### Aplicação compartilhada

- app/about/index.html, app/access/index.html, app/access/manage.html, app/access/manage.js, app/how-it-works/index.html, app/index.html, app/ui-theme.css e app/viewer/index.html têm conteúdo igual após normalizar finais de linha, espaços nas bordas e valores de cache. O cache continua específico de cada entrega. A comparação textual não prova equivalência visual.
- app/admin.html contém revisão de cache do bundle e diferenças de espaço. app/admin/admin.js acrescenta fallback de catálogo e verificação de chaves próprias para rótulos de preços. Preservar a versão de development como candidata seletiva, com seus testes e pins. Sem decisão de deploy neste readback.
- app/app.js reorganiza o rótulo de contagem visível sem mudar os estados singular/plural. app/core/ui-copy.js acrescenta o fallback de base e reorganiza chaves existentes. Preservar contratos do catálogo e verificar consumidores ao promover.
- app/config/index.html possui revisões de cache dos contratos de configuração e cena. Promover apenas com os respectivos consumidores. app/tools/test-core.js adapta as verificações às revisões e à ordem de sincronização. O teste local passou com os 55 assets ausentes no checkout esparso restaurados por SHA e removidos após a execução.
- app/viewer/INTEGRATION.md é documentação de ownership do Viewer, sem efeito executável. Preservar os recibos dos respectivos destinos.

### Grafo operacional do pacote

GIT-005 depende da classificação GIT-003 e das intenções GIT-004. GIT-006 usa a fronteira resultante. As correções #1447 e #1449 exigem catálogo, consumidor Admin, cache e contratos juntos. A revisão documental #1448 é independente do runtime e não autoriza promoção integral. O snapshot M2D fa58094dbfe4213aa8b3804820c5c4eac9e33453f3e1b96d8b0b977b030c9dd8 mantém a distinção entre afinidade e dependência.

As diferenças restantes de workflows, testes, ferramentas, documentação e artefatos de revisão continuam sujeitas à classificação por contrato. Não há autorização para merge de árvore inteira.

### Dependências operacionais e caminho crítico

O grafo existente em `tools/m2d_ops/pilot-v5-notes.json` declara GIT-003 após GIT-001/002, GIT-004 após GIT-001, GIT-005 após GIT-003/004 e GIT-006 após GIT-005. O caminho crítico para concluir a reconciliação da divergência passa pela classificação das diferenças materiais e pelas intenções das PRs, seguido da definição da unidade mínima. As arestas não bloqueiam a revisão e integração seletiva de recortes independentes com origem e gate próprios.

As PRs #1448 e #1449 demonstram recortes independentes de rastreabilidade e do fallback de preços. A #1450 reuniu a classificação de divergência e os contratos de governança. A #1451 corrigiu o filtro de um gate sem alterar o runtime. A pendência de classificação integral em GIT-003 continua explícita. O M2D validou 125 IDs, pin do plano, ausência de arestas inválidas e de ciclos no snapshot de development `31ea80befc5dc0924652ec32ee3c5d967edfd36c`. O grafo é consultivo e não autoriza merge de árvore.


## Readback seletivo de 2026-12-27

Refs observadas: Produto main@02d2c42dedd28ee751de48a87d12a7ecf8da018b e development@23c600f0a119123dc4fb771737a02dac2a8988ec. A comparação recursiva completa encontrou 9 caminhos exclusivos de main, 582 exclusivos de development, 107 compartilhados diferentes e 830 idênticos. A base comum permanece 221b54b2a41ecc8c338d1bf2cf67280cf165ce95. As contagens descrevem árvores, sem equivalência funcional.

O novo workflow exclusivo de main, .github/workflows/private-navigation-main.yml, protege a publicação em main. Preservar a distinção de destino. A implementação app/core/private-navigation.js é idêntica nos dois refs; os testes do buffer incluem cenários adicionais. A PR #1475 publicou o rótulo de ambiente e a recuperação de logout. O recibo de higiene da #1475 e o da #1476 confirmam exclusão das respectivas refs após prova da árvore integrada.

| Caminhos compartilhados diferentes | Disposição seletiva |
|---|---|
| app/about/index.html, app/access/index.html, app/access/manage.html, app/how-it-works/index.html, app/index.html, app/viewer/index.html | Revisar versões de recursos e estrutura por destino. Preservar os consumidores e a geração próprios de development. |
| app/admin.html, app/config/index.html, app/tools/test-core.js | O buffer conserva revisões de configuração e cena e seus contratos de teste. Não substituir pelo HTML de main. |
| app/access/manage.js, app/ui-theme.css | A diferença observada no diff sem espaços ao fim é uma linha vazia final. Nenhuma mudança funcional demonstrada. |
| app/app.js, app/core/ui-copy.js | O rótulo de contagem tem organização distinta e o catálogo reorganiza chaves. Preservar contratos e validar consumidores em cada árvore. |
| app/viewer/INTEGRATION.md | Documentação de ownership distinta. Preservar os registros dos destinos. |

Os demais caminhos divergentes de testes, ferramentas, workflows e documentação ainda exigem classificação por contrato. Os caminhos exclusivos de higiene e seus manifests são específicos de main. Os testes exclusivos de main de cobertura ARC-13 e concorrência têm correspondentes no buffer descritos acima. O manifesto MD-001 de 27/12 registra as refs observadas sem autorizar exclusões.


## Publicação e limites de infraestrutura — 2026-12-29

Leitura seletiva de `main@4aebf6e024c9d6c613d7a03fae193619b4266dbd` e `development@91de4934daf85d4ffcd226081d6828af7f56ceb3`. O destino de produção mantém sua configuração própria. As diferenças abaixo não autorizam promover a árvore inteira.

| Caminhos | Intenção, consumidor e disposição |
|---|---|
| `netlify.toml`, `netlify/plugins/dom010-preview-v5-fixture/{index.js,manifest.yml,package.json}` | O buffer registra o plugin de prévia DOM-010. O código exige contexto deploy-preview, branch e número de PR aprovados, site e identificadores válidos. A gravação condicional usa apenas o deploy store e recusa registro existente. Preservar no buffer, sem ativar em main. O marcador não prova uma sessão Identity real. |
| `scripts/ci/dom010-preview-v5-fixture.mjs`, `scripts/ci/dom010-preview-v5-fixture-attest.mjs`, `.github/workflows/dom010-preview-v5-fixture.yml` | Preparação sintética e atestação do marcador no SHA da prévia autorizada. O workflow é específico de development. Não ampliar a lista de alvos ou promover sem revisão da fronteira. |
| `scripts/ci/compare-clean-publish-builds.mjs` | Diagnóstico local de equivalência de duas construções limpas, incluindo configuração e plugins. O escopo do buffer depende dos plugins presentes nele. Não executar como publicação. |
| `scripts/verify-design-system-reference-pin.mjs`, `scripts/vis002c-pin-lifecycle.mjs` | Verificação de proveniência e ciclo de autorização de tokens. O primeiro preserva referências sem uso em runtime. O segundo distingue referência, candidato e integração contextual autorizada. Preservar os contratos específicos e seus testes, sem ativação global. |
| `.github/workflows/private-navigation-main.yml`, workflows de higiene exclusivos de main | Proteção do destino publicado e retirada de refs mediante prova. Preservar em main. Workflows de auditoria e retirada específicos de development não substituem esses controles. |
| `tests/ci/visual-review.cjs` e consumidores de captura | Main #1552 passou a mascarar também os caminhos diretos de Flow, Stone e resumo. O buffer usa a mesma máscara diretamente ou pelo helper de revisão. A validação local verifica os quatro consumidores e seus gatilhos. |

O gate `dom010-preview-v5-fixture.yml` é restrito a prévias autorizadas. A diferença de arquivos de teste e auditoria remanescente continua em análise por contrato. Os SHAs acima identificam a leitura, sem afirmar equivalência de publicação ou autorização de exclusão.

## Readback dos workflows — 2026-12-29

Refs: main@78a749689dac63aa7ab83a8af011ffc62f3e05dd, development@6c006ca14851314fca00bb21469fc35367c86dd2. Base comum: 221b54b2a41ecc8c338d1bf2cf67280cf165ce95. A comparação ignora diferenças de fim de linha. Os nomes abaixo correspondem a arquivos em .github/workflows com extensão .yml.

As disposições descrevem finalidade e precedência dos gates. Os testes de cada domínio continuam necessários. Os workflows de diagnóstico e auditoria do buffer não autorizam promoção integral nem retirada de refs.

| Família e disposição | Workflows |
|---|---|
| Publicação e navegação pública, com contratos de header, roteamento e leitura hospedada separados | `about-skip-link-focus`, `nav005-public-header-browser`, `p-comp-01-public-menu-gate`, `public-production-readonly`, `public-routing-before-clerk` |
| Compilação e origem das páginas, com build limpo e verificação de fontes | `app-build-purity`, `arc03c-static-page-build-gate` |
| Contratos de inventário e proveniência, com gatilhos próprios de revisão | `arc13-inventory-integrity`, `vis002c-v03-product-pin` |
| Admin, Buyer, Viewer e interação do Configurador, com fixtures e limites próprios de acesso | `admin-hierarchy-browser`, `buyer-configuration-boundary`, `flow-layout-browser`, `keyboard-browser`, `mobile-browser`, `stone-browser`, `summary-pricing-browser`, `ux-auth-viewer-integration-gate`, `viewer-base-price-contract-gate` |
| Validação de ativos atuais e replay histórico de variantes | `candidate-assets`, `variant-fidelity` |
| Geometria UX-04 no buffer, sem autorizar mudanças de runtime em main | `development-ux04-geometry` |
| Higiene específica de development, mantida no destino | `branch-hygiene-development-audit`, `branch-hygiene-development-retirement` |
| Proteção de navegação específica de main, preservada no destino | `private-navigation-main` |
| Auditoria de acessibilidade e semântica no buffer | `development-a11y-semantic-fallback`, `development-accordion-semantic-reconcile`, `development-arc03-prototype-semantic`, `development-css00-readback`, `development-public-contrast-semantic`, `development-public-menu-legacy-semantic`, `development-public-navigation-semantic`, `development-viewer-nav005-semantic` |
| Diagnóstico de CI e navegação, com fontes e baselines históricos próprios | `development-ci-auth-identity`, `development-ci-auth-lineage`, `development-ci-baseline-cluster`, `development-ci-label500`, `development-ci-nav-boundary`, `development-ci-nav-css-causality`, `development-ci-nav-legacy`, `development-ci-v5-nav-clean`, `development-ci-v5local-provenance`, `development-ci-v5local-semantic` |
| Contratos públicos e de interface do buffer, com verificações de proveniência e linhagem | `development-cp-public-dto-parity`, `development-cp-public-family`, `development-cp-public-lineage`, `development-cp-public-prs-175-180`, `development-cpux-cluster`, `development-cpux-main-v5`, `development-main-authority-public`, `development-public-dto-fallback` |
| Referência visual e proveniência de tokens, com validação contextual | `development-vis002-context-audit`, `development-vis002-family-cluster`, `development-vis002-reference-pin`, `development-vis002c-arc03c-triad` |
| Operação e reconciliação no buffer, sem autoridade de publicação | `development-ds05a-snapshot`, `development-flow-v5-fixture`, `development-m2d-ops-live-snapshot`, `development-migration-inspector`, `development-pr-ancestors-vis002c`, `development-pr-roster-transition`, `development-test-impact-plan`, `development-viewer-price-gate`, `development-asset-provenance`, `dom010-preview-v5-fixture` |
| Política de evidências em ambiente isolado e auditoria de retenção | `evidence-policy-integration`, `evidence-retention-map` |

O teste de impacto existente verifica os comandos declarados, as condições permitidas e o acionamento automático dos próprios workflows e dos scripts identificáveis. A leitura cobre os 18 grupos do mapa consultivo e suas 29 rotas de execução. Isso não comprova cada asserção nem execução hospedada. A análise dos testes, ferramentas e documentos divergentes continua separada.
