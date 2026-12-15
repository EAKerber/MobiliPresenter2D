# Evidence storage maintenance — hosted migration (phase 1)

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
2. The `evidence-maintenance` environment must restrict deployments to `main`,
   require the owner as reviewer and disallow administrative bypass. Store the
   dedicated rclone remote configuration as the environment-only
   `RCLONE_CONFIG` secret. Never commit or paste its value. A one-minute wait
   timer is acceptable. The remote `m2d-evidence:` must point to the dedicated
   account. The runner resolves the existing folder by configured root or exact
   folder name and verifies the historical sentinel hash before archive access.
3. After review and integration into `main`, select **Evidence storage
   maintenance** in Actions, Run workflow, branch `main`, mode `survey` for
   a read-only proof of hydration and inventory. Approve only the expected job
   and reviewed commit. Then use `pilot` (up to five ZIPs and 100 MB of source)
   and review the `published_verified` event. Use `migrate` only after pilot
   success. Each job can process up to four batches of 450 ZIPs / 1.5 GB source
   each, subject to rate and time limits; it does not automatically enqueue
   another run. Resume by starting a new run; existing manifests are skipped.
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
  unattended deletion. The local V3.2.4 cleanup remains separate until a second
  review implements hosted cleanup with frozen plans, historical evidence
  anchors, durable mutation journal, independent review and action guards.
  The three stale runs are not modified by this phase. The Design System is
  not migrated in this phase because its storage is negligible.
