# TST-002 crosswalk slice — archived asset provenance — 2026-11-24

## Scope and evidence limits

This slice maps the archived image-provenance audit and its negative fixtures to the exact source files and workflow triggers. It addresses automatic reachability for the existing audit; it does not authorize asset replacement or visual promotion.

Source pin before this candidate: Product development @ `5349f1c2a3e9d8b03ca67856443ba8be8ee54089`. The candidate changes only a GitHub Actions workflow and CI documentation. No Product runtime, Viewer, mask data, asset bytes, or asset consumers change.

Evidence status: exact PR-head and post-merge development runs passed. The current workflow blob is pinned below; PR #386 also removed the inaccessible manual entry and passed the same gate on both its PR head and integrated push. These runs prove automated assertion execution and archive reconciliation; they do not approve visual promotion.

## Source pins

| Role | Path / immutable source | Blob |
|---|---|---|
| Provenance checker | `tools/development_asset_provenance_audit.py` | `f5a1cef7e04345688348e727caf96ad13848d572` |
| Negative and parity fixtures | `tests/test_development_asset_provenance.py` | `aaf99c83d9fddb737e55bf2e026ef1a7fd105230` |
| Workflow | `.github/workflows/development-asset-provenance.yml` | `d99726152500ad03548b01b67897413aa79868d2` |
| Archived manifest | `archive/m2d/ds02-imagens-originais-e9c405bf:manifest.json` | `e1ef704920e8be04091a4ff48815747176521255` |
| Pinned archive commit | `archive/m2d/ds02-imagens-originais-e9c405bf` | `e9c405bfc0189baed8b4b679a1113c37b6ddbd21` |

The archive manifest declares 40 source paths (36 active, 4 legacy). Its exact path set is watched by both the `pull_request` and `push` events for `development`; the test, checker and workflow files are watched in both events as well. The workflow exists only on `development`, so `workflow_dispatch` was not a reliable entry point from the default branch and has been removed. Automatic PR and push runs are the supported routes.

At the time this crosswalk was created, the local candidate was Product `e5bb775947b0b2fb757f146552c2fb26dec55820`. The checker, negative/parity test, and workflow blobs were unchanged from the source pins above. That checkout did not contain the archived commit object, and the two remote archive tags and full 40-file reconciliation had not yet been reread. See the dated live readback below for the refreshed evidence.

## Assertion and trigger crosswalk

| Assertion ID | Source fixture and assertion group | Contract | Risk | Consumer | State | Fixture / environment | Evidence | Trigger | Negative assertion | Owner |
|---|---|---|---|---|---|---|---|---|---|---|
| ASSET-PROV-01 | `tests/test_development_asset_provenance.py` — `test_exact_archive_tags_are_required_after_branch_retirement()` and `test_missing_or_moved_archive_tag_fails_closed()`; checker `verify_archive_tags()` | Only the exact two approved archive commits are accepted; a missing or moved tag fails closed | Asset lineage can silently point at a substituted or absent archive | `tools/development_asset_provenance_audit.py` archive-tag verification | Both pinned refs present and unchanged | Python unittest fixture for exact, missing and moved tag maps | E3 historical PR #45372393480 and post-merge #45372633717 passed on matching test/checker/workflow blobs; local tag objects absent, not reread | `.github/workflows/development-asset-provenance.yml` pull_request/push to development for declared archive and control paths | Yes: missing/moved tag raises `PINNED_ARCHIVE_TAG_MISSING_OR_MOVED` | UNKNOWN |
| ASSET-PROV-02 | Same test — lineage/count, archive integrity, missing current blob, duplicate, count and prefix negative cases; checker `classify()` and `tree_map()` | The exact 40 manifest paths, 36 active/4 legacy counts, archive paths, hash identities and current source objects reconcile | Undeclared, missing, duplicate, malformed or substituted asset is treated as proven | Checker report over manifest and Git blob maps | 30 archived/current identical and 10 declared changed at the pinned audit | Python fixtures plus full Git DAG after depth-zero checkout and exact tag fetch in CI | E3 historical PR #45372393480/post-merge #45372633717 and artifact #14909786529; current checker/test/workflow blobs match those pins, archive objects not locally checked | Same workflow; fetch step checks both exact tag SHAs before the full comparison | Yes: malformed counts/prefix/hash, duplicate paths, missing current blob, or undeclared paths fail | UNKNOWN |
| ASSET-PROV-03 | Same test — `test_changed_non_allowlisted_asset_requires_review()`; checker changed-path allowlist | Only the ten approved changed paths may be reported as an accepted delta | Unreviewed asset replacement is silently accepted | Current-image delta classification for landing-room icons | Exact historical ten-path allowlist | Synthetic changed-path map and pinned current/archive blob maps | E3 historical runs #45372393480 and #45372633717; no current local execution or image mutation | Same development PR/push workflow and declared image paths | Yes: any changed path outside the exact allowlist raises `CHANGED_PATH_SET_DRIFT` | UNKNOWN |
| ASSET-PROV-04 | Checker scene-overlay comparison within `classify()` and archived scene entries | Historic-only, identical, and changed scene overlay identities are reported distinctly; visual differences remain HOLD | Provenance comparison is mistaken for visual approval or binary promotion | Archived kitchen scene overlays and proof-only JSON report | Archived and current scene variants may be identical, changed, or historic-only | Exact archived Git blob map; no image rebuild or copy | E3 historical run #45372633717 artifact #14909786529; source/checker/workflow blobs unchanged; archived Git objects not locally available | Same workflow; proof-only artifact upload after reconciliation | Yes: differences remain HOLD; the job has no copy, image-build, deploy, or write action | UNKNOWN |

### Current source identity — local candidate

| Role | File | Blob at candidate |
|---|---|---|
| Provenance checker | `tools/development_asset_provenance_audit.py` | `f5a1cef7e04345688348e727caf96ad13848d572` |
| Negative/parity tests | `tests/test_development_asset_provenance.py` | `aaf99c83d9fddb737e55bf2e026ef1a7fd105230` |
| Workflow | `.github/workflows/development-asset-provenance.yml` | `d99726152500ad03548b01b67897413aa79868d2` |

The workflow runs the existing Python unittest fixture set, fetches only two exact archive tags, compares Git blob identities, and uploads `artifacts/asset-provenance/report.json`. It has read-only repository permissions and no Netlify, image-build, deploy, or write step.

## Reviewed friction and limits

Before PR #384, the audit was only `workflow_dispatch`, which was unavailable as a dependable manual entry point because this workflow is absent from the default branch; edits to an in-scope source image could bypass automatic execution. PR #384 added scoped PR and push triggers for all 40 exact paths and the four control files. Its exact-head run #45372393480 passed on `f661bd7a1f942d223b1ddec9d79ba4ffb28c4226`; the post-merge push run #45372633717 passed on `54787e51528ae989fb2bc2b6690f87b6aa8b773a`. The post-merge provenance job passed negative guards, fetched only the two pinned archive tags, reconciled all 40 original image Git blobs and scene assets, and uploaded proof-only artifact `14909786529` (`sha256:21551bc3325b1809223ab6a54edd6215435cb5b28b660afbc5bdd5c38a20d4b1`). The gate remains read-only. The follow-up change in PR #386 removed only the dead `workflow_dispatch` declaration; its PR check passed at `187e5d654e8fe28322666d9c6a7e9c3c539bf5d4` in run #45376800161, and the current workflow blob `d99726152500ad03548b01b67897413aa79868d2` passed post-merge run #45376907364 on `650eee3b5ffa7c564611136a72d097d6777ad221`. That run uploaded artifact `14912370706` (`sha256:6c26b41532092f772d5e931fe2db5da59c0668ffc6925d313c4148d42e4a33ee`). No assertion was removed or weakened.

This readback corrects the earlier E0/pending statement: exact execution is now confirmed for this slice. It is not complete TST-002 or TST-001: it does not map every asset family, every workflow command, all event conditions, owners, or representative end-to-end cost. It makes no claim of visual/human approval and no change to masks or Viewer behavior.

## 2026-12-06 exact live readback

Live Product refs were reread from GitHub: `main` `e69f46987de73fabc63914a87b319b91d4902790` and `development` `4977624bfd08a08fbf1c996252163ff327b7a3c7`. The checker, test, and workflow blobs in `development` match the local checkout pins above.

The originals archive tag resolves to its exact pinned commit `e9c405bfc0189baed8b4b679a1113c37b6ddbd21`; the scene archive tag resolves to `20040da835d6da66b03f73642c0c44db109dd6e8`. The recursive originals tree was complete (`truncated: false`) with exactly 42 blobs: the 40 manifest archive paths plus `README.txt` and `manifest.json`. All 40 archived blob IDs matched the manifest, and all 40 corresponding source blobs were read from the exact live `development` ref.

The local checker `classify()` was run against those live manifest/archive/current maps and passed: 40 paths, 30 identical, 10 changed, 0 missing. The changed set is exactly the existing allowlist: large and small landing icons for cozinha, escritorio, lavanderia, quarto, and sala. The local regression suite `test_development_asset_provenance.py` passed 9/9 using the installed Python runtime. The archive integrity/tag fixtures remain synthetic; no claim is made that the full CLI ran against local archive Git objects, which remain absent from this checkout.

The scene archive tag is also unchanged. Its three archived kitchen overlays (`module-02-right-exposed-face.png`, `module-07-left-return.png`, and `range-freestanding-right-side.png`) are absent from live `development` and classify as `historic_only`. This is provenance evidence only: it does not approve visual reuse or change scene assets. No hosted workflow, Preview, deployment, or integration was run for this readback. TST-002 remains partial for the broader assertion matrix, remaining copy/consumer/workflow families, browser theme/semantic/contrast coverage, and visual review of archived-only overlays.

## 2026-12-07 asset candidate assertion and replay mapping

Exact current workflow readback: Product `development` `5306c4ba8ca37f16ca5685c782811b6d0d0ed1b0`, workflow blob `1a83d33daa09530df88222c0e0be8f9fd1ac3d0d`. This is a live workflow read, not proof that the current dirty local candidate has run on an exact PR head. The workflow's `pull_request` path filter covers the asset sources, candidate builders/checkers, test suites and workflow file; `push` is limited to `main`. It runs `current-asset-gates` and the separate `historical-stone-replay` job.

| Assertion family | Sources and assertions | Contract / consumer | Workflow reachability and evidence | Limit |
|---|---|---|---|---|
| Candidate intake and authoring lineage | `tests/test_candidate_asset_gates.py`, `test_candidate_asset_sets.py`, `test_candidate_delta_authoring.py`, `test_candidate_authoring_provenance.py`; `tools/validate_candidate_assets.py`, `tools/validate_authoring_provenance.py` | Structural completeness, delta and authoring provenance before candidate review; consumers are the generated candidate intake and provenance receipts | Included in `current-asset-gates`; exact workflow blob above. Local workflow-equivalent candidate batch contributed to 45/45 assertions on 2026-12-06 | Local run only; no exact-head hosted artifact for the current candidate |
| Editorial and pixel gates | `tests/test_perspective_editorial_gate.py`, `test_gap_parallelism_gate.py`, `test_gap_pixel_gate.py`, `test_faucet_edge.py`; corresponding `tools/*gate.py` and `tools/materialize_faucet_edge.py` | Editorial acceptance, gap parallelism/pixel constraints and faucet-edge materialization; consumers are candidate review outputs and approved faucet validation | Included in the same eight-file unittest command; local candidate batch contributed to 45/45 | Automated gates do not provide human visual approval |
| Mask meaning and exposed pixels | `tests/test_mask_semantics.py`; `tests/validate-exposed-side-pixels.py` | Mask ownership/alpha semantics and exposed-side pixel correctness; consumed by approved stone/faucet/range validators | Separate workflow step executes both and fails if either fails; local mask test was 2/2 and exposed-side validator passed | Local evidence only; no production or semantic asset approval |
| Approved runtime asset checks | `tools/variant_fidelity_manifest.js`, `render_variant_fidelity.py`, `validate_approved_stone.py`, `validate_approved_faucet.py`, `validate_approved_range.py` | Reproducible target variants and runtime pixel/host checks for already approved assets | Dedicated workflow steps in `current-asset-gates`; included in the local seven-command validator batch | These checks do not approve REVIEW candidates |
| TST-018 historical input replay | `tools/build_stone_backing.py`; `tests/test_stone_backing.py`, `test_stone_cleanplate.py`, `test_stone_surface_masks.py` | Replay pinned historical assets under explicit current builder/test overlays; consumer is proof-only `tst018-historical-replay` receipt | `historical-stone-replay` checks out candidate head plus base `d324eb0`, overlays only the four listed files, runs mask semantics/backing/cleanplate/surface-mask tests, and uploads a receipt containing candidate SHA and overlay hashes. This is reachable on a PR matching the workflow paths; the current run must still be recorded against an exact candidate head | Replay is not the exact historical implementation tree and grants no current asset or semantic approval; the config/report provenance mismatch stays unresolved |

The local 45/45 batch, mask 2/2, exposed-side validation, seven approved-asset validators, and 10/10 historical-input replay remain separate local evidence. The live workflow mapping establishes a route for exact-head hosted evidence, not that such a run has occurred for this candidate. TST-002 and TST-018 remain partial; no REVIEW asset, mask, Viewer behavior, or runtime publication is approved by this crosswalk.

## 2026-12-07 theme asset and contrast contract

The supplied capture shows the pale Configurator header with the white `logo-dark-380.png`, and the source history now confirms the cause. At Product main's pre-fix parent `7d92bdc37f2272de36ab82e82c471dd7cc20533e`, `app/config/index.html` was blob `981b1be97ce6086ce97f63642b8e3c1f07bfcf19` and set the initial `src` to `logo-dark-380.png`. Commit `d2f0cb8c4f95a0d535edf15a5ee4c3562d71e230` changed the fallback to `logo-light-380.png` and added a source-contract assertion. Current Product `main@9ebbf6c25c94a3b51ca00f0bc8fb91efaa790262` has Configurator blob `afd2dc7a2c20f1454a294e7c8e85ab19c03bb163`; current `development@5306c4ba8ca37f16ca5685c782811b6d0d0ed1b0` independently has the light fallback in blob `16b8dae0e791c617c98b5279e4a704658d2e133b`. Both preserve `data-src-light` and `data-src-dark`. The shared selector `app/core/ui-theme.js` remains identical at blob `8c212061cf6c8f46099f23c28cf297cfb48ce50d`, mapping the resolved theme to the matching variant. The reported issue was the initial fallback on pre-fix main; the current source in both refs is corrected. This source readback does not assert a Production deploy or current hosted image `src`.

For the exact `d2f0cb8c` main push, Actions run `47731791623` succeeded; its browser job completed “Verify theme controls across all shells” successfully. Current main's static test is blob `ccf3e57ea1f0a13b6ca07f948b5b6002a20b2918`; the current development test is `1c38a432c8c0d22fa56a712b43d446ce9f26cfb5`. The local checkout's older test blob `c86d82a399e0c0d8ad32e8d1835cbd9264e0336a` also passes, but is not substituted for either exact current test.

The current public text-contrast test is exact at blob `af032a7a6b7ff993dee95c4c6283b6e2e31c0cca`; its workflow is `.github/workflows/development-public-contrast-semantic.yml` blob `381bd01b62f4e8d2ad3a051510241fa22d7a31f7`. It measures computed CSS for 19 named copy/selector samples against the pinned VIS-002 mapping and keeps painted-pixel/image review separate. The workflow installs the pinned Playwright client and serves static local pages. Local execution here stopped at module resolution (`playwright` missing), before browser launch or contrast measurement. No contrast result or visual approval is claimed.

This evidence maps selector, source, test and reachable CI route while retaining the runtime-capture and exact-current-test gaps. TST-002 remains partial.

## 2026-12-07 Windows line-ending gate correction

The exact live development test `tests/ci/vis002-context-pin.test.mjs` was blob `6db3221ec5426b7217169cff5e6c8875a065da78` before the local correction. On this Windows checkout, the pinned JSON files are Git `i/lf` and working-tree `w/crlf`. The gate read an already-CRLF `PIN.json` into a variable named `lf`, then replaced every LF with CRLF, manufacturing `CRCRLF`; its own “no lone CR” assertion failed before checking the intended hash-invariance contract. This was a test defect, not pin drift.

The local fix canonicalizes the read text to LF before synthesizing the CRLF variant. The pins, approved context set, CSS, manifest and decisions were not changed. The corrected test blob and local `node --test tests/ci/vis002-context-pin.test.mjs` result are recorded in the execution register; all 5/5 tests pass in this Windows checkout. This proves the local fix only. The corrected gate is not yet integrated or run on a hosted exact head; no VIS-002 candidate approval or browser contrast result follows from it.

## 2026-12-07 historical stone input replay correction

The source hashes in the stone cleanplate and surface-mask configs do not identify the current kitchen PNGs. Their exact bytes were found in Product history at `d324eb0bdcf56be343712946189d3007e896f901` (merge of PR #31); all five configured source hashes match that historical tree. The current `main@9ebbf6c25c94a3b51ca00f0bc8fb91efaa790262` and `development@5306c4ba8ca37f16ca5685c782811b6d0d0ed1b0` share different exposed stone and scene bytes. The bridge files are unchanged.

The local replay now archives those five exact historical source files under `review-assets/` and points the candidate configs at the snapshots. The backing builder now starts from its already-pinned `stone-backing/source.png` (checked against both config and generation receipt), rather than reconstructing a historical candidate from today's manifest and runtime assets. The configs still enforce exact binary hashes; the text-source hash normalization remains limited to JSON/JS. No current runtime asset was edited.

On this Windows checkout, the local suites passed: candidate asset gates 8/8, authoring provenance 5/5, backing 1/1, cleanplate 2/2, stone surface masks 5/5, faucet edge 1/1, and VIS-002 context-pin 5/5. These are local results for the dirty candidate, not an exact-head hosted run. The candidate reports remain `semanticReview: PENDING` / `semanticApproval: PENDING`, and runtime installation remains false. TST-002 remains partial; these results do not validate the remaining assertion families, browser contrast, semantic imagery, or publication.

## 2026-12-07 Windows revalidation after backing-builder change

The historical 10/10 replay receipt refers to earlier `tools/build_stone_backing.py` and `tests/test_stone_backing.py` overlays; it is not evidence for the current candidate. The current candidate blob IDs are `555e0d272052e93938f95491d7db11ac382be054` and `b3112c5ba06990c3b1de96e64f4140820e634708`, respectively. Config and generation-receipt blobs were `6a4a032d1382465e6d32cfaadd6efb8a1ab26525` and `9a466d1e218e4f10358789dde84f21c2995036f6`.

After those changes, the focused Windows batch was rerun against the dirty candidate: candidate asset gates 8/8, authoring provenance 5/5, backing 1/1, cleanplate 2/2, stone surface masks 5/5, faucet edge 1/1, and VIS-002 context pin 5/5 (27/27 total). This independently revalidates the current local assertions despite the stale replay receipt. The five historical PNG inputs still match the pinned hashes and Product commit `d324eb0bdcf56be343712946189d3007e896f901`.

Limits remain: local-only execution, no exact-head hosted gate, no semantic/visual approval, and no runtime installation. The historical backing donor is not versioned, and the old report/config digest discrepancy remains unresolved. This revalidation does not close the remaining TST-002 assertion-to-contract-to-risk matrix; keep TST-002 partial.

## 2026-12-07 isolated development-based replay candidate

The historical replay package was copied selectively into a clean worktree at Product `development@5306c4ba8ca37f16ca5685c782811b6d0d0ed1b0`. Current candidate blobs are `tools/build_stone_backing.py` `555e0d272052e93938f95491d7db11ac382be054` and `tests/test_stone_backing.py` `b3112c5ba06990c3b1de96e64f4140820e634708`; the backing config and generation receipt are `6a4a032d1382465e6d32cfaadd6efb8a1ab26525` and `9a466d1e218e4f10358789dde84f21c2995036f6`.

The asset-specific Windows batch passed 22/22: candidate asset gates 8/8, authoring provenance 5/5, backing 1/1, cleanplate 2/2, stone surface masks 5/5, and faucet edge 1/1. The separately run VIS-002 context-pin suite passed 4/5; its CRCRLF failure is an existing Windows line-ending defect on the base and is outside this asset package. The correction from the prior dirty checkout was not included. Do not describe this candidate as a 27/27 pass.

This is local proof for a clean development-based candidate only. No exact-head hosted gate, semantic/visual approval, or runtime installation is claimed. The historical donor and report/config digest discrepancies remain unresolved; TST-002 remains partial.

### 2026-12-07 PR #914 exact-head gate evidence

At Product PR #914 head `6697f52f8552598e6798db9e434100b24cb78c2c`, the Current asset gates workflow run `47872317109` passed its `current-asset-gates` and `Historical stone replay (d324eb0)` jobs. The replay checked out immutable source commit `d324eb0bdcf56be343712946189d3007e896f901`, overlaid only the candidate builder and three replay test files, and passed all 10 tests. Its receipt was retained as artifact `16083945912` (`sha256:157f2df4b939b7f29a338f77900961cfca0efed5b3d7092359a5e570f7c13e8a`). The exact-head Development test-impact plan run `47872317093` also passed.

This replaces the stale local replay receipt as evidence for the current candidate overlay. Current asset checks and historical replay remain separate; the historical report/config digest discrepancy is unresolved, candidates remain `REVIEW/PENDING`, `semanticApproval` remains `PENDING`, and `runtimeInstalled=false`. No asset approval or publication follows from these tests.
