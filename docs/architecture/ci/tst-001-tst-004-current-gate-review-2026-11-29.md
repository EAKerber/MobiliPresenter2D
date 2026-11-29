# TST-001 / TST-004 — current friction and exact evidence boundaries

Captured 2026-11-29 after integrating the main-only asset-gate path correction. This report keeps workflow inventory, command overlap, actual assertions, and exact-head execution as separate evidence layers. It does not recommend deleting or skipping a gate.

## Current exact refs

- Product `main`: `19f6e2f6a257767af4833988950d3b04b8542f6a` (squash of PR #638).
- Product `development`: `dd50622e13c6c6e4aef1ea4df9d02508c37252f5`.
- Design System `main`: `9613116b85c6db560659bc3c396c3e6c0ac7a76c`; no `development` branch exists.
- Product refs after exact-head hygiene: six. The four previously retained non-stable refs are still preserved; the #638 authoring branch was removed after its exact merged-head preservation receipt passed.
- Product currently has one open PR, #634. Its recorded base is `main@3f5bd64b4da46b3100988986700bd0da8551a3a0`; live `main` advanced to `19f6e2f`. Re-read mergeability and checks before any integration.

## TST-001 — workflow inventory

The push inventory workflow is the exact source of workflow counts and command definitions. A successful inventory job is not assertion reachability, nor does a skipped plan job count as a pass.

- Earlier exact push run [46305561602](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46305561602) pinned `main@ad999c3` and `development@dd50622`. Artifact [15326754729](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46305561602) had digest `sha256:f36bc15ea48de781c8ee8427bd3d336103d15b51621602ef57e20bd056292540`.
- In that run, `inventory` passed and `plan` was skipped by its PR-only condition. It reported 29 main workflows, 65 development workflows, 27 shared, 2 main-only, 38 development-only, 87 branch-version definitions, and zero parser warnings.
- The inventory artifact predates #638's main integration, so those counts are retained as the prior exact observation, not claimed as the latest current snapshot.
- This report's own development PR generates a new candidate inventory pinned to the current main and stable development; the follow-up edit will record that artifact's exact SHA, run, and digest.

## TST-001 / TST-004 — measured friction and disposition

### Resolved trigger fan-out

Main's `.github/workflows/candidate-assets.yml` matched every `tools/**` file. The exact push at `main@ad999c3` changed six branch-hygiene files, including `tools/branch_hygiene_apply.py` and `tools/branch_hygiene_plan.py`, and triggered the full asset gate in run [46300004739](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46300004739). The gate passed, but the trigger was unrelated to candidate assets.

PR #638 changed only this workflow's path filters: it replaced `tools/**` with the 15 asset helpers already watched by development and excluded the two non-asset V5 helper scripts from the broad `app/**` rule. Candidate, mask-alpha, and exposed-pixel assertions were unchanged. The exact PR gate [46306684901](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46306684901) and post-merge main push gate [46306859225](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46306859225) both passed. Merged-head hygiene run [46306859384](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46306859384) passed and removed only the integrated branch. This resolves the observed main-only broad-tool fan-out.

### Repeated commands remain review candidates

The impact selector is advisory and keeps all existing workflow triggers; it does not skip or cancel workflows. The current map repeats these scripts across named bundles:

- `app/tools/test-v5-normal-save.js`: appears in the viewer-pricing workflow and buyer-configuration workflow; the selector also presents it under the `v5-normal-save-concurrency` bundle even though that bundle maps to the buyer workflow. The concurrency and buyer contracts may have distinct assertions, but the map does not identify which assertions justify each invocation.
- `app/tools/test-v5-endpoint-safety.js`: appears in the buyer-configuration, access-surface, and viewer-pricing workflows. The workflows cover distinct boundaries, but the current crosswalk does not trace the repeated command to assertion subsets.

Keep these as measured overlaps, not proven redundant gates. TST-001/TST-004 remain partial until an assertion-level crosswalk resolves ownership and actual trigger intersections. No gate removal is authorized by this report.

## Current validation boundary

- The candidate-assets gate passed on exact PR and post-merge main heads; this is current evidence for that workflow only.
- TST-001 inventory records definitions, path filters, commands and parser warnings. It does not prove every command's assertions are reachable.
- TST-004's current mask and navigation crosswalks remain partial and cite older runtime pins; do not infer current development execution from them.
- No Viewer mask, runtime behavior, or Design System policy changed.

## Next action

Record the exact current inventory artifact from this PR, then map the repeated V5 commands to assertion subsets and intersect their workflow conditions using exact current main/development sources. Keep the impact selector advisory. Leave TST-001 and TST-004 partial until the assertions and consumers are linked.