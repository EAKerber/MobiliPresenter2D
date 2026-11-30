# GIT-003 — disposição dos caminhos exclusivos de main

**Captura:** 2026-11-30  
**Repositório:** `EAKerber/MobiliPresenter2D`  
**Refs examinadas:** `main@19f6e2f6a257767af4833988950d3b04b8542f6a`; `development@3f4cef398ccfbb1fef8ebd2d70b1df6565de0232`.  
**Merge base:** `221b54b2a41ecc8c338d1bf2cf67280cf165ce95`.  
**Escopo:** disposição semântica dos caminhos presentes apenas na árvore atual de `main`; isto não aprova integração nem equivale à classificação de toda a divergência.

## Resultado da comparação

O compare de commits informa 66 commits exclusivos de `main` e 757 exclusivos de `development`. Esses números descrevem a história desde o merge base; não são uma contagem de funcionalidades ausentes.

A comparação recursiva das árvores completas encontrou 6 caminhos exclusivos de `main`, 448 exclusivos de `development` e 83 caminhos presentes nos dois lados com blobs diferentes. Portanto, a revisão dos seis caminhos abaixo é apenas uma parte delimitada do GIT-003. Os 83 caminhos com conteúdo divergente ainda exigem classificação por família e validação no contexto dos consumidores.

Um exemplo de diferença histórica que não representa falta atual: `app/core/public-video-fullscreen.js` tem o mesmo blob (`3913d4d1f04f671e9539cc102a3f13befb588405`) em ambas as refs.

## Disposição dos seis caminhos exclusivos de main

| Caminho | Blob em main | Disposição |
|---|---|---|
| `.github/workflows/branch-hygiene-development-audit.yml` | `697ff3521f2b09c105913e387f0936b6478eb921` | Manter exclusivo de `main`. O workflow audita um manifesto destinado à higiene de refs de `development` quando a alteração entra em PR para `main`; copiá-lo para `development` não acrescenta um gate funcional desse ramo. |
| `.github/workflows/branch-hygiene-development-retirement.yml` | `e3427aa327bdb4f4daf3b630528743ba6a539a59` | Manter exclusivo de `main`. A auditoria corre em PR e a aplicação só após push em `main`, preservando a fronteira operacional de remoção. Não promover esse executor. |
| `docs/architecture/arc13/inventory-refresh-main-2026-11-21.md` | `74df3aa851dc7a72756c2ded1f95c3c86dd069d5` | Não copiar como estado atual. É um registro histórico da baseline `main@5b299341` de 21/11/2026; suas observações continuam úteis apenas como evidência datada. |
| `ops/branch-dispositions-development.json` | `8880052a1a0da410737c936f7738d4c2b6ff20e4` | Não promover nem reutilizar. Contém disposições com branches, SHAs, PRs e trees específicos. |
| `ops/branch-hygiene-development-batch.json` | `0e4a329a1e36a5897772dfe5597cd55ace0d5410` | Não promover nem reutilizar. É um lote de auditoria para heads exatos das PRs #459–#461. |
| `ops/branch-hygiene-development-retirement.json` | `9a70a44b9a6597ee819deefd80cc25deba313ba1` | Não promover nem reutilizar. A série registra autorização consumível para a ref exata ligada à PR #479; `approvedRetirement:true` não é autorização genérica. |

## Conclusão e próximo passo

Nenhum dos seis caminhos é um candidato seguro para portabilidade como mudança funcional. Os workflows são controles aplicados a `main`; os três manifests são evidência/autorizações específicas de higiene; e o relatório ARC-13 é histórico.

GIT-003 permanece parcial. O próximo trabalho deve classificar os 83 caminhos com blobs divergentes por família de consumidor, separar diferenças já equivalentes de diferenças comportamentais, e abrir pacotes pequenos apenas quando houver contrato e gate adequados. Não fazer merge de árvore inteira nem tratar os 66 commits exclusivos de `main` como unidades automaticamente integráveis.

**Validação desta captura:** compare de commits e leitura dos seis arquivos em refs exatas; comparação de árvore por blob; leitura do mesmo arquivo de vídeo nas duas refs. Nenhum arquivo de produto foi alterado e nenhum teste foi executado nesta revisão.
