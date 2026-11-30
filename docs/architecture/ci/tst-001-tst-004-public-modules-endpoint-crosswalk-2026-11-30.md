# TST-001 / TST-004 — public modules endpoint assertion crosswalk

**Captured:** 2026-11-30T00:09:41Z  
**Product refs:** main `19f6e2f6a257767af4833988950d3b04b8542f6a`; development `20a83c7c7a3745d9a8a7769dcb6fa95e3f05d037`  
**Development tree:** `7ad5b20cd8bcc883a24a84c1a2883978139a7f31`  
**Branch count at capture:** 5, before creating this documentation branch.  
**Scope:** One public-modules endpoint command, its adjacent projection/wire contracts, and its workflow triggers. This does not prove hosted provider behavior.

## Exact development source pins

| File | Blob |
|---|---|
| `app/tools/test-public-modules-endpoint.js` | `6c6c05cf4256a9871c1d613a4e6aae592a190cdc` |
| `app/core/public-module-projection.js` | `fff325e9699f806f0e4d599b05374aa7c3d2c43f` |
| `tests/public-module-projection.test.cjs` | `6a8faec2f00e0d7cd26084a1927fb6a5d9c660c3` |
| `tests/ci/viewer-price-wire-contract.test.cjs` | `38f327c1d1c9431158c8f11d4b9476a9d45c295b` |
| `tests/viewer-base-price-publication.test.cjs` | `72359965aeeed41e263328b359645982ccfcae86` |
| `.github/workflows/viewer-base-price-contract-gate.yml` | `150ab1df45360af81ef05b6418422290d2d1692a` |

## Endpoint assertion ownership

The script exercises the public endpoint against in-memory production and deploy-preview store stubs. It checks:

- Non-GET rejection and unsupported-query rejection before either store is opened.
- Production uses the primary published store, returns the public DTO with security/cache headers, exposes only the expected top-level fields, and never writes or deletes.
- A preview uses its deploy-scoped store. If its publication is absent, it fetches only the primary public endpoint; it does not read the production private Blob. The request is GET-only and rejects redirects.
- Forged upstream public DTOs, including private fields and a priced schema, fail closed.
- API version negotiation alone never enables price output; only the persisted V5 publication flag permits the priced schema.
- A valid deploy-scoped V5 publication takes precedence; invalid, unsupported or unreadable preview state returns unavailable and causes no writes.

## Overlap and distinct boundaries

Some DTO allowlist, schema, price-flag and projection assertions overlap with `tests/public-module-projection.test.cjs`, the Viewer wire contract, and the publication contract. These are complementary unit seams: the endpoint script owns HTTP behavior, context-specific store routing, public fallback, and fail-closed handling of a forged primary response. Do not count the overlapping field/price assertions twice as independent guarantees, and do not classify the endpoint script as wholly redundant.

## Trigger reachability and command order

The workflow targets PRs to `main` and `development`, pushes to both branches, and manual dispatch. It explicitly watches the endpoint helper, public projection core, related Admin/Viewer sources, public-modules function and contract tests. The endpoint command is the fourth command in a single shell chain after V5 administration, normal-save, and endpoint-safety commands; it runs only if all three previous commands succeed.

This source crosswalk does not establish an exact post-#654 run/artifact for the endpoint command or exhaustive caller/required-check closure. It does not prove live Netlify Blob isolation, production data behavior, or fully rendered Viewer correctness. No local tests were run.

## Disposition

- Preserve the endpoint command and its current position in the chain.
- TST-001 and TST-004 remain partial; continue remaining assertion-to-contract-to-consumer and workflow-condition mapping.
