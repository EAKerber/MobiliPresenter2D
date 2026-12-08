# Residual branch reconciliation — 2026-12-08

Readback baseline: Product main `9ebbf6c25c94a3b51ca00f0bc8fb91efaa790262`; development `db1e54f70b39c9970fd142702ec09af78df52d74` (PR #921 squash, exact validated tree). Design System main `65409d92f4eddb701eddcc606c3f6acd7b00e265`. This is a dated semantic reconciliation, not authorization to delete or a new operational register. All 125 plan IDs and their status axes remain unchanged.

## Product disposition proposals

| Residual ref | Exact head | Disposition / proof |
| --- | --- | --- |
| codex/css04-viewerhint-final-20261202 | 83bde82c8ed7ae5c8e513a792f58f4965e7f404b | SUPERSEDED by #785/#789; older development pin, same conclusion and contrast values. |
| codex/css04-viewerhint-complete-20261202 | 04565c8123c1e10382be738a6e1cdc273352ad04 | HISTORICAL; exact v1 report retained under historical/. Current v2 authority remains. |
| codex/dom010-preview-v5-fixture-20261129 | d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452 | SUPERSEDED by #798 and later tests; preserve exact original DAG. See 161-path analysis below. |
| codex/dom012-viewer-invalid-dto-20261207b | d22504bd02fb32c61f8a9d8a63ebccc2028bb6e1 | RECOVERED via #921; test blob 8c11650b8eb116ddb71a9087b07969a54a69daff; source docs and register evidence incorporated with current pins. Gates 47997980763/47997980774 success at d3aebfc2; squash db1e54f7 identical tree. |
| codex/md002-admin-buyer-obligation-audit-20261130 | 98de8cb46b867078b0ec65b6ef32ea9a501405cb | SUPERSEDED by later reviews; preserve old ledger/receipts in exact history, not as current authority. |
| codex/tst001-exact-ref-inventory-20261126 | 797bc7e51fe4d30d17bd5fc2fd2d8108848c26d7 | SUPERSEDED functional code; historical #521 snapshot recovered byte-for-byte. #516 was merged but #521 was not; do not claim exact merged-head proof. |
| codex/v09-buyer-authored-copy-20261207 | 44e092310a108dd94dc62b5550e215d62c849027 | EXACT SQUASH TREE: #916 merge 5fa10efdd756d5e611473327cf59142782adf007; tree f6e58af3cdeb8f63db7e9a512dca891364e45c9b. Cleanup run 47899716814 queued at readback; avoid concurrent recovery. |
| codex/v09-cumulative-closures-20261203 | 105dac59f2623d9068c30cc226d8da2dd3dea813 | MOVED after merged #898 head ccd1295b; three functional blobs identical in development (workflow, focus gate, authority test). Sole missing historical register evidence is DOM-010, whose same source SHA, gates, preview and limits are superseded by the fuller #900 closure. Archive exact moved head; not exact PR head. |

### CSS-04

Current v2 report retains the 4.5 threshold, 5.22/4.88 normal and selected contrasts, four widths and unrendered pinned/transparent footer. It adds the rejected .42 candidate and paired source/capture pins. The v1 report includes per-width observations, selected copy and distinct runner/report digests. Preserve its exact original blob `c24504022179a723ace0f1162c663f7a1f90b5c3` at [historical report](historical/css-04-viewerhint-runtime-reconciliation-v1-2026-12-02.json); no new CSS or gate claim. The first #784 candidate is superseded by #785; its 5.22/4.88, rejected .42 and hidden footer result survive.

### MD-003

All 125 original entry objects are recursively contained in the current ledger (including arrays and original source/criteria values). Differences: 37 dependency-hint rows gain normalized candidates; OPS-NET-002 gains conditional completion semantics. The old aggregate of 10 human-reviewed edges is explicitly superseded by 0 human dispositions and 10 declared structural graph edges. Do not restore the old count. Current Admin/Buyer review retains the #661 historical run and support blob lineage (4d43a62 to 5806b0b), while later Preview readbacks replace the earlier load-only observation. Current pilot uses a short per-PR receipt rather than the older standalone form; effort remains unmeasured. #819 and #897 supply subsequent adjudication and execution method. Preserve old versions via exact head retention, not duplicate procedures.

### TST-001

Three-way line-block comparison against common base 73a3d7f1ac541215cbc0a2c7ea70e40d68469341: all 9 added workflow hunks, 9 added test hunks and 27 added generator hunks occur contiguously in current files; the sole deletion-only generator hunk is absent. This is preservation evidence, not proof of every behavioral equivalence. No old code required. The original #521 candidate snapshot (28 main / 67 development workflows, 88 distinct definitions, 0 warnings) is preserved exactly at [historical snapshot](historical/tst-001-pr521-workflow-inventory-2026-11-26.json), blob efa19240784f5ec866d0dd7ca8864247b69bd636. Run 45894653957 passed on e2602338; no run claimed for the subsequent documentation commit. The execution register adds that historical observation without replacing newer inventory evidence.

### DOM-010: 161-path triage

Compared source to merge base and both current destinations: 65 changed paths match development exactly, 85 match main exactly; 11 required further inspection. This classification does not claim main/development alignment (GIT-003 is independent).

| Remaining path | Disposition |
| --- | --- |
| .github/workflows/candidate-assets.yml | Existing source trigger paths retained in both current workflows, with later stone paths inserted; old broad npm test step remains removed. |
| .github/workflows/dom010-preview-v5-fixture.yml | #798 changes target main to development; successor blob unchanged in development. |
| app/config/index.html | All 8 added source blocks survive contiguously in at least one destination; unrelated newer content stays authoritative. |
| architecture/arc13/ui-text-candidates.json | Generated inventory: all 1,035 old entries match current main by multiset of source/kind/sink/attribute/expression/value/owner/routes; sourceEntries unchanged. 62 row metadata differences and one source-file hash change are historical. Development has 1,044 entries. No generated rollback. |
| netlify.toml | #798 updates fixture comments, exact successor blob retained in development. No reactivation of old preview. |
| ops/branch-hygiene-development-retirement.json | Historical consumed series V09-ANCESTOR-RETIREMENT-20261129. Do not restore or replay; main has subsequent series. |
| scripts/ci/dom010-preview-v5-fixture.mjs | Exact approved branch/PR changes from #634 to #798 only; successor unchanged in development. |
| tests/admin-v5-save-browser.cjs | Successor and current development cover draft-only ON/OFF, full V5 payload, exact write count, persistence, fresh reload with no write, and rejection/retry. Broader current suite preserves old intent; main does not need the old fixture block restored as part of this hygiene. |
| tests/ci/dom010-preview-v5-fixture.test.mjs | #798 uses current exact target and adds preview-only plugin-scope test; successor unchanged. |
| tests/ci/viewer-price-wire-contract.test.cjs | All nonblank lines of old test survive current development; later unit cases extend it. |
| tests/ui-theme-contract.cjs | All 13 added source blocks survive contiguously in at least one destination. |

PR #634 closed unmerged with explicit successor #798; its fixture and hosted readback are preserved historically. #900 closes scoped DOM-010 under controlled evidence, not Production enablement. No runtime or main promotion required by this report.

## Hygiene handoff

All divergent or moved heads require the existing exact terminal disposition/archival mechanism, including a verified exact archive tag before leased deletion; do not use a fabricated squash proof. #916 is a distinct exact merged-head case; check queued cleanup before any recovery. Archive tags must be verified and existing rules/protection/open-PR/workflow checks must pass. This report is not an executable manifest or explicit retirement grant. No manual delete, no replay of consumed manifests.

Design System #151 recovery branch `1eccbb98bdfdc3a5ecfa0bccf842cfa810051988` is ancestral to main. Automatic cleanup run 47722372970 returned PASS/PRESERVED, deleted=false, reason EXPLICIT_BATCH_PR, readback NOT_APPLIED. This is intentional operational reuse; do not create a replacement branch just to retire it. #152 remains independent. Reuse the operational branch for a future real batch, or retire it when a net reduction is possible via the existing executor.

Effort: not measured. No new tools, runtime changes, hosted production checks, or deployment authorization.
