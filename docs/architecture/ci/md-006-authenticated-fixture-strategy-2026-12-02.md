# MD-006 — Authenticated fixture strategy crosswalk (2026-12-02)

## Scope and exact refs

This document reconciles the v0.9 MD-006 requirement against the Product access tests and the recorded non-production preview path.

- Product `main`: `7ed8afca55270793ba2e1efc1e29226c86624706` (unchanged).
- Product `development` at start: `e03ea4cede0bb8e9b0a55d035c4ca1d262bb5c09`.
- Design System plan: `main@9613116b85c6db560659bc3c396c3e6c0ac7a76c`, plan blob `59bb530b14172eb9772b9f89bb62272173f4381c`.

The source files below were fetched directly from Product `development` at the exact start ref. This is a source/strategy reconciliation, not a claim that all of these tests ran on that ref.

## Journey classification

| Journey and risk | Reproducible application test path | What it establishes | Real provider boundary |
|---|---|---|---|
| Admin configuration and bootstrap | `tests/ci/access-surface-boundaries.test.mjs`: “administrative configuration and bootstrap require admin before protected reads” | Injected Identity and storage prove anonymous requests receive 401, Buyer requests receive 403, and protected reads follow authorization. | Does not establish Netlify Identity cookies, hosted Edge/Function composition, or Blob persistence. |
| Role grants and log hygiene | Same file: “grant administration enforces roles before storage and does not log email or bearer tokens” | Synthetic Admin/Staff/Buyer actors and injected storage exercise allowed/denied roles and sensitive-log exclusions. | Provider grant issuance and real user sessions remain hosted-only. |
| Temporary access session | Same file: “temporary-session handlers enforce origin, expiry, logout revocation and internal secret” | Local synthetic session store exercises origin, expiry, revocation, cookie clearing and failure behavior. | Does not validate a deployed session store or provider cookie lifecycle. |
| Private route and public Viewer boundary | Same file: “private route gate distinguishes admin, staff, buyer, temporary session and public Viewer” | Synthetic actors and session fixtures assert denial/allowance by route while keeping public Viewer outside the private boundary. | No privilege broadening or anonymous-boundary change is required to run the suite. |
| Private menu under asynchronous session results | Same file: “private menu renders authoritative roles and ignores stale asynchronous session results” | Fake DOM and deferred promises cover authorized role display and stale-result handling. | Not a real browser login or provider test. |
| One-time invitation token handling | `tests/access-session-browser.cjs` | Local HTTP + Playwright verifies token removal before interaction, no token in rendered text/fields, and same-origin redemption. | Uses a synthetic token; it is not an invitation-provider integration test. |
| Admin publication and Buyer/Viewer readback | Dedicated tests use local in-memory V5/Identity fixtures for repeatable UI/API regression. | Validates the application contract and UI persistence behavior under controlled responses. | A designated non-production Deploy Preview is required for actual Identity/Blob and deployed consumer composition. |

## Sources and execution boundaries

At the exact Product development ref above, the following current source blobs were independently read:

- `tests/ci/access-surface-boundaries.test.mjs`: `d8782ba0c86abca1ec31f0678372a97568796076`.
- `tests/access-session-browser.cjs`: `8a21266c608fa2d632309e645910e47a77c12e08`.
- `.github/workflows/development-access-dto-boundary.yml`: `cff0671b7b50083ecd9be8d24c763dc8ede83d59`.
- `tests/ci/config-target-preflight.cjs`: `4434d10560046bcb8399b140f11bb679ddead686`.

The offline access workflow runs syntax checks, authorization/role-policy contracts, Buyer publication projection, and the synthetic token-free browser test. No credentials or network identity are needed. The Configurator preflight has distinct errors for missing/invalid target, 401/403, route mismatch, HTTP failure, access-confirmation redirect and unverified bootstrap; those are preconditions, not product assertions.

The recorded hosted path is PR #634's non-production Deploy Preview only: source head `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`, deploy `6b0cdf6fdb1c1999eb5bd562`. The prior evidence records authenticated Admin V5 readback, Viewer ON/OFF behavior and a headerless 0.1 projection without prices. The preview fixture was deploy-scoped and synthetic; its final price-publication flag was restored OFF. This evidence applies only to that exact preview and source head. It is not evidence for current development, main, Production, or a raw hosted 0.2 response body.

## Strategy and remaining boundary

1. Keep domain, role, denial, redirect, token-handling and navigation regression tests offline with synthetic Identity/session/Blob fixtures. Keep anonymous 401/403 and same-origin behavior explicit.
2. Reserve real-provider checks for an authorized non-production Deploy Preview with an exact PR/source/deploy marker, synthetic data and a dedicated test account. Read back the state after each allowed write and restore safe defaults.
3. Never put credentials in CI, use Production as a test fixture, seed production data, or relax product authorization to make a test pass.
4. Treat auth/bootstrap failures as precondition failures and product assertions separately. Do not interpret a local fixture pass as hosted proof.
5. A current-development hosted verification remains outstanding. The PR #634 evidence is retained as historical exact-preview evidence; it must not be relabeled as current.

## MD-006 disposition

- **Reconciled:** journey classes, local-vs-hosted boundary, denied/allowed path coverage, and the non-production safety constraints are mapped.
- **Partial:** current development has a reproducible offline path, but no exact-current-development hosted preview proof is attached. The prior hosted proof remains exact to PR #634.
- **Not claimed:** complete TST-002 assertion inventory, current hosted Identity/Blob validation, Production behavior, or publication approval.

MD-006 stays **partial** until the authorized hosted path is exercised on an exact current-development preview and the remaining protected journeys are reconciled against their actual consumers. No application permissions or runtime behavior are changed by this strategy record.
