# MD-005 — Browser infrastructure crosswalk (2026-12-02)

## Scope and exact refs

This audit validates that browser tests which require the Configurator cannot silently use the public Home route, that readiness/fixture failures remain distinct from product assertions, and that browser/fixture lifecycle is bounded.

- Product `main`: `7ed8afca55270793ba2e1efc1e29226c86624706`.
- Product `development`: `3c87c824e85cb0300e99eabef3cd9f85b1058860`.
- Original repair: PR #280, integrated into Product `main` at `48f2326a07556679484c8205cfe1fb367221e0d3`.
- Reconciled exact validation head: `1ffeaa0c606bc8e9f3c6d94543526d345a798ed4`.
- Current `development` browser test/workflow source blobs were read directly and match the same files in the locally available exact PR #779 source checkout `dee4d7ba650ee09c3f67d3607f88302a9bade84f`; no one of the 17 checked browser/workflow/helper paths changed between that head and current `development`.

## Configurator suite contract

The five browser suites use an explicit target variable and shared preflight:

| Suite | Target variable | Workflow blob in current development | Test blob in current development | Gate at exact source head |
|---|---|---|---|---|
| Flow layout | `FLOW_LAYOUT_URL` | `8115e275b7e9891c5e3a2bb0ce11ee42e14d1d0f` | `4e1bbb3cb4fc4e482794d4219780be6a70781517` | run #46808042230 — PASS |
| Keyboard | `KEYBOARD_BROWSER_URL` | `733eabc6f0f8e691f1098281456ef766e8d9a792` | `2fe4773d89262354e0b0ae422d7b0c5aa4a84431` | run #46808042185 — PASS |
| Summary/pricing | `SUMMARY_PRICING_BROWSER_URL` | `7560d837e2c659301713c2566549e0299018d332` | `735fd3102bbf67b7712b3f2c91652f958314ffc8` | run #46808042231 — PASS |
| Stone | `STONE_BROWSER_URL` | `889a8475615e5407957b226a1d8c3ac4d6b0f1e4` | `2c205828b4603d87bf396e9061d26c81380ba1ac` | run #46808042277 — PASS |
| Mobile/PiP | `MOBILE_INTERACTIONS_URL` | `c228a92f067457ed8400c78716228051394fba83` | `3944a5159adc46c727245c73af0f0682c018869a` | run #46808042289 — PASS |

All five current development test files call `requireConfiguratorTarget`, navigate to that URL, call `assertConfiguratorResponse`, and wait for the expected application/bootstrap state before product assertions. The workflows resolve a local V5 fixture by default through `prepare-local-v5-browser.sh`, validate the V5/Buyer DTO and anonymous session, probe `/config/`, export a per-suite URL, and stop the local server at job end. The fixture uses code defaults in memory and does not write to hosted storage.

## Glass replay repair

PR #280 fixed the original false target: the replay had opened the Home with `file://` although the assertions required Configurator runtime state. The current replay source blob is `36ec3ee44a20bec96c6b847df36dd742557f4e3e` in both `main` and `development`.

The replay now:

- accepts only HTTP loopback `127.0.0.1` and the exact `/config/` route;
- uses an ephemeral port and a readiness record from the local defaults fixture;
- probes anonymous configuration and access-session responses, then waits for the validated-publication DOM marker;
- reports the browser version and capture state;
- distinguishes process startup, invalid readiness, failed probes, timeout, and later product assertions;
- closes Chromium and the fixture server in `finally`, with bounded SIGTERM/SIGKILL shutdown.

At reconciled head #280's five affected browser workflows passed: Mobile #44817266725, Keyboard #44817266681, Stone #44817266682, Flow #44817266704, and Summary pricing #44817266754. The Mobile artifact #14670426380 was retained with digest `sha256:d287d0669a35162cb5568f1c79edcd298b17c3e7ca067946ac5b31907a2510ee`. These are local synthetic-fixture proofs, not hosted-authentication proofs.

## Precondition diagnostics

The shared preflight emits distinct diagnostics:

- `CONFIG_TARGET_REQUIRED` and `CONFIG_TARGET_INVALID` for a missing or malformed target;
- `CONFIG_AUTH_REQUIRED` when the protected route is not authorized;
- `CONFIG_ROUTE_MISMATCH` when navigation leaves the Configurator;
- `CONFIG_HTTP_FAILURE` for an unsuccessful HTTP response;
- `CONFIG_BOOTSTRAP_UNVERIFIED` when the expected published V5 marker is absent.

The fixture independently rejects invalid V5 input as `CI_LOCAL_FIXTURE_INVALID_V5`. Test code rethrows preflight errors before treating later failures as product assertions. The source contract and its negative route/HTTP/auth cases are covered by `tests/ci/config-target-preflight.test.cjs` (current main/development blob `98b21e7dc944dad27fc880feb42178717007b8a5`).

## Limits and disposition

MD-005 is complete for the browser target, readiness, fixture, diagnostics, and teardown criteria. The five current development gates passed at a source head whose 17 relevant workflow/test/helper blobs equal the current development readback. PR #280 also validated the original repair on its reconciled exact head and is integrated into main.

This closes only test-harness reliability. The local fixture does not establish hosted Netlify Identity/Blob behavior, production state, or a protected-preview session; those remain separate MD-006 and hosted-evidence obligations. This test-only infrastructure audit has no product visual approval or publication step.
