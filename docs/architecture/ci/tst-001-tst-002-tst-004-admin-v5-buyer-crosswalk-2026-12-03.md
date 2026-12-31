# TST-001 / TST-002 / TST-004 — matriz viva Admin, V5 e Buyer

Data da leitura: 2026-12-03. Esta matriz separa filtro de evento, comando executado, assertions existentes e resultado observado. Ela não presume que um workflow presente foi disparado nem que uma chamada compartilhada substitui as assertions dos demais workflows.

## Pins e evidência

- Produto `main`: `03245cd333ec74a261bdc234dc3af2113514a559`, árvore `205aa24569bb064eed8ef38d0fbe85ac350bc058`.
- Produto `development`: `e35e0520464640b91194e102b5f023e468992986`, árvore lida pelo pin remoto corrente.
- `buyer-configuration-boundary.yml`: main blob `c209320c7c686f75d86f8dba5de4b6300fd3ffdb`; development blob `861b7b106450f25d0df49e92ae2ab93711d86a71`.
- `development-access-dto-boundary.yml`: main blob `ef1d190d59fee3ba9aebbeb7678ae9f7ea8d12e1`; development blob `cff0671b7b50083ecd9be8d24c763dc8ede83d59`.
- `viewer-base-price-contract-gate.yml`: main blob `8d24d325900ce8bd3c0677c9909d5e9762821bda`; development blob `ff6c34bea5777f4f2946da287d3380ef9f591124`.
- `flow-layout-browser.yml`: main blob `5bb0493e0e87c79b39c6ee2c8c755a401901f7af`; development blob `a8920a6666b6b590f4aa1059080cf2b57589f303`.
- Shared source at development: `test-v5-normal-save.js` blob `1e0377916e9d38b441c609bd3a55e28beb824bbe`; `test-v5-endpoint-safety.js` blob `41200f67b2eac1df2b63e8ccbce9cf658e7917f1`; `test-administration-v5.js` blob `698815231d22876129805ae2a2829503c07aeb8c`.
- Buyer/access test sources at development: `access-buyer-grant-lifecycle.test.mjs` `1e009e2ff20ff0cd31c3b118b0e67f8deba5a5f2`; `buyer-configuration-endpoint.test.mjs` `f61eb8d670f76b65f44967781dbde5f26e50efc2`; browser checks `access-session-browser.cjs` `8a21266c608fa2d632309e645910e47a77c12e08`, `private-menu-logout-browser.cjs` `adc7f8d1ad40e9b28719aa5171f18d84e4044f15`, `admin-v5-save-browser.cjs` `9151e50922e5d06b8ff2a79ea69477cc1b3f2192`, and `buyer-v5-browser.cjs` `215e31b5b98cae728daab2390e175cae43bf55f8`.

## Trigger and assertion ownership

| Workflow | Trigger and relevant commands | Contract assertions and limits |
|---|---|---|
| `buyer-configuration-boundary` | PR/push to main and development when its path allowlist matches. Development has eight commands: published V3/V5 read; normal-save CAS/readback; endpoint safety; Buyer projection; Buyer endpoint; composed grant lifecycle; local fixture readiness; config-target preflight. Main currently has only endpoint safety, projection, and Buyer endpoint commands, with a narrower filter. | Buyer DTO allowlist and protected-read authorization are specific. The composed fixture follows synthetic grant redemption → temporary session → protected Buyer read, plus replay/expiry/revocation denial before storage. The fixture uses in-memory Identity/Blob adapters; it is not hosted positive Identity/Blob proof. |
| `development-access-dto-boundary` | PR/push to main and development and manual dispatch. Access-policy, endpoint-safety, DTO, access-surface, and first-login recovery checks run offline; separate browser job covers invitation/redeem and logout/retry flows. | Role policy, no-credential boundaries, session lifecycle and browser navigation are distinct from Buyer DTO projection. Development's path list additionally watches Admin bootstrap, private navigation, Admin/config/theme documents and identity policy. Repeating endpoint-safety here does not replace these other assertions. |
| `viewer-base-price-contract-gate` | PR to main on main, or to main/development on development. Main push is main-only; development push includes main and development. Both path lists include Admin/V5, publication, Viewer and shared V5 helper paths. | Publication state, DTO/wire allowlists, save/readback, Viewer visibility, responsive layout and cross-engine browser checks. Its browser suite is broader than the shared normal-save/endpoint-safety commands. |
| `flow-layout-browser` | PR path-filtered, push main-only in the main definition and includes main/development in the development definition; also manual dispatch. | Both definitions save/read back Admin-authored V5 and pass the base price, commercial defaults, rules and hierarchy fixtures to the Buyer parity check. Development adds literal summary-copy and event-control assertions in the browser sources. The main run below proves its own local V5 flow; it does not prove these additional assertions or hosted behavior. |

## Overlap and disposition

- The same complete `test-v5-endpoint-safety.js` command is invoked by Buyer, Access and Viewer workflows on development. `test-v5-normal-save.js` is invoked by Buyer and Viewer on development. This is measured repeated execution.
- Each workflow also runs neighboring assertions that belong to its own boundary. Current evidence does not show that any whole workflow is redundant, and does not identify a safe split that would preserve all assertions. No invocation, trigger, or gate was removed or skipped.
- Main and development definitions have materially different triggers and command inventories. Treat each branch version independently; do not infer development runtime behavior from main or vice versa.
- The existing synthetic grant lifecycle covers local handler wiring and denial-before-read. Hosted positive Buyer grant/session/Identity/Blob behavior remains a separate open criterion.

## Exact run readback

- Development push at `e35e0520464640b91194e102b5f023e468992986` ran advisory plan #952 (`47041563955`) and live snapshot #175 (`47041564054`), both success. This documentation-only push did not trigger the application-specific Buyer, Access or Flow commands; it is not a pass for them.
- Main push at `03245cd333ec74a261bdc234dc3af2113514a559` ran Viewer price-contract #297 (`47031112035`) and branch-hygiene #388 (`47031112059`), both success.
- The exact PR #845 head `680626216e9cd20bd57095c007959960a7187f45` ran Viewer price-contract #296 (`47005203074`), success. This run is specific to that test-only PR and does not cover Buyer grant/Identity/Blob.
- No local or new project tests were executed for this crosswalk.

- Main push `43473f76494d10b9f27dc2189858aaf9cedd6229`: [flow run 52862599252](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/52862599252) succeeded. Job 163647652620 executed Admin Save/readback, hierarchy layout, V3/V5 parity and invalid-V5 failure, dynamic navigation and local painted contrast. Main workflow blob `3b562277433ff953683540442ea0d764450e49a1`; development workflow blob `f502e6e40331cbf0b192c55f5c27d83b0c508ce7`. Both use Admin test blob `73cdd6897e3ee978c8a793634edc744e3e4a4d93` and fixture blob `fa1012f7d721c8a643a099b2fb4d2bd7525e170e`. Browser layout blobs differ (`d1bcf166` main, `2964460a` development), as do Buyer browser blobs (`1fbbf9b4` main, `6c4d0a37` development). The `913b1d9` push did not select the flow workflow. Its success cannot be inferred from the other jobs.

## Remaining work

TST-001, TST-002 and TST-004 remain partial. This slice closes only the current Admin/V5/Buyer workflow-definition and shared-command ownership row. Continue with theme/asset consumers and the remaining critical contracts, preserving the unresolved #806/#807 check-publication cause as UNKNOWN. Any gate consolidation requires a separate assertion-level ownership proof and exact runs for the affected source paths.
