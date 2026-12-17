# Evidence storage maintenance — bounded autonomous migration

This manual workflow recovers the existing private V0.3 deduplicated archive,
checks the exact source ZIP SHA-256 and size, and publishes immutable packs and
manifests to the existing Drive. It does not delete GitHub artifacts, modify
product code, generate previews, or upload Actions artifacts. The source
format and archive paths are compatible with the local migrator V0.3. The
only change to the reused library is runtime resolution and enforcement of the
private folder ID (instead of committing a private locator); existing archive
compatibility tests are retained. The original ZIP envelope is
not preserved; member names and bytes are preserved.

## Run

1. Keep local archive writers stopped. Pause product workers/producer activity
   during the closure campaign. GitHub concurrency serializes hosted writers
   but cannot exclude an independent local writer.
2. The `evidence-migration` environment must restrict deployments to `main`,
   with no required reviewers or wait timer. Store the dedicated rclone remote
   configuration as the environment-only `RCLONE_CONFIG` secret. Never commit
   or paste its value. Keep the separate `evidence-maintenance` environment
   protected by the owner's review, main-only branch policy and no admin bypass
   for future deletion operations. The remote `m2d-evidence:` must point to the dedicated
   account. The runner resolves the existing folder by configured root or exact
   folder name and verifies the historical sentinel hash before archive access.
3. After review and integration into `main`, select **Evidence storage
   maintenance** in Actions, Run workflow, branch `main`, mode `survey` for
   a read-only proof of hydration and inventory. Confirm the reviewed commit
   before dispatch. Then use `pilot` (up to five ZIPs and 100 MB of source)
   and review the `published_verified` event. Use `migrate` only after pilot
   success. Each job can process up to four batches of 450 ZIPs / 1.5 GB source
   each. With `auto_continue=true` (default), a successful invocation with
   verified publication progress and remaining eligible candidates dispatches
   the next run automatically, up to eight total runs by default. Set
   `remaining_runs` to 1–8, leave `campaign_sha` empty at the start. The next
   run pins the exact main SHA and decrements the budget. Dispatch inputs are
   encoded as strings, including the bounded choice counter and boolean flag;
   the actual jq payload is tested in CI (the earlier JSON number was rejected
   with HTTP 422 after four successful batches). No auto-continuation
   on failure, no progress, no fitting candidates, a rerun, or an exhausted
   budget. Existing manifests are skipped. A main change stops the campaign.
   Do not manually dispatch competing campaigns; cancel any queued successor
   as well as the running workflow if stopping manually.
4. A reproducible shortfall after two identical full scans is explicitly
   reported as `complete: false`. No missing ID is fabricated. Unsupported
   identities or ZIPs remain untouched; coverage is not claimed for these.
5. Public logs expose aggregate counts, never the Drive config, signed ZIP
   URLs, archive contents, or private receipts. Readback uses batches, full
   pack SHA-256 and member verification. Each successful batch writes a private
   immutable receipt at `maintenance-v1/runs/<run>-<attempt>/batch-<n>.json`
   beside (not inside) `archive-v1`. A receipt is independently read back by
   hash. These receipts authorize no DELETE. New source proof is explicitly
   separated from hydrated historical manifests. Preserve the local original
   publication receipts and cleanup journals; do not infer deletion permission
   for an old manifest from hydration alone. If interrupted between publication
   and receipt, a subsequent cleanup audit must reconcile that source explicitly.

## Limits and scope

- Hosted token: read-only `actions`/`contents`; reserve 20% of actual primary
  rate limit (normally 1,000 requests/h per repository), <=720 GET/min, serial
  REST calls, at most four parallel signed storage reads. Rate/permission
  errors stop; no blind retry. Only read-only requests may reconnect.
- Job hard limit 288 minutes (80% of six hours); stop starting ingestion after
  255 minutes, allowing 33 minutes for checkpoint. In-flight I/O can still
  overrun the reserve; prior published batches remain durable. Drive quota cap
  10 GB account-wide; no remote delete, overwrite, move or sync.
- No secret or migration on PR; CI runs only offline tests. No schedule or
  unattended deletion. The migration job has read-only Actions permission.
  A separate successor-dispatch job has Actions write permission (required by
  GitHub for dispatch), no checkout or Drive secret, and only invokes the
  fixed workflow dispatch endpoint after a quota and main-SHA check. This
  permission is broader than dispatch at the platform level; the job itself
  contains no deletion commands. All campaign runs share workflow concurrency. The local V3.2.4 cleanup remains separate until a second
  review implements hosted cleanup with frozen plans, historical evidence
  anchors, durable mutation journal, independent review and action guards.
  The three stale runs are not modified by this phase. The Design System is
  not migrated in this phase because its storage is negligible.

## Remote cleanup review (phase 2A)

The separate **Evidence cleanup review (read-only)** workflow automatically
runs on a scoped main promotion of its implementation and can be dispatched
manually. No Actions write permission, no deletion, no evidence upload to
GitHub. It shares the migration single-writer concurrency group and uses the
same verified dedicated Drive. It hydrates and checks the archive, requires
complete inventory, and scans all live branch trees and discussions in both
public repositories, protecting current heads/open PRs, seven-day evidence,
nonconventional names, unclear/operational references and the known stalled
incident. The three stalled run exceptions are rechecked; its own run is
excluded. The exact observed hosted migration receipts are reconciled to the
manifest hashes; digest aliases require the same original digest, byte count
and exact member map. Older manifests without source proof are held. The
review identifies a conservative candidate diff, ordered by bytes. It does
not yet authorize deletion: per-run status checks, review of external
consumers, fresh readback and a protected apply stage remain mandatory.

The full private plan, including held IDs and reference fingerprints, is
published immutably at `maintenance-v1/cleanup-plans/<run>-<attempt>-<sha256>.json`
and read back by SHA-256. Public logs contain aggregate counts/bytes and the
plan digest. The review does not itself mutate branches, artifacts or Drive
archive files. Keep all writers and producers paused. Do not treat the
estimated candidate volume as released storage. No automatic deletion.

Newly generated unarchived artifacts are explicitly held, never candidates. A complete live inventory and supported identities are still required. Aggregate stage diagnostics distinguish reference, quiet, inventory, coverage and final guard failures without exposing private evidence.

The cleanup review first checks the live inventory before hydrating the Drive archive.
A short listing is cross-checked twice with a different page size. Only a stable,
complete alternate listing that contains the primary records unchanged can recover
the preflight. A persistent discrepancy stops the review without publishing a plan.
The final guard also rechecks the inventory and stops if it changed. Diagnostics
contain aggregate counts only. No deletion is authorized by this workflow.

## Pinned cleanup application

The separate apply workflow is restricted to the explicitly approved plan
`49951891457-1-853452612aa71fa99e88d30869c761f9793d981f7fb16d1cdc9eaa66157b36e1`.
It starts only when the workflow is first added to main or by a pinned
continuation. Pull requests run offline tests only. A pilot confirms one
deletion and its journal before continuing in bounded batches.

Each candidate is checked against the current identity, completed automatic
run, current references and branch state. The original ZIP is copied to the
dedicated private Drive and read back by SHA-256 before deletion. This adds
up to the candidate ZIP volume to Drive usage. The immutable intent and
confirmed result are stored under `maintenance-v1/cleanup-apply/` and the
originals under `maintenance-v1/original-zips/`. GitHub artifact IDs and URLs
cannot be restored by uploading a ZIP again.

The workflow stops on changed state, quota, uncertain mutation outcomes or
failed verification. A lost response may leave an intent without a confirmed
result. Reconcile that journal before restarting; never assume the deletion
failed. Continuations pin the main SHA and have a maximum of 64 runs.
Direct references in tracked binary files are also held. External consumers
and references hidden inside compressed or encoded data remain a limitation
of the scan.
