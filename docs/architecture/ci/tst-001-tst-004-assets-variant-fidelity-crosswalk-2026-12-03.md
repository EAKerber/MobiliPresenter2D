# TST-001 / TST-004 — asset and variant gate crosswalk

Captured 2026-12-03 from Product main@03245cd333ec74a261bdc234dc3af2113514a559 and development@a58496b3372d2be0553392dd17a3ce5eadd48c76. This crosswalk maps current workflow triggers and assertions; it does not infer completion of the broader IDs.

## Trigger and assertion map

| Workflow | Reachability | Work performed | Distinct proof |
|---|---|---|---|
| `.github/workflows/candidate-assets.yml` | `pull_request` for any base; `push` on `main`; manual dispatch. Paths cover `app/**` (excluding the two unrelated V5 helper scripts), `review-assets/**`, variant/debt references, validation tools/tests and the workflow. Current blobs: main `60ae499590e1c45988c68b8d4bc0963ebe22ac34`, development `23c1f7573d00ad1c5cb2890482a8a43b6899162f`. | Candidate contract unit tests; mask semantics and exposed-side pixel checks; manifest derivation and rendering; approved stone, faucet and range runtime checks; candidate intake and authoring provenance. | Domain assertions for approved runtime pixels, quarantine/intake metadata, provenance, mask semantics and exposed-side pixels. Produces the combined review artifact. |
| `.github/workflows/variant-fidelity.yml` | `pull_request` for any base; `push` on `main`; manual dispatch. Paths cover app changes except the two V5 helper scripts, variant/debt references, manifest/render tools, workflow and its review document. Current blobs: main `d7904092e49a6b0c6ce87a069f0aa9886a368c9a`, development `33fa8ba638c32fbc5094360d89d71413376865db`. | Derives the Scene2D visibility manifest, renders the cases, prints the fidelity summary and uploads a focused review artifact. | A compact, independently downloadable visual review set; it does not run the candidate-specific material, intake, provenance or mask assertions. |

## Proven overlap and current disposition

When their path filters intersect, both workflows execute the same two commands: `node tools/variant_fidelity_manifest.js --cases reference/variant-cases.json` and `python tools/render_variant_fidelity.py --manifest ...`. They write separate output directories and upload separate artifacts. This is genuine repeated rendering, not evidence that the rest of either workflow is redundant.

The latest exact development workflow readback is PR #562, head `a8b1240c81c218c06ae2af47b5633993ccccca38`: its workflow blobs match current development. Both gates succeeded: Current asset gates run `46085244975` uploaded artifact `15238283419` (49,335,991 bytes; SHA-256 `fda88871bf53e3de011c6e4d589bc79da831b88c643490bb582e973aa16d1e68`); Current variant fidelity run `46085245041` uploaded artifact `15238588855` (8,167,171 bytes; SHA-256 `2a40041377cca3cc38ec3bf145ce7de3973b732cf7e4979dd441fe59bf0bcea5`). The current development HEAD did not change asset/variant inputs, so no new run is expected for `a58496b`; this is absence by path selection, not a failure.

For main, candidate-assets current blob was exercised successfully by PR #638 / run `46306684901`; variant-fidelity current blob was exercised by PR #507 / run `45862127833`. These establish workflow-specific reachability and execution, not universal validation of every future tree.

Disposition: retain both workflows and all their unique assertions. The repeated manifest/render step is the only proven overlap. Keep it as a bounded optimization candidate until review confirms the large combined artifact is needed only by candidate gates and that the focused variant artifact has no independent consumer. No workflow or assertion is removed in this slice.

## Semantic contrast exact-head readback

PR #864 added the missing development-targeted `pull_request` event and closed the input path filter. Its exact head run `47044341718` passed the `audit` job. Logs report 36 scenarios, 48 approved checks, 424 pass, 0 candidate, 32 unverified and 0 missing. Artifact `15689282470` was uploaded with digest `sha256:7e5727982f9a6a805e836f7b09637d5fd3daf968c000362c3a5b6c9e4b18110a`. The job used `PUBLIC_AUDIT_SOURCE_SHA=9b067fa0f1558042a97cd6e31955687e054e3583`; the report code hashes the running test and context mapping, whose merged development blobs are `af032a7a6b7ff993dee95c4c6283b6e2e31c0cca` and `e8f42f76e2732cbcf3e9a68d1dc8f82ea79dd73d`. The merged development tree `d018a3e0e5e86d14865d33a2318f21d53746df72` equals the candidate tree, so the exact PR run applies to the integrated source. The 32 unverified observations remain limits; this scoped computed-style audit is not complete WCAG or human visual approval.

The contrast status is now emitted on an exact development PR. This does not resolve the prior #806/#807 check-publication mismatch, prove repository required-check policy, or make any of TST-001/TST-004/TST-005 complete.