# MD-006 — Authenticated fixture strategy crosswalk (2026-12-02)

## Scope and exact refs

This document reconciles the v0.9 MD-006 requirement against the Product access tests and the recorded non-production preview path.

- Product `main`: `7ed8afca55270793ba2e1efc1e29226c86624706` (unchanged).
- Product `development` at start: `e03ea4cede0bb8e9b0a55d035c4ca1d262bb5c09`.
- Design System plan: `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`, plan blob `59bb530b14172eb9772b9f89bb62272173f4381c`.

The source files below were fetched directly from Product `development` at the exact start ref. This is a source/strategy reconciliation, not a claim that all of these tests ran on that ref.

## Journey classification

| Journey and risk | Reproducible application test path | What it establishes | Real provider boundary |
|---|---|---|---|
| Admin configuration and bootstrap | `tests/ci/access-surface-boundaries.test.mjs`: “administrative configuration and bootstrap require admin before protected reads” | Injected Identity and storage prove anonymous requests receive 401, Buyer requests receive 403, and protected reads follow authorization. | Does not establish Netlify Identity cookies, hosted Edge/Function composition, or Blob persistence. |
| Role grants and log hygiene | Same file: “grant administration enforces roles before storage and does not log email or bearer tokens” | Synthetic Admin/Staff/Buyer actors and injected storage exercise allowed/denied roles and sensitive-log exclusions. | Provider grant issuance and real user sessions remain hosted-only. |
| Temporary access session | Same file: “temporary-session handlers enforce origin, expiry, logout revocation and internal secret” | Local synthetic session store exercises origin, expiry, revocation, cookie clearing and failure behavior. | Does not validate a deployed session store or provider cookie lifecycle. |
| Private route and public Viewer boundary | Same file: “private route gate distinguishes admin, staff, buyer, temporary session and public Viewer” | Synthetic actors and session fixtures assert denial/allowance by route while keeping public Viewer outside the private boundary. | No privilege broadening or anonymous-boundary change is required to run the suite. |
| Private menu under asynchronous session results | Same file: “private menu renders authoritative roles and ignores stale asynchronous session results” | Fake DOM and deferred promises cover authorized role display and stale-result handling. | Not a real browser login or provider test. |
| One-time invitation token handling | `tests/access-session-browser.cjs` | Local HTTP + Playwright verifies token removal before interaction, no token in rendered text/fields, and same-origin redemption. | Uses a synthetic token; it is not an invitation-provider integration test. |
| Admin publication and Buyer/Viewer readback | Dedicated tests use local in-memory V5/Identity fixtures for repeatable UI/API regression. | Validates the application contract and UI persistence behavior under controlled responses. | A designated non-production Deploy Preview is required for actual Identity/Blob and deployed consumer composition. |

## Sources and execution boundaries

At the exact Product development ref above, the following current source blobs were independently read:

- `tests/ci/access-surface-boundaries.test.mjs`: `d8782ba0c86abca1ec31f0678372a97568796076`.
- `tests/access-session-browser.cjs`: `8a21266c608fa2d632309e645910e47a77c12e08`.
- `.github/workflows/development-access-dto-boundary.yml`: `cff0671b7b50083ecd9be8d24c763dc8ede83d59`.
- `tests/ci/config-target-preflight.cjs`: `4434d10560046bcb8399b140f11bb679ddead686`.

The offline access workflow runs syntax checks, authorization/role-policy contracts, Buyer publication projection, and the synthetic token-free browser test. No credentials or network identity are needed. The Configurator preflight has distinct errors for missing/invalid target, 401/403, route mismatch, HTTP failure, access-confirmation redirect and unverified bootstrap; those are preconditions, not product assertions.

The recorded hosted path initially consisted of PR #634's non-production Deploy Preview only: source head `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`, deploy `6b0cdf6fdb1c1999eb5bd562`. Its evidence remains scoped to that preview and source head.

## Fresh candidate-preview evidence — 2026-12-02

Product PR #798 targets the exact `development` base `30cedd477b4dedbc4a2839c54ca275ccff9367ec`; its candidate head is `1f6633bc2cdecccf65b005ff3417f7103d7a4d7b`. The READY Deploy Preview is `6b103d8faa4969b197f9c7da`. Its public marker was read directly and matches the branch `codex/dom010-development-preview-fixture-20261202`, review 798, site `20c0dc08-2490-4418-8eec-b298c90cfcce`, that exact deploy and source SHA; marker digest is `dfaf1318cd098e4f156ca24f09f6769ec2eacfecd8729c13f7e47a1089d89838`, V5, initial price publication OFF.

On that preview, authenticated Admin loaded the synthetic V5 fixture at version 1/OFF, saved ON and read back version 2; the Viewer rendered “Valor base do módulo — R$ 900,00” for module 01. Admin then saved OFF and read back version 3; after Viewer reload the price label/value were absent. A direct headerless GET to `/api/public-modules` returned `PublicModulePresentation2D 0.1`, seven modules and no `basePriceCents`. Both configuration and public-module handlers select `getDeployStore` outside Production and `getStore` only for Production; the fixture plugin itself seeds only the approved Deploy Preview and refuses an existing record. Production was not written or tested.

This is hosted Identity/Blob and Admin→public Viewer proof for the exact PR candidate based on current `development`, not an integrated `development` ref. It does not cover role grants, temporary-session/logout/expiry, private Buyer journeys, every DOM-010 negative/cache/responsive criterion, a raw hosted 0.2 response body, main, or Production. The final preview state was restored OFF.

## Post-merge exact-tree readback — 2026-12-02

GitHub now reports Product `development` at `fbb5a4b4845dd736feffac26ab3885e1b71bdbfa`, tree `70da12e5fb233a3940e5e2a3e3f13d10fcf5b9dc`. This is exactly the tree deployed by PR #798 candidate source `9cf0f1e35486fd225c3b3f93dcb6a32f66d19ece`, whose Netlify Deploy Preview `6b10415469f04a6e463ce286` is READY.

The final-head preview was exercised with authenticated Admin and public HTTP reads. Admin started at V5 version 1 with price publication OFF, saved ON and read version 2. With ON, a raw request carrying `X-Public-Modules-Version: 0.2` returned `PublicModulePresentation2D 0.2`, seven modules, and `basePriceCents: 90000` for module 01; the headerless control returned `PublicModulePresentation2D 0.1` without `basePriceCents`. After saving OFF, Admin read version 3, the Viewer reload showed no price, and both the 0.2-request and headerless endpoints returned 0.1 without prices. The response included `Cache-Control: no-store, max-age=0`. Unsupported version, unsupported query and POST returned 406, 400 and 405 respectively.

The exact current development Branch Deploy `6b1041eb832c761240ac3774` is a distinct context and store. Its public endpoint returned 503 `public_modules_unavailable` because no publication is seeded there; this is consistent with the fail-closed implementation and the fixture plugin being limited to Deploy Preview. It is not evidence that the exact-tree preview contract failed, and the Branch Deploy was not seeded. `main` and Production were not changed or written.

## Strategy and remaining boundary

1. Keep domain, role, denial, redirect, token-handling and navigation regression tests offline with synthetic Identity/session/Blob fixtures. Keep anonymous 401/403 and same-origin behavior explicit.
2. Reserve real-provider checks for an authorized non-production Deploy Preview with an exact PR/source/deploy marker, synthetic data and a dedicated test account. Read back the state after each allowed write and restore safe defaults.
3. Never put credentials in CI, use Production as a test fixture, seed production data, or relax product authorization to make a test pass.
4. Treat auth/bootstrap failures as precondition failures and product assertions separately. Do not interpret a local fixture pass as hosted proof.
5. The PR #798 candidate tree is now integrated into development. Its hosted writes and responses remain evidence from the exact Deploy Preview context; the separate development Branch Deploy is unseeded and returns the documented fail-closed 503. PR #634 remains historical exact-preview evidence and is not relabeled as current.

## MD-006 disposition

- **Reconciled:** journey classes, local-vs-hosted boundary, denied/allowed path coverage, and the non-production safety constraints are mapped.
- **Partial:** PR #798 is integrated into development, and its same-tree Deploy Preview supplies hosted Admin/Identity/Blob, public Viewer ON/OFF, raw 0.2, headerless 0.1, cache and rejection evidence. Remaining protected consumers and journeys still require reconciliation.
- **Not claimed:** complete TST-002 assertion inventory, all protected hosted journeys, Production behavior, or publication approval.

MD-006 stays **partial** until the remaining protected journeys are reconciled against their actual consumers. The same-tree PR #798 change is integrated in development; hosted writes remain limited to its Deploy Preview. No application permissions or runtime behavior are changed by this strategy record.
## Commercial boundary clarification

The referenced commercial review (conversation 6b2691bb-c208-83b5-9224-749db044c4cf) reports four local tests against sources pinned at Product main b372dedf538ee98c6370e5ca945134fdcd17d61e. Its isolated adapter demonstrates campaign-specific prices, effective dates and immutable issued contracts. It does not establish a published production V5 fixture or seller-to-negotiation authorization.

For v0.9, retain the existing Buyer projection and authorization contracts. The Buyer endpoint regression now injects synthetic internal cost and margin fields into an administrative object and checks that they do not cross the DTO boundary. This does not prove seller isolation or implement campaign pricing. Commercial campaign schema and seller-specific authorization remain separate backlog work, pending authorized fixtures and the actual commercial boundary. No isolated adapter is promoted by this clarification.


## Scoped reuse of PR #1383 evidence

The hosted proof belongs to source 22664a214b70e3792016137572eb52e2f1f1f517 and deploy 6b3034300f75ef4d1da4a3d6. Compared directly with development 43bc61a0f1ba861e466a0e6b12ac88705cf1f650, the configuration, Buyer and public-module handlers, Identity policy, HTTP helpers, V5 validation/save/projection and data sources are byte-identical. The changed server files are the grant handler and Gmail adapter. Admin, Viewer and Configurator UI changed, and the build now copies the scene signature asset. The historical proof remains applicable to the unchanged server contracts only. It does not prove the current UI or current grant/email provider behavior.

The existing grant lifecycle regression now checks rollback ownership and unconfirmed rollback without sending an invitation. It uses synthetic dependencies and passed locally. Real email delivery and current hosted UI remain separate validation boundaries.


## Hosted V5 readback — PR #1658

The exact preview source 3124b61176691de4370117704a160496cf024da1 deployed as 6b359fc5b14bb76c3fe003b0 on the Product site. The deploy marker confirmed the isolated store, V5 schema, initial price publication OFF and fixture digest dfaf1318cd098e4f156ca24f09f6769ec2eacfecd8729c13f7e47a1089d89838. The source differs from development bd2f0b586263ca7962d1188f0b703bbcf51ba44e only in the preview target and its test.

In the authenticated Admin, V5 loaded at version 1. Publishing ON reported a successful readback at version 2; the public Viewer displayed the module 01 base price and the Configurator loaded the published configuration. Publishing OFF reported a successful readback at version 3. After reloading, Admin showed OFF and the Viewer no longer displayed a base price. The synthetic deploy store was restored to the safe state.

This is an agent-observed hosted UI and persistence check for that deploy, not a human visual approval. It does not establish invitation email delivery, role delegation, private Buyer access, raw HTTP negative cases, main integration or production publication. No production data was written.


The immutable deploy URL for 6b359fc5b14bb76c3fe003b0 was also checked after restoring OFF. Anonymous public GETs with and without version 0.2 returned the unpriced 0.1 DTO and no-store. Unsupported version, query and POST returned 406, 400 and 405. Anonymous administrative and Buyer GETs returned 401; the Buyer query returned 400. The moving PR alias no longer served the marker after the temporary fixture was retired, so these checks used the deploy-specific hostname. No authenticated email or production writes were performed.

## Strategy disposition at development ad6109fd

MD-006 defines the safe, reproducible execution strategy. Its procedure requires an authorized hosted environment for tests that need one, permitted and denied flows, and explicit documentation of tests blocked by missing authorization. It does not require sending a real invitation email to complete the strategy.

| Journey | Execution path and evidence | Limit |
|---|---|---|
| Admin and Configurator with real Identity | PR #1658, source `3124b61176691de4370117704a160496cf024da1`, deploy `6b359fc5b14bb76c3fe003b0`, verified authenticated V5 save/readback and Configurator loading. The user confirmed Admin and Configurator access in the isolated #1685 preview, source `ed48d3b1327e387cf6139d1bac042ca01eebe2ea`, deploy `6b36bd1efd9c43e9e0201acd`. | #1685 was closed without merging. Confirmation covers access to those pages. The #1658 write and restoration evidence applies to that deploy only. The preview and production are separate contexts. |
| Anonymous and unauthorized access | #1658 recorded anonymous Admin and Buyer 401 responses. `node --test tests/ci/access-surface-boundaries.test.mjs` covers denied roles, redirects and origin checks. | The local tests inject Identity and storage; hosted denial evidence belongs to the recorded deploy. |
| Temporary grant, session and private Buyer | `node --test tests/access-postgres-lifecycle.test.mjs` in the existing `access-postgres-lifecycle` job runs the handlers with a disposable loopback PostgreSQL database and restricted runtime role. [Run 53018781446](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/53018781446) passed 1/1 with zero skips on merge `385d5f4899eecceefd9490795033185d5172ebb8`. The relevant source and workflow remain unchanged at `ad6109fd`. It covers issuance, single-use concurrent redemption, cookie, session status, Buyer projection, private gate, logout and revocation. | Identity, mail, Blob and Edge transport are substituted in this test. The job requires its disposable `M2D_TEST_POSTGRES_URL`; without it the test skips. Do not use the shared hosted grant database for a fixture. |
| Real invitation delivery and delegated hosted session | The product sends mail through Gmail and persists grants and sessions in PostgreSQL. A hosted test requires an authorized test recipient, isolated access storage and explicit authorization to send. | No such delivery or hosted delegated session was verified. Keep these provider checks blocked until those prerequisites are authorized. No email, production data or permissions are changed by this strategy. |

The existing Deploy Preview fixture is guarded by site, PR, branch, deploy and source and writes only to its synthetic deploy store. Its closed PR aliases are not a standing test environment. For a future authorized hosted run, use the same guarded mechanism, verify the exact marker before any write and restore the synthetic state. Local contract tests remain the default for domain and navigation checks. This disposition completes the strategy scope while preserving the unverified provider cases and the separate TST-002 inventory.
