# GIT-003 — triagem dos 83 caminhos compartilhados com blobs diferentes

**Captura:** 2026-11-30T01:32:46Z  
**Refs exatas:** Product `main@19f6e2f6a257767af4833988950d3b04b8542f6a` / tree `5cf154ab8a764b2b7622062e072406cca18e92ed`; `development@5e7b1cabd367743a93cdbd958e0d2894584ec721` / tree `d8eefe75cef39d7cfc62c0fc0f68b89446db01b2`. Merge base `221b54b2a41ecc8c338d1bf2cf67280cf165ce95`.

## Resultado de árvore

A comparação recursiva das árvores GitHub foi completa e sem truncamento: 833 blobs em `main`, 1.276 em `development`; 6 caminhos só em `main`, 449 só em `development` e **83 caminhos compartilhados com blobs diferentes**. São 66 commits exclusivos de `main` e 759 exclusivos de `development`; ancestry não é contagem de funcionalidades.

Os seis caminhos exclusivos de `main` já têm disposição no [relatório de main-only](git-003-main-only-disposition-2026-11-30.md). Nenhum foi identificado ali como candidato funcional.

## Primeira classificação por família de consumidor/caminho

A tabela agrupa todos os 83 caminhos uma única vez. É uma **triagem por localização, nome e autoridade provável**; não prova, por si, que o comportamento já seja equivalente ou esteja faltando. Os itens semânticos continuam desconhecidos até comparação do conteúdo e contratos consumidores.

### Workflows e disparos — 20

```text
.github/workflows/about-skip-link-focus.yml
.github/workflows/admin-hierarchy-browser.yml
.github/workflows/app-build-purity.yml
.github/workflows/arc03c-static-page-build-gate.yml
.github/workflows/arc13-inventory-integrity.yml
.github/workflows/buyer-configuration-boundary.yml
.github/workflows/candidate-assets.yml
.github/workflows/development-access-dto-boundary.yml
.github/workflows/development-ux04-geometry.yml
.github/workflows/flow-layout-browser.yml
.github/workflows/keyboard-browser.yml
.github/workflows/mobile-browser.yml
.github/workflows/nav005-public-header-browser.yml
.github/workflows/public-production-readonly.yml
.github/workflows/public-routing-before-clerk.yml
.github/workflows/stone-browser.yml
.github/workflows/summary-pricing-browser.yml
.github/workflows/variant-fidelity.yml
.github/workflows/viewer-base-price-contract-gate.yml
.github/workflows/vis002c-v03-product-pin.yml
```

### Admin, V5, Buyer, acesso e preços — 19

```text
app/access/index.html
app/access/manage.html
app/admin.html
app/admin/admin.js
app/config/index.html
app/core/published-buyer-projection.js
app/tools/test-core.js
app/tools/test-published-buyer-projection.js
app/tools/test-v5-endpoint-safety.js
netlify/functions/configuration.mjs
tests/admin-hierarchy-browser.cjs
tests/admin-v5-save-browser.cjs
tests/buyer-configuration-endpoint.test.mjs
tests/buyer-v5-browser.cjs
tests/ci/config-unlocked-local-diagnostic.mjs
tests/ci/local-buyer-config-server.mjs
tests/ci/prepare-local-v5-browser.sh
tests/ci/viewer-base-price-trigger-contract.test.cjs
tests/private-menu-logout-browser.cjs
```

### Páginas públicas, cópia, navegação e ARC-13 — 22

```text
app/about/index.html
app/core/ui-copy.js
app/how-it-works/index.html
app/index.html
app/landing/landing.css
architecture/arc13/ui-text-candidates.json
architecture/fragments/primary-header.fragment.html
architecture/generated/primary-pages.manifest.json
architecture/pages/about.page.html
architecture/pages/how-it-works.page.html
architecture/pages/root.page.html
architecture/pages/viewer.page.html
docs/architecture/arc13/inventory-refresh-development-2026-11-21.md
tests/arc03c-source-authority.test.mjs
tests/arc13_line_ending_normalization_test.py
tests/ci/nav-flow-responsive-crossbrowser.cjs
tests/ci/public-navigation-semantic-browser.mjs
tests/how-accordion-grid-browser-gate.mjs
tests/public-image-fallback-browser.mjs
tests/public-pages-smoke.cjs
tools/arc13/README.md
tools/arc13/scan-js-sinks.mjs
```

### Viewer, cena e renderização — 4

```text
app/viewer/index.html
app/viewer/scene-adapters.js
app/viewer/viewer.js
tests/mobile-pip-main-browser.cjs
```

### Tema, acessibilidade e tokens visuais — 6

```text
app/ui-theme.css
design-system/pins/vis-002/context-v0.3.0/PIN.json
tests/keyboard-browser.cjs
tests/ui-theme-browser.cjs
tests/ui-theme-contract.cjs
tests/vis002c-v03-scoped-raster.mjs
```

### Ferramentas e operações de higiene Git — 7

```text
docs/work/r1-branch-hygiene.md
ops/branch-dispositions.json
ops/branch-hygiene-batch.json
tests/test_branch_hygiene_retry.py
tests/test_branch_hygiene_squash.py
tools/branch_hygiene_apply.py
tools/branch_hygiene_plan.py
```

### Estado e handovers — 5

```text
CURRENT_STATE.md
README.md
docs/architecture/vis002c-v03-product-integration-2026-10-24.md
docs/handoffs/ARCHITECTURE-CURRENT-2026-10-22.md
docs/handoffs/HANDOVER-CURRENT-2026-10-26.md
```

## Delta examinado com mais detalhe

O recorte Admin/V5/Buyer tem um seam validado localmente pela PR #661: Admin salva e relê um registro sintético com preço `itemBase`; o Buyer recebe o mesmo registro, aplica a projeção e renderiza o valor. O browser do Buyer intercepta o endpoint e o Admin usa store em memória; Identity/Blob hospedado não foi provado. O flag do Viewer e o grant Buyer permanecem contratos separados. Ver [crosswalk TST-002/DOM-001](../ci/tst-002-dom-001-admin-buyer-price-boundary-crosswalk-2026-11-30.md).

## Disposição e próximo passo

- Não fazer merge de árvore inteira nem inferir ausência funcional pelo tamanho do diff ou histórico.
- Revisar o conteúdo dos 83 caminhos por família e identificar equivalências e deltas reais com os consumidores e gates correspondentes.
- Usar os pacotes pequenos da família Admin/Buyer como referência de execução; manter os demais UNKNOWN até leitura exata.
- GIT-003 permanece parcial: a classificação semântica completa dos 83, a seleção e integração de pacotes, e seu readback ainda faltam.

Nenhum arquivo de produto foi alterado por esta triagem.