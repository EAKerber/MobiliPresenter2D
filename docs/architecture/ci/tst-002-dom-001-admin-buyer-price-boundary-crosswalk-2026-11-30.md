# TST-002 / DOM-001 — Admin price state and Buyer projection boundary

**Captured:** 2026-11-30T00:37:20Z  
**Product refs:** main `19f6e2f6a257767af4833988950d3b04b8542f6a`; development `5c7581986c90824290d1a4b85a23a5f8fc130156`  
**Development tree:** `9f52a2c06d18f20c50ef933924a44469dd52e6a2`  
**Design System main:** `9613116b85c6db560659bc3c396c3e6c0ac7a76c`  
**Product refs:** 5 before creating this documentation branch; #634 is the only open PR.  
**Scope:** Source crosswalk for typed pricing across Admin authoring, public Viewer publication, and the private Buyer projection. These are separate authorization and transport boundaries.

## Exact development source pins

| File | Blob |
|---|---|
| `app/admin/admin.js` | `daf18af367d98bd435a9d882d848311cf2866efb` |
| `tests/admin-v5-save-browser.cjs` | `3bf48092b6691edd8c0bc3cf3570a27b1b5d80e8` |
| `app/core/v5-normal-save.js` | `e9da3059ec2bbb566a0ac4c087553d383451e2e7` |
| `app/tools/test-v5-normal-save.js` | `1e0377916e9d38b441c609bd3a55e28beb824bbe` |
| `tests/viewer-price-v5-save.test.cjs` | `e9ad71cbdd0a4b26e2ee099adf516fc297b509f4` |
| `tests/viewer-base-price-publication.test.cjs` | `72359965aeeed41e263328b359645982ccfcae86` |
| `app/core/public-module-projection.js` | `fff325e9699f806f0e4d599b05374aa7c3d2c43f` |
| `app/core/published-buyer-projection.js` | `079f0d9f575243364fb0369022d000c452a3e6ba` |
| `tests/buyer-v5-browser.cjs` | `19b54c29f6a39bc673930fa9154d58ee913ab63e` |
| `netlify/functions/buyer-configuration.mjs` | `aaace7bc2187aca4b1c484962f239ae00b20de80` |
| `tests/buyer-configuration-endpoint.test.mjs` | `f61eb8d670f76b65f44967781dbde5f26e50efc2` |
| `app/core/pricing-contract.js` | `d16e7954e80216c4448ddc82410012d8aa889b8b` |
| `.github/workflows/admin-hierarchy-browser.yml` | `1e580d88c70d3423731a8eac4684b79603a1f166` |
| `.github/workflows/viewer-base-price-contract-gate.yml` | `150ab1df45360af81ef05b6418422290d2d1692a` |
| `.github/workflows/buyer-configuration-boundary.yml` | `ed4917c6054c97ac705899f4ef5b503b698d73e7` |
| `.github/workflows/development-viewer-price-gate.yml` | `83425307d97dc8a5dffc76caade44cc7adc26c71` |
| `.github/workflows/flow-layout-browser.yml` | `b3e9bff718d1e376a412987f38526fbd52fa1398` |

## What each boundary establishes

- **Admin authoring and UI readback:** the Viewer price switch is disabled only for non-V5 sources, defaults off when the V5 permission is absent, and changes a draft without saving. The Admin browser test saves and reloads a typed `frontFinishAdjustment` amount. It does not save/reload an `itemBase` amount or persist the switch in the same browser scenario.
- **Public Viewer permission and projection:** `viewerPricePublication.enabled` is the explicit public-Viewer permission. The V5 save unit test covers valid ON/OFF persistence/readback against a stub store. The projection test covers the narrow public DTO, valid/invalid price entries, and revocation when switched off. These do not prove real Netlify Blob behavior.
- **Private Buyer projection:** `published-buyer-projection.js` builds a distinct `BuyerConfiguratorPayload 1.0` with typed `pricingRules`. The Buyer endpoint enforces the separate grant/session boundary before returning that projection. The Buyer browser script manually constructs an in-memory V5 record with an `itemBase` amount, calls the real Buyer projection, intercepts `/api/buyer-configuration` to return that fixture, and asserts the rendered amount. This exercises the Buyer page and renderer but bypasses the grant-protected endpoint; it does not consume the record produced by the Admin save/readback browser scenario.
- **Do not conflate the permissions:** the public Viewer flag controls only the public Viewer DTO. Buyer access is controlled by its temporary-session/grant boundary. Current Buyer projection accepts V5 pricing independently of `viewerPricePublication`; the public-Viewer OFF state is not the Buyer access rule.

## Overlap and remaining seam

The Viewer save and projection tests intentionally overlap on the public ON/OFF permission, while covering different seams (persistence/CAS versus DTO projection). The Buyer endpoint test covers authorization and DTO allowlisting; the Buyer browser test covers a rendered consumer; the Admin browser test covers visible editing and one typed-price save/readback. Do not count those repeated subclaims as separate end-to-end proof.

The specific unproven seam is whether one exact V5 record containing an Admin-authored `itemBase` amount, after the Admin save/readback boundary, is the same record consumed and rendered by the authorized Buyer path. The current Admin browser fixture persists a different pricing role; the Buyer browser fixture injects its own hand-authored V5 record. Identity/Blob-backed Buyer end-to-end behavior remains unknown. This is a bounded candidate for future integration coverage, not evidence that the Buyer should follow the public Viewer flag.

## Workflow reachability and execution limits

- `admin-hierarchy-browser.yml` lists `tests/admin-v5-save-browser.cjs` in its PR path filter and invokes it directly. Its push trigger is limited to `main`; the PR trigger has no explicit target-branch filter.
- `viewer-base-price-contract-gate.yml` targets PRs and pushes to `main` and `development`, plus manual dispatch. It runs the Viewer price unit tests and their contract scripts.
- `buyer-configuration-boundary.yml` targets PRs and pushes to `main` and `development`; it runs the Buyer endpoint authorization test, but its current command list does not invoke `tests/buyer-v5-browser.cjs`.
- `development-viewer-price-gate.yml` targets PRs/pushes to `development` and directly checks the Viewer wire contract. It does not establish the Admin-save-to-Buyer-render path.
- `flow-layout-browser.yml` lists and invokes `tests/buyer-v5-browser.cjs` on pull requests with matching paths, pushes to `main`, and manual dispatch. The default CI path uses a validated local V5 loopback fixture; dispatch can supply an optional deployed URL. The test still intercepts the Buyer API route, so it does not exercise the grant-protected function or hosted Identity/Blob.

The test caller is therefore resolved, but no exact successful run for it at the captured development SHA was reviewed. Required-check policy remains unknown. No local tests were run.

## Disposition

- Preserve the Viewer public-price flag and the Buyer grant boundary as separate contracts.
- TST-002 and DOM-001 remain partial; exact persisted Admin-to-Buyer record continuity is not proven.
- Keep local fixture evidence distinct from hosted Identity/Blob behavior.


## Atualização após a PR #661 — prova local do registro Admin → Buyer

**Captura:** 2026-11-30T01:32:46Z. **PR:** #661, base `development@5e7b1cabd367743a93cdbd958e0d2894584ec721`; head de código testado `c0e507088eba3070c8bc5caf92b672b09e440514`.

- `Admin hierarchy browser`, run #46335043758: sucesso no head exato; inclui o teste de save/readback Admin.
- `Flow layout browser`, run #46335043756: todos os passos passaram. O log confirma `M2D_ADMIN_V5_BUYER_FIXTURE_READY`, `M2D_BUYER_ADMIN_V5_FIXTURE_SOURCE PASS` e `M2D_BUYER_V5_PRICE_CONSUMER PASS`. Artefato #15339298811, SHA-256 `b11ec68851f8aee7799d35793624141eb4c9fe16ff5a1f9ef4458101176069fd`.
- `Development test impact plan`, run #46335043695: sucesso.

O Admin salvou `itemBase[module-01] = 123456` centavos, confirmou a releitura no V5 e exportou uma fixture temporária. O teste Buyer carregou esse mesmo registro, aplicou a projeção real e renderizou `1.234,56`. A resposta do endpoint foi interceptada no teste; a suite separada continua responsável pela autorização e limites do endpoint.

**Disposição:** a lacuna sintética local Admin→Buyer foi coberta. DOM-001 e TST-002 permanecem parciais até fechar os demais contratos e evidências. A prova não cobre Identity, sessão/grant real, Netlify Blob, publicação hospedada ou aceitação do Viewer. O workflow Buyer já era alcançável por PR; a PR adiciona a execução sequencial do Admin e a passagem da fixture no mesmo job.

## Releitura do consumidor TST-002 e repetição de CI (30/11)

**Refs comparados:** Product `development@5806b0b95f2cc732214594a79ecf69455216a0b2` e o head exato integrado da PR #661 `49d3adf63819832f7118c8bd17aa71af90ab9625`. Os quatro arquivos abaixo têm blobs idênticos nos dois refs, então o fluxo continua presente no estado atual:

| Arquivo | Blob atual e no head #661 | Papel |
|---|---|---|
| `.github/workflows/admin-hierarchy-browser.yml` | `1e580d88c70d3423731a8eac4684b79603a1f166` | Invoca `tests/admin-v5-save-browser.cjs` como verificação ampla do Admin |
| `.github/workflows/flow-layout-browser.yml` | `3e0167343fe718e9f0b676641da2f980df273571` | Invoca o mesmo script para salvar/reler a fixture que o teste Buyer consome no mesmo job |
| `tests/admin-v5-save-browser.cjs` | `fa1209673ddcd4817f3d6b426054d5fe039a0573` | Cenários amplos de edição, validação e readback; exporta fixture quando `ADMIN_V5_FIXTURE_OUTPUT` é definido |
| `tests/buyer-v5-browser.cjs` | `658484289d5c7f5cdfd747d871898e38a86d5443` | Carrega a fixture, valida o registro, aplica a projeção Buyer e verifica o preço renderizado |

**Evidência no head exato da PR #661:**

- [Admin hierarchy browser #46335973409](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46335973409), head `49d3adf`: sucesso; o log registra `admin native v5 browser save: PASS`.
- [Flow layout browser #46335973443](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46335973443), mesmo head: sucesso; o log registra `M2D_ADMIN_V5_BUYER_FIXTURE_READY`, depois `M2D_BUYER_ADMIN_V5_FIXTURE_SOURCE PASS` e `M2D_BUYER_V5_PRICE_CONSUMER PASS`.
- [Plano + inventário #46335973381](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46335973381): ambos os jobs passaram. A checagem de preview Supabase foi `skipped`; ela não é prova do comportamento do produto.
- Nos logs, a etapa Admin ampla durou cerca de 12,3 s no workflow Admin e 13,5 s no Flow. Esse é tempo de runner para a mesma etapa, não esforço humano. Parte do trabalho no Flow é necessária para criar e passar o registro ao Buyer; o tempo removível ainda não foi medido.

**Oportunidade de eficiência, sem reduzir garantia:** manter o teste Admin amplo no workflow Admin; considerar separar um cenário estreito de save + readback de `itemBase[module-01]` que gere a fixture do Buyer. O Flow executaria só esse cenário preparatório, seguido pelo teste Buyer já existente. Preservar a asserção de que o Buyer consome o mesmo registro exportado, todos os gates Admin/Buyer e a fronteira de autorização separada. Antes de adotar, verificar novamente os filtros PR/push/manual dos dois workflows e executar todos os gates aplicáveis no head exato. Esta é uma proposta para uma PR futura, não uma mudança aplicada.

**Limite da amostra:** o endpoint Buyer é interceptado no teste e o store é em memória; a cadeia prova continuidade local do registro, não Identity/Blob hospedado. Minutos humanos ativos, espera e retrabalho continuam não medidos.

## Atualização de evidência — PR #828 e ciclo de preço da prévia #634 (2026-12-02)

### Falha fail-closed de Identity — evidência local sintética

- PR #828, head exato `a69c2056061146560c6816b0bbc859dc6dacac2e`, foi integrada por squash em `development` no commit `1f765e4484c27c8fb389d7e7224f04c910486f7d`.
- Run #46976939664, **Configuration endpoint authorization boundaries**, passou no head exato; run #46976939650, **Development test impact plan**, também passou. Após a integração, o gate de autorização passou novamente no run #46978048142.
- A nova asserção injeta indisponibilidade sintética do Identity e verifica 503 antes de consultar sessão, abrir o armazenamento de preview ou ler a configuração publicada.
- Isso amplia a prova fail-closed offline. Não prova a jornada positiva hospedada com Identity, sessão/grant e Blob reais.

### Persistência do toggle público — Admin autenticado no Deploy Preview #634

- URL observada: `https://deploy-preview-634--mobilipresenter2d.netlify.app/admin`; o painel foi mostrado autenticado. O controle **Mostrar preços base no Viewer** começou OFF na versão 21.
- Ciclo observado: ON → Publicar configuração → recarregar → ON confirmado na versão 22; depois OFF → Publicar configuração → recarregar → OFF confirmado na versão 23.
- A PR #634 está no head `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`; `netlify/functions/configuration.mjs` nesse head tem blob `2bd8ec2fe0adb6b861b819d40f5b4285450f1051`. O roteamento escolhe `getDeployStore` para contextos não-`production` e `getStore` somente para `production`. A documentação oficial de Netlify Blobs especifica que `getDeployStore` é escopado a um deploy. Assim, o ciclo gravou no armazenamento do deploy-preview #634 e não no store site-wide de Production.
- O estado final relido na prévia está OFF. Não foi feita leitura do endpoint público nem inspeção do Viewer; o ciclo prova apenas persistência/releitura do controle no Admin da prévia. Ele não prova publicação pública consumida, projeção Buyer, nem comportamento em main/Production.

### Disposição

Manter MD-002, DOM-001 e TST-002 parciais. O ciclo da prévia é prova de persistência do toggle público, separada da fronteira Buyer. TST-011 também permanece parcial até validar API/DTO/normalização/renderização e negativos nos refs exatos.


## Atualização de cobertura do resgate — PR #830 (2026-12-02)

A PR #830 fecha uma lacuna de entrada do handler de resgate, distinta das falhas de Identity/sessão:

- JSON inválido retorna 400 `invalid_json`.
- Token ausente ou de tipo não textual retorna 400 `invalid_or_expired_link`.
- Nos três casos, `redeemGrant` não é chamado e nenhum cookie de sessão é emitido.
- Gate offline de fronteiras de acesso no head exato `d8e308103462658e78f1f568c32cb10785fd6753`: run #46979592892 passou nos jobs `authorization-contract` e `access-session-browser`; plano de impacto #46979592819 passou.
- Integração por squash em development: `cdbc52ca7b35f2c57e563db43a6d41eeb867d8cb`.

**Limite:** fixture local sintética; não prova uma concessão real, nem comportamento positivo hospedado de Identity, sessão/grant ou Blob. TST-002 permanece parcial.


## Expired grant response guard — PR #832 (2026-12-02)

The handler can receive a successful grant lookup whose `expiresAt` is already in the past, for example when a grant expires between redemption and cookie issuance. PR #832 covers that branch:

- The exact PR head `e8b5b7e375c18665cbfead719422aba8f327ce96` returned 400 `invalid_or_expired_link` and emitted no `Set-Cookie` when the fixture supplied a past expiration.
- Access and temporary-session boundary workflow run #46981567316 passed the `authorization-contract` and `access-session-browser` jobs on the PR head. Advisory impact plan #46981567277 passed; the Deploy Preview was READY.
- PR #832 was squash-integrated into development at `76383bcd7d6a8f4ce099ce1b13541e07b7bd6811`. Post-merge run #46981781074 first exposed an unrelated, existing intermittent private-menu browser assertion on `/admin.html`; rerunning that job passed, and the workflow completed successfully.

**Limit:** this is an offline synthetic handler fixture. It does not establish a real hosted grant/session, Identity, or Blob positive path, and it changes no runtime code.
