# GIT-003 — Leitura exata de páginas públicas e navegação

**Data:** 2026-12-03  
**Repositório:** `EAKerber/MobiliPresenter2D`  
**Refs examinadas:** `main@7ed8afca55270793ba2e1efc1e29226c86624706`; `development@a7de29a7dad6039e63ab2c3225071a82ec3518d1`.

## Recorte

Foram comparados o fragmento compartilhado do header, os shells de Início, Quem somos e Como funciona, os controladores de menu/tema e o teste semântico de navegação. A comparação usou árvores recursivas completas: 833 caminhos de arquivo em `main`, 1.371 em `development` e 650 caminhos com blob/presença diferente. Esse total atravessa muitas famílias e não é uma proposta de merge integral.

## Resultado do header público

- `architecture/fragments/primary-header.fragment.html` tem blob idêntico nas duas refs: `71da449df977d58241d5cc9c3c1aec162772f789`.
- `app/landing/header-menu.js` também é idêntico: `b56900009aca9cc7212b5f2134a310ff539be86b`.
- `app/core/ui-theme.js` é idêntico: `8c212061cf6c8f46099f23c28cf297cfb48ce50d`.
- Os três shells públicos mantêm o mesmo DOM do header, destinos de navegação, rota ativa e controles. As diferenças observadas no shell se limitam às revisões de cache nos scripts de catálogo, tema e menu; não há delta de runtime do header que justifique port para `main`.
- O teste `tests/ci/public-navigation-semantic-browser.mjs` é maior em `development` (638 linhas, blob `00b185ae7651319b9a0e972c49df04652b1ff112`) do que em `main` (306 linhas, blob `89df67df3b8abcf79d08219fe211328f56d451c4`). O teste de development acrescenta verificações explícitas de modos/labels do tema, foco, troca de logo, links visíveis e alvo de toque mínimo. Isso caracteriza cobertura distinta, não uma correção de runtime pendente.

## Disposição

Não selecionar port de código para o header/menu/tema a partir deste recorte. Manter as páginas de `main` estáveis e preservar as asserções mais amplas já existentes em `development`. Continuar GIT-003 com recortes separados para conteúdo, imagens, CSS e build triggers; cada família precisa de seus próprios consumidores e gates. Nenhum resultado desta leitura autoriza integração de árvore inteira ou publicação em Production.

**Limite:** esta leitura é uma comparação de fonte e de testes atuais. Ela não substitui homologação humana em zoom nem classifica as demais 650 diferenças de árvore.
