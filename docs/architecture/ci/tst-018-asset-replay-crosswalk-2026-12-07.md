# TST-018 asset and replay crosswalk — 2026-12-07

## Current-source validation and historical replay are separate

Current development is `b9ff0991406cca1e97d59ee6002809a029252441`. The ordinary `candidate-assets` job validates the current candidate/provenance contracts, masks, exposed-side pixels, and approved stone/faucet/range runtime integrations against that source tree.

The stone replay fixtures under `review-assets/stone-backing`, `stone-cleanplate`, and `stone-masks` are historical references pinned to earlier inputs. Their reconstruction must run against checkpoint `d324eb0bdcf56be343712946189d3007e896f901`. Development changed the relevant composed image and exposed-stone assets in `4d23950b` (“Integrate approved glass and stone hot swap”). Running a historical reconstruction directly against development correctly fails closed on four source/hash mismatches. Those mismatches must not be repaired by refreshing historical pins.

The `candidate-assets` workflow now has two independent jobs:

1. `current-asset-gates` keeps the existing current-source validations.
2. `historical-stone-replay` checks out the immutable historical checkpoint, overlays only the current stone-backing builder and three replay tests, then runs the exact historical mask/stone test command. It uploads a receipt that pins the candidate SHA, historical source SHA, and overlay hashes.

This keeps both questions visible: whether current assets meet their current contracts, and whether historical assets still replay from their actual source.

## Test-to-contract allocation

| Family | Tests and commands | What they prove |
| --- | --- | --- |
| Candidate/provenance | `test_candidate_asset_gates`, `test_candidate_asset_sets`, `test_candidate_delta_authoring`, `test_candidate_authoring_provenance`, and `test_faucet_edge` | Current candidate boundaries, authoring records, text-source line-ending normalization, binary byte-exact provenance, and faucet pixel composition. |
| Current masks/pixels | `test_mask_semantics.py`, `validate-exposed-side-pixels.py`, candidate intake and authoring provenance validators | Current mask semantics, bounded pixels, and current candidate intake; no historical asset approval. |
| Current approved runtime assets | `validate_approved_stone.py`, `validate_approved_faucet.py`, and `validate_approved_range.py` after current variant manifest/render | Runtime pixel and host integration contracts for current approved assets. |
| Historical stone replay | `test_mask_semantics`, `test_stone_backing`, `test_stone_cleanplate`, `test_stone_surface_masks` at exact `d324eb0` source | Historical reconstruction and decoded-pixel equality against byte-preserved REVIEW outputs. The historical mask report pin discrepancy is tested explicitly and remains unresolved. |

The selector now maps stone builder/test paths to `candidate-assets`, whose execution inventory names both current gates and the exact-checkpoint replay. The workflow watches the specific stone tools and test files; it does not broaden to all `tools/**`.

## Local evidence and limits

At exact development base `b9ff099`, the candidate current-asset command set passed all ten steps on Windows/Python 3.14.6/Node 24.20.0. The separate replay extracted `d324eb0` into a temporary directory, overlaid the four named files, and passed 10 tests in 5.598 seconds. The selector and workflow-inventory suites passed 37/37 checks.

The current historical report still records `configSha256=40d3c2…`, while the tracked config’s raw SHA-256 is `011575…` and the builder’s canonical config SHA-256 is `fa9bbe…`. No alternate tracked configuration explains the old report pin. The new test preserves and exposes this discrepancy; generated evidence remains `semanticApproval=PENDING` and `runtimeInstalled=false`. No visual approval is inferred.

The exact PR-head CI jobs have not run yet. The local receipt is in `docs/architecture/metrics/tst-018-local-validation-2026-12-07.json`. Do not mark TST-018 complete on development until the candidate workflow and historical replay artifact pass on the exact PR head and the package is integrated.

## Cost and benefit

The split local validation took about 17 seconds for the ten current-asset commands and 5.598 seconds for the historical 10-test replay. These are local observations, not a GitHub Actions duration estimate. The added historical job costs a second checkout and a small receipt artifact but avoids weakening current-source checks or repeatedly failing historical checks against newer app inputs.
