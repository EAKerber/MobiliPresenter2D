# TST-002 / TST-004 crosswalk slice — temporary Buyer grant lifecycle — 2026-12-02

## Scope and evidence limits

This slice composes the local grant-redemption, temporary-session, and protected Buyer-read contract through the actual Netlify function handler source with synthetic injected dependencies. It is one bounded lifecycle row, not the full TST-002 assertion matrix and not a hosted Identity/Blob test.

Exact integrated Product ref: `development@6f49170d8e3d762a2df3503f62083f50c62d4a72`. Product `main` was not changed by this PR.

## Exact source and workflow path

| Role | Path | Blob at integrated development |
|---|---|---|
| Composed lifecycle test | `tests/access-buyer-grant-lifecycle.test.mjs` | `5526acc7627edf93194dd6dbf0a23b78a2b82f80` |
| Workflow and path filters | `.github/workflows/buyer-configuration-boundary.yml` | `861b7b106450f25d0df49e92ae2ab93711d86a71` |
| Redemption handler | `netlify/functions/access-redeem.mjs` | `5154209a07d30c6daecf71ef286ae3a102c5c0c4` (source unchanged by this PR) |
| Session status handler | `netlify/functions/access-session-status.mjs` | `d272bcf01648362e39e5564240e991220d9e9ac9` (source unchanged by this PR) |
| Protected Buyer handler | `netlify/functions/buyer-configuration.mjs` | `aaace7bc2187aca4b1c484962f239ae00b20de80` (source unchanged by this PR) |

The workflow explicitly watches the new test and both access handlers for `pull_request` and `push` to `main` and `development`. The command is `node --test tests/access-buyer-grant-lifecycle.test.mjs`, in the `configuration-boundaries` job under “Verify composed temporary Buyer grant lifecycle”. Changing the workflow itself also matches its declared path filter.

## Assertion → contract → risk → consumer

| Assertion | Contract | Risk controlled | Consumer / path | Fixture and negative boundary |
|---|---|---|---|---|
| ACCESS-REDEEM-01 | A valid, unredeemed synthetic grant produces a temporary session cookie | A bearer link fails to establish a usable session, or can be replayed | `POST /api/access/redeem` | Actual handler with in-memory grant/session adapter; replay is rejected |
| ACCESS-SESSION-01 | The cookie emitted by redemption resolves through the session-status handler | Cookie and status lookup diverge | `POST /api/access/session` | Same synthetic session map and actual cookie parsing/status handler |
| BUYER-SESSION-01 | The same redeemed session authorizes a Buyer read of the projected published payload | A valid Buyer cannot complete the consumer path, or receives administrative data | `GET /api/buyer-configuration` | Actual Buyer handler, authenticated non-internal Buyer actor, in-memory published V5 and deploy-store adapter; DTO allowlist and no-store asserted |
| ACCESS-DENY-01 | No-cookie Buyer is denied before preview storage opens | Anonymous configuration disclosure | `GET /api/buyer-configuration` | 401 and zero preview opens/reads |
| ACCESS-DENY-02 | Expired or revoked sessions cannot read published configuration | Stale or revoked session remains usable | Same Buyer endpoint | 403 and no additional published read |
| ACCESS-STORE-01 | Redemption-store failure returns 503 without a session cookie | Storage outage creates a false successful login or session | `POST /api/access/redeem` | Injected store throws before grant mutation; no Set-Cookie |
| ACCESS-STORE-02 | Session lookup failure returns 503 and Buyer read stops before Blob | Storage outage is treated as access or opens protected configuration | `POST /api/access/session` and `GET /api/buyer-configuration` | Same injected lookup throws; status is 503; no new deploy-store open or published read |

## Execution evidence

- PR #823 exact head `cd21b076b4d2a590873c94fd77e8d7b9bf29e302`): configuration authorization workflow run #46972780864 passed, including the composed lifecycle test; advisory plan and inventory run #46972780563 passed.
- Post-merge `development@6f49170d8e3d762a2df3503f62083f50c62d4a72`: configuration authorization run #46972962823 passed, including the composed lifecycle test; advisory plan and inventory run #46972962870 passed.
- PR Deploy Preview #823 was READY on exact PR head `cd21b076b4d2a590873c94fd77e8d7b9bf29e302`. It was not used to perform an authenticated grant or Buyer read.
- PR #825 exact head `46c3ec485676e77a8f1f894fa62a19bfc33d5763`: configuration-boundaries run #46975429637 and advisory plan/inventory run #46975429926 passed. The composed lifecycle step passed. After squash merge, configuration-boundaries run #46975579319 passed on `development@2c5c10d15acdbe3342701f621d29b2f71721d49f`.

## Limits and continuation

The grant/session adapter and published V5 are in-memory. This proves local handler wiring, cookie/session contract, replay/expiry/revocation boundaries, fail-closed storage outage behavior, and denial-before-read in the fixture. It does not prove Postgres transaction atomicity, real Netlify Identity, real Netlify Blobs, hosted grant issuance/redemption, or a hosted positive Buyer session. No production or main write occurred.

TST-002 remains partial: extend the assertion→contract→risk inventory and keep hosted positive Buyer authorization as a distinct unresolved criterion. TST-004 remains partial: this exact path→workflow→job→command row is proven, while the unexplained Actions event/check discrepancy for #806/#807; PR #808 had both plan and inventory pass on run #46938151911, while its post-merge push run #46935409615 skipped plan by design and the broader critical-contract matrix remain open.
