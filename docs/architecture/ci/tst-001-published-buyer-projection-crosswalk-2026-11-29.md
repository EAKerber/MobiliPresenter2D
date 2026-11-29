# TST-001 / TST-004 — buyer projection helper crosswalk

**Captured:** 2026-11-29T23:47:25Z  
**Product refs:** main `19f6e2f6a257767af4833988950d3b04b8542f6a`; development `8acef542a61b4a2ca278b06edee4f0e2d7d8cfaa`  
**Branch count at capture:** 5, before creating this documentation branch.  
**Scope:** One shared projection helper, its call sites, and exact workflow triggers. This does not complete the remaining command families in TST-001/TST-004.

## Exact source pins

| Ref | File | Blob |
|---|---|---|
| main | `app/tools/test-published-buyer-projection.js` | `0789d415f59274b4127a5d5ba11a0110111b4a5f` |
| development | `app/tools/test-published-buyer-projection.js` | `45cbd4250444b78f092d88b93dcec4abf7dc09f2` |
| main | `app/core/published-buyer-projection.js` | `c1f8e099f2dce29bd003577e8c0a724d7b6475fa` |
| development | `app/core/published-buyer-projection.js` | `079f0d9f575243364fb0369022d000c452a3e6ba` |
| main | `.github/workflows/buyer-configuration-boundary.yml` | `c209320c7c686f75d86f8dba5de4b6300fd3ffdb` |
| development | `.github/workflows/buyer-configuration-boundary.yml` | `ed4917c6054c97ac705899f4ef5b503b698d73e7` |
| main | `.github/workflows/development-access-dto-boundary.yml` | `ef1d190d59fee3ba9aebbeb7678ae9f7ea8d12e1` |
| development | `.github/workflows/development-access-dto-boundary.yml` | `cff0671b7b50083ecd9be8d24c763dc8ede83d59` |

## Assertion groups

The helper is a standalone Node assertion script. Current main has **41** assertion calls; development has **48**. Development adds seven checks for authored native V5 rules, dependency/event round-trip preservation, and exclusion of internal event fields.

| Group | Contract / risk covered |
|---|---|
| Legacy V3 and V5 projection | Schema versions, stage identity/order, strict source hierarchy versus buyer display projection, pricing normalization, presentation defaults and stage/item correspondence. |
| Buyer DTO and consumer | Versioned buyer payload; allowlisted top-level and display fields; no raw source, Admin revision, or Admin pricing storage; nominal dimensions survive; consumer rejects an unknown schema. |
| Typed pricing and fail-closed inputs | Valid typed amount adjustment remains semantically typed; unsupported schema, missing presentation policy, invalid component and broken hierarchy are rejected instead of regenerated from static defaults. |
| Sensitive Admin metadata | The development assertions exclude Admin notes, private asset paths, source revision, relation owner IDs and Admin-only settings, while preserving buyer-visible title and image data. |
| Authored V5 rules (development addition) | Native dependencies/events pass validation, survive projection and buyer consumption with their full semantic values, while internal event-only fields remain absent. |

## Trigger and command intersections

| Workflow | Trigger paths relevant to this helper | Commands and distinct obligations |
|---|---|---|
| Buyer configuration boundary (main/development) | PR and push to `main`/`development`; includes `app/tools/test-published-buyer-projection.js`, the broader `app/core/**` and `app/data/**`, endpoint/access files, and workflow-specific fixtures. Development additionally filters out `app/core/ui-copy.js` and includes local V5 fixture/preflight paths. | Both branches run the projection helper, endpoint-safety helper, and buyer-configuration endpoint tests. Development additionally runs published-configuration, normal-save, local server contract and config-target preflight. |
| Access and temporary-session boundary (main/development) | Push and PR to `main`/`development`, plus manual dispatch. Includes `app/core/published-buyer-projection.js`, buyer endpoint and access/session paths. It does **not** list the helper test file itself as a trigger. Development additionally lists Configurator/Theme paths. | Both branches run the same projection helper and endpoint-safety helper, alongside access-policy, access DTO/surface, authentication-recovery, session-browser and private-menu checks. The access surface test explicitly asserts that the workflow watches the projection source on push and PR. |

A change to `app/core/published-buyer-projection.js` reaches both workflows; a change only to `app/tools/test-published-buyer-projection.js` reaches the Buyer workflow directly. The repeated helper assertions are exact overlap within these two workflow runs, but the surrounding workflows protect different endpoint, DTO, access and session boundaries. That does **not** establish that either workflow or invocation is redundant.

## Disposition

- Keep both gates and all helper invocations. No removal is supported by this bounded crosswalk.
- Required-check enforcement remains **unknown**; prior protection reads did not establish the exact required check set.
- No local tests were executed in this audit. The source and workflow files were inspected; future PR gates validate the documentation/register change only.
- TST-001 and TST-004 remain **partial**. Continue with other command families and exact trigger intersections; do not infer the remaining matrix from this slice.
