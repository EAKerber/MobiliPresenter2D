# GIT-003 — Classificação residual de páginas públicas
Data: 2026-12-03
Escopo: diferenças públicas de conteúdo, imagens, CSS e gatilhos entre Product `main` e `development`.
Pins exatos: `main@7ed8afca55270793ba2e1efc1e29226c86624706`; `development@0debb8e58fff6d8d844e1a4b691562f851e6e274`.
As duas árvores recursivas foram lidas por completo, sem truncamento: 833 blobs em main e 1.372 em development. Este inventário de família não autoriza integrar a árvore inteira.

## Disposição por família

- **Conteúdo compartilhado:** `app/core/ui-copy.js` tem diferenças apenas de CRLF/LF; após normalizar finais de linha, o conteúdo é idêntico. O fragmento `architecture/fragments/primary-header.fragment.html` também só difere no final de linha. Os controles de tema/menu e os shells públicos já foram reconciliados nos recortes anteriores.
- **Imagens:** entre 247 e 249 arquivos gráficos, nenhum ativo de aplicação mudou ou está ausente em um dos lados. Os dois arquivos extras em development são capturas de evidência sob `docs/design-system/review-lab/evidence/`.
- **CSS público:** `app/landing/landing.css` tem uma diferença comportamental em mobile. main define `.environment-track { display:flex; width:max-content; gap:8px; }`; development remove `width:max-content` e registra que isso evita uma faixa de rolagem excedente no WebKit. Não foi encontrada medição visual/runtime no head exato que comprove a correção ou regressão. Manter em development até medir o carrossel em WebKit no preview, incluindo início, fim e distância restante de rolagem.
- **Netlify/build:** o comando e as rotas de produção são iguais. development acrescenta apenas um plugin de Deploy Preview para semear fixture V5 sintética no preview DOM-010. Não há motivo para levar esse plugin a produção.
- **Gates de navegação:** ambos os pins têm o workflow NAV-005 de browser direcionado a PRs com base em `main`. A cópia em development estreita alguns gatilhos de caminhos e deixa de invocar diretamente o teste `viewer-secondary-header-browser-gate.mjs`; development também tem dois workflows especializados que cobrem a navegação pública e o contrato secundário do Viewer. O gate público especializado roda 124 cenários em Chromium e WebKit; o gate do Viewer roda 20 casos. Isso é uma reorganização de cobertura, não ausência comprovada. Preservar a cobertura local existente e manter o mapeamento de gatilhos separado por branch base.
- **Texto dos workflows de Netlify:** a anotação do endpoint público foi atualizada para explicitar o fixture restrito ao preview DOM-010. Nenhuma mudança de rota de produção foi observada.

## Decisão atual

Não há um lote de runtime pronto para portar. O único delta de produto candidato é a regra do carrossel móvel, pendente de readback visual no WebKit. O fixture Netlify é exclusivo de Deploy Preview; conteúdo, header, menu, tema e imagens não justificam cópia de código. GIT-003 permanece parcial, main segue intocada.

## Próxima ação

Medir a rolagem do carrossel no WebKit no Deploy Preview do head atual de development e comparar a borda final com o estado de main. Em paralelo, manter documentado qual workflow executa para PRs com base em development versus main; não consolidar os YAMLs sem comparar os contratos de cobertura por path.
