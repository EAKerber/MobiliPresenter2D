# CMP-018 — Ciclo de vida dos controladores prioritários

A classificação segue L1–L5 do Plano Diretor v0.9. Os testes citados cobrem os recortes indicados. A revisão assistiva real permanece em TST-021.

| Controlador | Classe | Inicialização e responsabilidade | Verificação existente |
|---|---|---|---|
| `app/landing/header-menu.js` | L1 | Uma execução por cabeçalho; mantém foco e posição do contato na mudança de largura. Sem matchMedia, o menu continua operante. | `tests/ui-theme-contract.cjs`, `tests/ci/public-navigation-semantic-browser.mjs` |
| `app/about/about.js` | L1 | Uma ligação ao atalho de conteúdo, com foco após o clique. | `tests/ci/public-navigation-semantic-browser.mjs`; foco visual sujeito à revisão contextual. |
| `app/core/ui-theme.js` | L2 | Aplicação no início do documento, controle único e sincronização de preferência e armazenamento. | `tests/ui-theme-contract.cjs` |
| `app/landing/landing.js` | L3 | Carrossel, orientação e vídeo; encerra timers de orientação e rolagem ao sair, invalida callbacks antigos do player. | `tests/home-hero-phone-geometry-browser.cjs`, gates de navegador da Home |
| `app/how-it-works/how-it-works.js` | L3 | Painel editorial por clique, reposicionamento por frame no resize, cancelamento ao sair, retomada do cache e remoção de listeners ao descartar. | `tests/home-hero-phone-geometry-browser.cjs` para tela cheia compartilhada e painel editorial nas larguras móvel e desktop. |
| `app/core/public-video-fullscreen.js` | L3 | Reutiliza a ligação por botão, remove listeners no descarte e preserva a página em cache. | `tests/home-hero-phone-geometry-browser.cjs` |
| `app/viewer/scene-adapters.js` | L4 | Montagem e descarte da cena com uma ligação de teclado por montagem. | `tests/viewer-secondary-header-browser-gate.mjs` |
| `app/app.js` | L4/L5 | Revalida a publicação antes de revelar a interface no retorno pelo histórico. Reconstrói controles do Configurador conforme o fluxo e o estado. | `tests/buyer-v5-browser.cjs`, `tests/flow-layout-browser.cjs` |
| `app/core/private-navigation.js` | L5 | Reconcilia sessão ao abrir; revisões impedem respostas antigas de substituir a sessão atual. | `tests/private-menu-logout-browser.cjs` |
| `app/admin/admin.js` | L5 | Inicialização autenticada, recuperação e descarte de respostas de sessões anteriores. | `tests/admin-v5-save-browser.cjs` |
| `app/access/access.js` | L5 | Convite descarta o token ao sair e ignora respostas antigas após retorno. | `tests/ci/access-confirmation-copy.test.mjs` e `tests/ci/access-surface-boundaries.test.mjs`. |
| `app/access/manage.js` | L5 | Gestão de acesso vinculada à sessão e às permissões atuais. | `tests/ci/access-manager-session.test.mjs` |

O mapa registra a responsabilidade observada e os testes disponíveis. A confirmação de uma classe não equivale à homologação integral de todos os estados do controlador.
