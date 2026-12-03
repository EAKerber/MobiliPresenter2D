# TST-001 / TST-004 / TST-005 — VIS-002C semantic contrast reachability

Captured 2026-12-03 from Product main@03245cd333ec74a261bdc234dc3af2113514a559 and development@9a130f6b5c2c2ca7abd97dd93f9b3eb19f38bebc. This slice follows the rendered public contrast audit's actual browser inputs and keeps run evidence separate from trigger definitions.

## Current evidence

- The development-only workflow `.github/workflows/development-public-contrast-semantic.yml` at blob `db080d638a8581b9caa930206f23b5d58b2f14fe` ran on `push: development` and `workflow_dispatch`, but had no `pull_request` event.
- The browser audit `tests/ci/public-text-contrast-semantic.mjs` at blob `ea28ac273daad300cc6d422393a84ec8581eeae9` observes the home, About and How-it-works routes at 390/768/1366 px, light/dark themes, Chromium/WebKit: 36 route×viewport×theme×engine scenarios. It loads the exact context mapping and measures foreground/background/token state for 19 selector families; this is a scoped read-only semantic/computed-style audit, not complete WCAG proof or human visual approval.
- The direct runtime inputs include three generated public pages, their three authoring pages, `public-theme.css`, `ui-theme.css`, the routed page styles, the pinned v0.3 token stylesheet and mapping, theme/copy/page scripts, page compiler and `pages:check` package script.
- The old path filter watched `app/styles.css` (not linked by these three public routes) while missing multiple linked stylesheet, page-source and generated-page inputs. Consequently its push/dispatch availability was insufficient for exact pre-merge reachability and path closure.
- Recent exact refs have no theme/asset audit result: documentation-only PR/pushes did not select this workflow. The current absence is recorded as `UNKNOWN`, not as a pass or failure. Candidate-assets and variant-fidelity overlap in rendered variant work, but each has other separate assertions; no workflow is removed.

## Corrective slice

This PR adds a pull-request event scoped to `development`, closes the file-input allowlist over the actual public page, CSS, theme, context-pin and test inputs, and removes the unrelated `app/styles.css` trigger. It also makes the generated report identify the exact candidate commit plus Git blob SHAs for the running audit script and context mapping instead of carrying historical hard-coded source SHAs. No contrast threshold, approved token, assertion, runtime stylesheet or Production behavior changes.

The new PR-head run is the first available exact pre-merge observation for this workflow; do not claim a result until the exact SHA's run and artifact are read back. Keep TST-001/TST-004/TST-005 partial and preserve UNKNOWN for the historical #806/#807 check-publication discrepancy. No local tests were run for this change.
