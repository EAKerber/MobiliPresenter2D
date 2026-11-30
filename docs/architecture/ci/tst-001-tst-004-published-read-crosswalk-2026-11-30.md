# TST-001 / TST-004 — published V3/V5 read assertion crosswalk

**Captured:** 2026-11-30T00:02:42Z  
**Product refs:** main `19f6e2f6a257767af4833988950d3b04b8542f6a`; development `62676f778509f1efa3240e58788b80ffe2658537`  
**Branch count at capture:** 5, before creating this documentation branch.  
**Scope:** The development published-configuration assertion script and its Buyer boundary workflow invocation. This does not establish hosted Netlify Blob behavior.

## Exact development source pins

| File | Blob |
|---|---|
| `app/tools/test-published-configuration.js` | `732fb080a925ebb18af6bf605ef7d87ebbf8baf6` |
| `app/core/published-configuration.js` | `7b5d13dfb43983a0efa622c1ad4a4531820a8ad0` |
| `.github/workflows/buyer-configuration-boundary.yml` | `ed4917c6054c97ac705899f4ef5b503b698d73e7` |

## Assertion ownership

The script creates V3 and upgraded V5 records and supplies a stub store. Its assertions cover:

- Strong-consistency raw reads of the `published` key; ETag retention and missing, malformed JSON, and invalid metadata results.
- Independent V3/V5 schema recognition, normalization and preservation of the exact raw value.
- Public projection uses the Viewer’s visibility state rather than Configurator visibility, excludes the Configurator `entities` field and preserves nominal module dimensions.
- Unsupported stored schema, invalid V3 and invalid V5 fail closed.
- Endpoint source dispatches by stored schema, refuses a legacy-write downgrade over stored V5, and uses the ETag-backed raw reader.

This is read/inspection and public-projection behavior. It complements the normal-save CAS/readback and endpoint-safety authorization/store-routing commands in the same workflow; it does not subsume them.

## Trigger and command reachability

The workflow explicitly lists `app/tools/test-published-configuration.js` in both its PR and push path filters, alongside `app/core/**`, `app/data/**`, Buyer/config endpoint sources and related fixtures. Its PR trigger targets `main` and `development`; its push trigger targets both branches. The job invokes the command directly as `node app/tools/test-published-configuration.js`.

No exact post-#653 Actions run or uploaded artifact for this command was inspected in this slice. The source crosswalk verifies the declared assertions and trigger reachability only. It does not claim all callers have been enumerated, nor does it prove Netlify Blob consistency/ETag behavior or complete rendered Viewer correctness. No local tests were run.

## Disposition

- Preserve this command and its current invocation.
- TST-001 and TST-004 remain partial; continue the remaining assertion-to-contract-to-consumer and workflow-condition mapping.
