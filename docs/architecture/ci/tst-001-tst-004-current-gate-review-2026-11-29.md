# TST-001 / TST-004 — current friction and exact evidence boundaries

Captured 2026-11-29 after integrating the main-only asset-gate path correction. This report keeps workflow inventory, command overlap, actual assertions, and exact-head execution as separate evidence layers. It does not recommend deleting or skipping a gate.

## Current exact refs

- Product `main`: `19f6e2f6a257767af4833988950d3b04b8542f6a` (squash of PR #638).
- Product `development`: `dd50622e13c6c6e4aef1ea4df9d02508c37252f5`.
- Design System `main`: `9613116b85c6db560659bc3c396c3e6c0ac7a76c`; no `development` branch exists.
- Immediately after #638 hygiene and before this review branch was opened, Product had six refs: `main`, `development`, and four preserved non-stable refs. While PR #639 is open, the live count is seven. The #638 authoring branch was removed after its exact merged-head preservation receipt passed.
- The current inventory captured two open PRs: #634 and this report PR #639. PR #634 records base `main@3f5bd64b4da46b3100988986700bd0da8551a3a0`, while live `main` is `19f6e2f`. Re-read mergeability and checks before any integration.

## TST-001 — workflow inventory

The push inventory workflow is the exact source of workflow counts and command definitions. A successful inventory job is not assertion reachability, nor does a skipped plan job count as a pass.

- Earlier exact push run [46305561602](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46305561602) pinned `main@ad999c3` and `development@dd50622`. Artifact [15326754729](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46305561602) had digest `sha256:f36bc15ea48de781c8ee8427bd3d336103d15b51621602ef57e20bd056292540`.
- In that push run, `inventory` passed and `plan` was skipped by its PR-only condition. It reported 29 main workflows, 65 development workflows, 27 shared, 2 main-only, 38 development-only, 87 branch-version definitions, and zero parser warnings. That artifact predates #638's main integration and is retained only as the previous exact observation.
- This report PR generated the current candidate inventory in run [46307221600](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46307221600), artifact [15328696701](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46307221600), digest `sha256:ca41f93da436b0b6e50e746bc5868502b707ae9e40961772c4a471c218cbae63`. Its source is `main@19f6e2f6a257767af4833988950d3b04b8542f6a` / tree `5cf154ab8a764b2b7622062e072406cca18e92ed`, `development@dd50622e13c6c6e4aef1ea4df9d02508c37252f5` / tree `2b599c847d33cf6e0b419bba1a233880be8a005e`, and candidate PR #639 at `edcc499519eecd145315164828f8d36f7aded04f` / tree `f67b1e9194319262295767ab93c48d1e3bb679ae`.
- At these exact pins, the workflow inventory reports 29 main workflows, 65 development workflows, 27 shared, 2 main-only, 38 development-only, 87 unique branch-version definitions, and zero parser warnings. The `inventory` and PR-only `plan` jobs both passed.
- The plan job's “Validate operations tool when changed” step reported `Operations tool unchanged; no additional test run`. Therefore this PR validates the impact selector/inventory checks, but does not constitute an execution of the M2D Operations Python unit tests.

## TST-001 / TST-004 — measured friction and disposition

### Resolved trigger fan-out

Main's `.github/workflows/candidate-assets.yml` matched every `tools/**` file. The exact push at `main@ad999c3` changed six branch-hygiene files, including `tools/branch_hygiene_apply.py` and `tools/branch_hygiene_plan.py`, and triggered the full asset gate in run [46300004739](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46300004739). The gate passed, but the trigger was unrelated to candidate assets.

PR #638 changed only this workflow's path filters: it replaced `tools/**` with the 15 asset helpers already watched by development and excluded the two non-asset V5 helper scripts from the broad `app/**` rule. Candidate, mask-alpha, and exposed-pixel assertions were unchanged. The exact PR gate [46306684901](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46306684901) and post-merge main push gate [46306859225](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46306859225) both passed. Merged-head hygiene run [46306859384](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46306859384) passed and removed only the integrated branch. This resolves the observed main-only broad-tool fan-out.

### Repeated commands remain review candidates

The impact selector is advisory and keeps all existing workflow triggers; it does not skip or cancel workflows. The current map repeats these scripts across named bundles:

- `app/tools/test-v5-normal-save.js`: the Viewer-pricing workflow runs it on both `main` and `development`; Buyer-configuration runs it on `development` only, not on `main`. The selector also presents it under the `v5-normal-save-concurrency` bundle even though that bundle maps to the Buyer workflow. On `development`, both workflows execute the entire same script, so this is a measured repeat; the map does not identify whether separate assertions justify the two invocations.
- `app/tools/test-v5-endpoint-safety.js`: appears in the buyer-configuration, access-surface, and viewer-pricing workflows. The workflows cover distinct boundaries, but the current crosswalk does not trace the repeated command to assertion subsets.

Keep these as measured overlaps, not proven redundant gates. TST-001/TST-004 remain partial until an assertion-level crosswalk resolves ownership and actual trigger intersections. No gate removal is authorized by this report.

## Follow-up — pinned operations-tool validation (2026-11-29)

A read-only follow-up used disposable local worktrees from the fetched refs: Product `main@19f6e2f6a257767af4833988950d3b04b8542f6a`, Product `development@7cb319ffca7613c299252b1f8de0985181440495`, and Design System `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`. No dirty user worktree was read or changed.

- The M2D Operations suite at the exact Product development source passed: `python -m unittest discover -s tools/m2d_ops/tests -v` — 17 tests, all passing.
- The CLI snapshot produced observation `20dcdec533d5c051c264bb37c1785ef7c9f8234aaca3081fcbc952b26ed06e13` (local file SHA-256 `9a43c47e68e8cf1ba9a943edea406869a4127eff1fe61f4a7f6152a1c13055d0`). `validate` passed integrity and plan checks: 125 annex IDs, no missing or duplicate IDs, matching plan pin, no invalid edges, and no dependency cycles.
- This demonstrates the tool is usable for a pinned local read and structural checks. Its own source label is `local_git_refs_not_live_remote`; semantic plan validation, remote freshness, CI/deploy state and hosted authenticated behavior remain outside its proof.

### V5 shared helpers — assertions and actual owners (main@19f6e2f, development@7cb319f)

| Helper | Assertions in the whole script | `main` execution | `development` execution |
|---|---|---|---|
| `test-v5-normal-save.js` | Successful V5 save and readback, typed amount and revision increment; concurrent compare-and-swap with exactly one winner and one `409` loser without retry; stale, missing, malformed, invalid, downgrade, ETag and readback failure cases. | Viewer pricing only. Buyer does not invoke this helper on `main`. | Viewer pricing and Buyer configuration; both invoke the full same helper. |
| `test-v5-endpoint-safety.js` | Mocked Admin configuration endpoint: anonymous `401` and staff `403` before Blob access; fail-closed Identity; preview/site-store isolation; no raw ETag; retired operations `410`; unsupported inspection `422`; ordinary V3-to-V5 creation refused; invalid state and oversized payload do not read/write. Development adds V5 save/readback, downgrade and legacy-repair checks. | Buyer configuration, Access boundaries and Viewer pricing each invoke the full helper. | Same three workflow families each invoke the full helper. |

The workflow path filters include these helper paths, so editing `test-v5-normal-save.js` triggers Viewer pricing on `main` and Viewer pricing plus Buyer configuration on `development`. Editing `test-v5-endpoint-safety.js` triggers Buyer, Access and Viewer pricing on both refs. The repeated helper execution is therefore real, not just duplicate names in the advisory selector.

Each workflow still runs its own checks: Buyer DTO/endpoint contracts, Access policy/session/browser checks, and Viewer publication/projection contracts. The evidence establishes repeated helper cost, but not that a whole workflow is redundant. Keep every gate; any future reduction would first need to split assertion ownership explicitly and retain the neighboring contracts.

## Current validation boundary

- The candidate-assets gate passed on exact PR and post-merge main heads; this is current evidence for that workflow only.
- TST-001 inventory records definitions, path filters, commands and parser warnings. It does not prove every command's assertions are reachable.
- TST-004's current mask and navigation crosswalks remain partial and cite older runtime pins; do not infer current development execution from them.
- No Viewer mask, runtime behavior, or Design System policy changed.

## Next action

Map the repeated V5 commands to assertion subsets and intersect their workflow conditions using exact current main/development sources. Keep the impact selector advisory and preserve all gates until overlap is resolved. The M2D Operations CLI has now passed its 17-test suite and structural validation on pinned local refs (see the follow-up section); this does not establish live-remote freshness or semantic plan correctness. Leave TST-001 and TST-004 partial until assertions, consumers, and exact test execution are linked.