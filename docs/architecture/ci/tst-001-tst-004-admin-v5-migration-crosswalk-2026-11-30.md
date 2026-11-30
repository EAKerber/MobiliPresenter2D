# TST-001 / TST-004 — V5 administration migration and compatibility crosswalk

**Captured:** 2026-11-30T00:18:41Z  
**Product refs:** main `19f6e2f6a257767af4833988950d3b04b8542f6a`; development `d76728548fa1194363008493618c19001a89724a`  
**Development tree:** `1a1813c24002500eb2e8667f963f453c957f352f`  
**Design System main:** `9613116b85c6db560659bc3c396c3e6c0ac7a76c`  
**Product branches:** 5 before creating this documentation branch; #634 is the only open PR.  
**Scope:** Bounded source crosswalk for V4/V3-to-V5 convergence, lossless V5-to-V3 projection, and V5 publication preflight. This is not a broad V5 validation or hosted persistence claim.

## Exact development source pins

| File | Blob |
|---|---|
| `app/tools/test-administration-v5.js` | `698815231d22876129805ae2a2829503c07aeb8c` |
| `app/tools/v5-publication-preflight.js` | `6c3cfa55d2620f45d4a9b9f7bd12ea374dda43ca` |
| `app/core/administration-v5.js` | `fce8319c7ed56d6e0e7e525742275aa2f0e25a32` |
| `app/core/hierarchy-administration.js` | `17e37bd3ca3a86e715e579b6907b5e20a5c27a9f` |
| `app/core/pricing-contract.js` | `d16e7954e80216c4448ddc82410012d8aa889b8b` |
| `app/core/configuration.js` | `99a24b4c98bc018bdb7732513a63610800fb4ffe` |
| `app/core/flow-model.js` | `0d27cd8effda1b0d70e89f55c423fa58d067e8ed` |
| `app/data/hierarchy-defaults.js` | `c7029771a0ce289ea9f25ceddcf33d0abbaf6adb` |
| `.github/workflows/viewer-base-price-contract-gate.yml` | `150ab1df45360af81ef05b6418422290d2d1692a` |

## Distinct assertion groups

The script constructs in-memory V3 defaults, upgrades through the historical V4 hierarchy shape, and exercises these bounded contracts:

- **V4 → V5 convergence:** stage identity/order, group structure, typed pricing, and publication signature converge with the V3 → V5 candidate.
- **V5 → V3 representability:** untouched state, explicit nulls, and unrelated title/base-amount edits can project; typed finish amounts and hierarchy/component/presentation-policy changes that V3 cannot encode fail with the relevant publication-required code rather than being coerced.
- **Publication preflight:** records a digest of the exact canonical V3 source and its owners; blocks contradictory/missing finish ownership and missing Puxadores ownership; shows the already-approved isolated repair as a candidate without applying it. This is a guard/preparation contract, not evidence that the live server performed a migration.

Other assertions in this file cover V5 schema/section semantics, invalid inputs, exact readback digests/revisions, and runtime-flow normalization. They are not all mapped as independent coverage in this slice.

## Overlap and coverage accounting

The published-read crosswalk already covers V3/V5 recognition, normalization, projection, and fail-closed invalid stored records. The Buyer projection crosswalk covers some V5 normalization/component and typed-pricing behavior. The normal-save crosswalk covers validation of one valid V5 input and save failure boundaries. Those overlapping assertions are complementary seams; do not count them again as independent guarantees.

This slice adds the specific historical V4 convergence, V3 downgrade/representability boundary, and preflight ownership/repair semantics not yet named in those crosswalks. It does not close the whole test command or the whole TST-001/TST-004 family.

## Workflow reachability and execution limits

The Viewer price-contract workflow targets pull requests to `main` and `development`, pushes to both branches, and manual dispatch. Its PR and push path filters include this script and the V5/hierarchy/pricing data and core sources.

The workflow first runs publication/save tests, trigger-contract tests, and price-wire/projection tests. At line 79 it invokes this script as the first command in a four-command `&&` chain, followed by normal-save, endpoint-safety, and public-endpoint scripts. The administration command therefore runs only if the three prior workflow steps succeeded; later commands in the same chain depend on this script succeeding.

No exact Actions log was read that proves this command reached its own PASS output at the current development SHA. Required-check policy and exhaustive caller closure remain unknown. No local tests were run for this crosswalk. Source assertions do not prove browser persistence, Netlify Blob atomicity, hosted migration/readback, or human acceptance.

## Disposition

- Preserve the existing command and workflow order; do not consolidate or remove gates from overlap alone.
- TST-001 and TST-004 remain partial. Continue with exact workflow-condition/caller closure and remaining assertion-to-contract-to-consumer slices.
- Keep hosted Identity/Blob behavior and full route coverage as separate unknowns.
