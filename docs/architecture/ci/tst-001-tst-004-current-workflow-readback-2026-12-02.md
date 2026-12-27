# Current workflow readback — 2026-12-02

## Exact snapshot

- Repository: EAKerber/MobiliPresenter2D.
- Successful Development test impact plan (advisory) push run #829, Actions run 46933777840.
- Source pins: main@7ed8afca55270793ba2e1efc1c29226c86624706, tree 7049a004ec119c089741e5aae05685009ff49738; development@64df67df163eaba02b3d1c4d2ffcc0fd69aad618, tree a60d76e58315372751f1f7d239115c614a286edf.
- Inventory job 143649664861 succeeded. Plan job 143649666272 was skipped on push by design.
- Artifact tst-001-workflow-inventory-push-46933777840-64df67df163eaba02b3d1c4d2ffcc0fd69aad618, ID 15636075977, size 57.5 KB, ZIP digest sha256:464a73a801632332999524d87903fd8d15b650baa99d5ab0d972060d3bbabbc5.

## Inventory

The generated inventory found 29 workflow paths on main, 67 on development, 27 shared, two main-only and 40 development-only. It parsed 69 paths and 89 distinct branch-version definitions with zero parser warnings. Development event declarations: 34 pull_request, 60 push, 53 workflow_dispatch, one pull_request_target and one schedule; three workflows are dispatch-only. Five definitions were flagged for write-signal review; this is a review flag, not a security finding.

One open PR was present: #634, targeting main at head d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452. It changes .github/workflows/dom010-preview-v5-fixture.yml. This push artifact has no candidate head, so candidateWorkflowChangeCount=0 is not evidence that #634 has no workflow delta.

The generator is not a general YAML validator. Declared command hashes do not prove every assertion is reachable or that commands passed.

## Pull-request reachability

34 pre-merge workflows declare pull_request; all 34 have paths filters. Target distribution:

| PR target | Count | Workflow files |
|---|---:|---|
| main and development | 6 | about-skip-link-focus.yml; arc13-inventory-integrity.yml; buyer-configuration-boundary.yml; development-access-dto-boundary.yml; viewer-base-price-contract-gate.yml; vis002c-v03-product-pin.yml |
| development only | 14 | development-a11y-semantic-fallback.yml; development-arc03-prototype-semantic.yml; development-asset-provenance.yml; development-ci-label500.yml; development-ci-nav-boundary.yml; development-css00-readback.yml; development-m2d-ops-live-snapshot.yml; development-pr-roster-transition.yml; development-public-menu-legacy-semantic.yml; development-public-navigation-semantic.yml; development-test-impact-plan.yml; development-viewer-nav005-semantic.yml; development-viewer-price-gate.yml; dom010-preview-v5-fixture.yml |
| main only | 7 | branch-hygiene-bounded.yml; branch-hygiene.yml; candidate-assets.yml; nav005-public-header-browser.yml; public-production-readonly.yml; public-routing-before-clerk.yml; variant-fidelity.yml |
| any target | 7 | admin-hierarchy-browser.yml; app-build-purity.yml; flow-layout-browser.yml; keyboard-browser.yml; mobile-browser.yml; stone-browser.yml; summary-pricing-browser.yml |

The 35th PR-related workflow, branch-hygiene-merged-pr-cleanup.yml, runs on pull_request_target:closed. It is post-merge housekeeping, only proceeds for merged same-repository PRs and excludes main, development and archive/*.

Other definitions: 27 push-plus-manual, three manual-only and two branch-specific push-only. Their presence alone does not emit PR checks.

## Conditions and unresolved mismatch

- development-m2d-ops-live-snapshot.yml: PR runs only its unit-test job; snapshot is push-only and readback follows only successful snapshot.
- development-test-impact-plan.yml: plan is PR-only; inventory is PR-or-push.
- public-routing-before-clerk.yml: browser job requires a non-draft PR targeting main.
- branch-hygiene-bounded.yml: PR job is audit-only; apply is limited to main pushes.
- PR #806 changed exactly docs/architecture/plan-v0.9-execution-register.json, which is in the base workflow's pull_request paths filter. Yet its head had no Actions check from development-test-impact-plan.yml; the visible result was only Supabase Preview: skipped. On merged development@64df67d, run #829 succeeded for inventory and skipped plan on push as configured. The missing PR check remains UNKNOWN; static configuration and merge-push evidence do not explain it. Do not count it as a pass.

## Disposition

- No branch settings or workflow files were changed.
- TST-001, TST-004 and TST-005 remain partial.
- TST-001 still needs the assertion/contract/result crosswalk and candidate-layer readback for #634.
- TST-004 still needs critical-contract path-to-command closure and synthetic diff/job-selection validation.
- TST-005 has no repository-level required checks in the authenticated 2026-12-02 settings readback. Do not propose enforcement until the absent PR status is reconciled.
- main and Production were not changed.


## Exact candidate and PR check readback (2026-12-02)

- TST-001 candidate layer: PR #634 targets `main@7ed8afca55270793ba2e1efc1e29226c86624706` from exact head `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452` (19 ahead, 0 behind). Its nine-file diff adds `.github/workflows/dom010-preview-v5-fixture.yml`. Actions run #13 / run ID `46341149936` was triggered by `pull_request:synchronize` on that exact head; the fixture-contract job passed. The PR check readback also shows the other applicable browser/static jobs successful and Deploy Preview success. This resolves the candidate-workflow layer for #634 only; it does not complete the 21-command assertion/contract/result crosswalk.
- TST-001 latest inventory refresh: post-#807 development `f488898923390ff52e00afe13f2b3cb449bcec47` produced successful push run #830 / `46934693604`; inventory job `143652991806` succeeded and uploaded artifact `15636611840` (58,912 bytes; SHA-256 `753a7803d875b77b8e934f018b82104164691719912b60ac8b35b8750ad4b111`). The PR-only plan job was skipped as configured for a push. This refresh is an exact push receipt, not a PR plan pass.
- TST-004/TST-005 event discrepancy: exact diagnostics for PR #806 head `8405255d2c00585e5372482aaccbad79209328f9` and PR #807 head `1ccd5bb963c7e400d93f13d5f7b1e94185180024` each show only `Supabase Preview: skipped`, with no `development-test-impact-plan` check or status. PR #806 changed only the register path; that path is present in its exact base workflow. PR #807 changed the register plus this readback document; both paths are included in the exact workflow filter from its base. The post-merge push runs (#829 on #806's integration and #830 on #807's integration) ran inventory successfully and skipped the plan job because the event was push. This confirms the mismatch but does not establish its cause; the path filter alone does not explain the absent PR check. Keep UNKNOWN and do not treat post-merge inventory as a substitute.

## Updated disposition

- PR #634 candidate workflow run is now reconciled for TST-001; the assertion/contract/result crosswalk remains open.
- The #806/#807 PR check mismatch remains unresolved for TST-004/TST-005. No stable trigger or permission cause is inferred.
- No workflow, branch-protection setting, product runtime, `main`, or Production was changed.


## Counterexample and post-#808 readback (2026-12-02)

### PR check publication control

PR #799 is a useful counterexample to a simple path/branch explanation: it targeted `development` from the same repository, changed `docs/architecture/ci/md-006-authenticated-fixture-strategy-2026-12-02.md` and the execution register, and its exact head `a07b11fae2bc1a98ee79d6a9fc8985bf4b13f318` published both `plan: success` and `inventory: success` (Actions run #46926107079). Fresh exact-head readback corrects the earlier #808 claim: #808 head `85ac5b075d4d0174ba5c07c8bcbf892e41395a24` did publish `Development test impact plan (advisory)` run #46938151911, and both `plan` and `inventory` jobs passed. Its post-merge push run #46935409615 had inventory success and plan skipped by design. PR #806 head `8405255d2c00585e5372482aaccbad79209328f9` and #807 head `1ccd5bb963c7e400d93f13d5f7b1e94185180024` still have no Actions runs returned for `pull_request`, despite their matching base filters and job conditions. This narrows the unexplained discrepancy to #806/#807; its cause remains UNKNOWN. Token provenance and pending approval are not observable. Do not alter triggers or infer that an absent gate passed.

### GIT-023 deployed function readback

Netlify branch deploy `6b105d20770bb95a54674f6e` is READY at exact `development@c2debb88d62ac7433f2ba381d82b541c17902528` (build time 16 seconds), with 9 functions. GitHub compare from `d614c31623a7b33f5801dd1d3a3fc2a9a70e2777` to `c2debb8` is 4 commits ahead, 0 behind, and contains only the two workflow-readback documents; no application paths changed. The nine Netlify function digests and IDs exactly match the preceding READY development deploy `6b105a0cc04644ec0b3e17ee` at `f488898`. This supports unchanged deployed function identity across the documentation-only commits; it does not establish two independent builds of the same SHA or complete static publish-directory identity. The first App build purity attempt passed on exact `d614c316`; its second attempt remains queued, with no runner job or artifact yet.

## Updated disposition

- #799 and #808 have successful PR workflow runs; #806/#807 remain without PR runs and their cause is UNKNOWN.
- #808 exact development deploy is READY and function identities match the prior development deploy, but GIT-023 still requires two independent same-SHA builds and complete artifact readback.
- `main` and Production remain unchanged.


## Baseline integrado de 27/12/2026

O [run 52089070033](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/52089070033) executou o inventário no push de development `deaea3cc6c349cff87469974c4367f4e2a875c71`. O job inventory passou e o job plan foi ignorado conforme a condição de push. A leitura usou main `c2e92047d9b8f02e792e0fffd4ad9d73a19dab12`, árvore `dcff9d5261e654f282916e3940e84ec9158c09a1`, e development na árvore `381d85fee5d20efe0a6f4ef6a8e2d64f75145d41`. Nenhuma PR aberta constava no readback do run.

O artefato #17966949219 contém 78 caminhos de workflow, 36 em main e 76 em development, 34 compartilhados, 97 definições distintas e 503 comandos declarados nas definições. O parser informou zero avisos. O ZIP de 73.426 bytes foi verificado em memória com SHA-256 `a49ca0062db0d11d8134fa77cbe498b6066ecff1b4b87ea6b22103ea850f2eda`. A retenção termina em 30/12/2026. O inventário pode ser reproduzido pelo gerador existente com os SHAs acima.

Este recibo fixa o baseline de TST-001. A presença de um comando no inventário não prova a execução de cada assertion. A cobertura por contrato e a alcançabilidade dos gates continuam em TST-002 e TST-004.
