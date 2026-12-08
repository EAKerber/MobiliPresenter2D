# DOM-012 crosswalk slice — public Viewer consumers — 2026-11-30

## Scope and pinned source

This is a bounded consumer slice of DOM-012 and TST-002, based on Product `development` at `59a8bda6c1931ce4ff38db7cb6f6752b79432d9d`. It checks that one validated public projection reaches the Viewer surfaces that depend on the selected module. It does not close either ID.

The relevant runtime path is:

1. `app/viewer/public-data.js` requests `/api/public-modules` with schema version 0.2 and rejects unknown schemas, malformed memberships, unauthorized price fields, and invalid dimensions rather than falling back to bundled copy.
2. `app/core/public-module-projection.js` produces the server-allowlisted 0.1/0.2 DTO. The browser gate builds its fixture through this production projection function, not a separately invented DTO.
3. `app/viewer/viewer.js` loads the DTO once, passes it to `app/viewer/scene-adapters.js`, and renders the selected module into overview, scene caption, technical views, and details.
4. `app/core/scene-component.js`, `app/core/scene-geometry.js`, `app/core/state.js`, `app/core/visibility.js`, `app/core/validation.js`, `app/core/finishes.js`, and `app/core/technical-drawings.js` supply the interactive scene and its derived technical views.

## Candidate assertion map

| Assertion | Contract and risk | Consumer / current assertion | Evidence class | Limit |
|---|---|---|---|---|
| Deep-link selection | `?module=` selects a published, visible item consistently; risk: URL selection and scene selection diverge or a hidden target becomes selected. | `tests/viewer-base-price-browser-gate.mjs`: positive module-01 deep-link plus negative deep-links for a hidden module and an ID absent from the allowlist; both safe fallbacks select visible module-02. | Exact PR #694/#696/#698 browser gates in Chromium and WebKit. | Hidden and absent-from-allowlist targets are covered by intercepted fixtures; no hosted endpoint or publication readback. |
| Overview and detail values | The validated DTO, not static fallback copy, supplies public title, dimensions, components, and requirements; risk: stale or private data appears on one surface. | Same test compares overview and detail DOM values to the DTO returned by the production `project()` function. | Exact PR #694 run #46465062459, PR #696 run #46468247402, and PR #698 run #46470535404. | Does not audit every content field or every locale/theme state. |
| Technical view | Nominal dimensions displayed in technical drawing derive from the public DTO; risk: overview updates while technical drawing silently keeps stale dimensions. | Same test checks the rendered front-view accessible label against DTO width for two selected modules. | Exact PR #694 run #46465062459, PR #696 run #46468247402, and PR #698 run #46470535404. | Covers width labels for two representative items, not every technical view/layout. |
| Scene selection continuity | Selecting another published hotspot updates the overview, dimension, details, drawing, scene caption, and selected hotspot from the same DTO. | Same test selects `module-02` after the `module-01` deep link and compares each rendered surface to that module's DTO. | Exact PR #694 run #46465062459, PR #696 run #46468247402, and PR #698 run #46470535404. | Browser route is intercepted; the test does not establish Netlify, Identity, Blob, or production publication behavior. |
| Wire and projection boundary | 0.1/0.2 versioning, price allowlist, and projection membership stay fail-closed. | Existing `tests/ci/viewer-price-wire-contract.test.cjs` and `tests/public-module-projection.test.cjs`; both remain in the same workflow. | Local unit tests and exact workflow runs #46465062459 (PR #694), #46468247402 (PR #696), and #46470535404 (PR #698). | These tests are separate from the browser-consumer assertions and should not be counted as separate product runs. |

## Gate and path ownership

The existing `viewer-base-price-contract-gate.yml` continues to run the wire, projection, and cross-engine browser checks. Its watched paths now include the Viewer scene/drawing, copy/theme, mask, and stylesheet dependencies used by the browser page. The path-filter contract test checks both `pull_request` and `push` coverage. The test also normalizes CRLF so that the workflow contract can be checked on Windows and Linux.

Local verification on the isolated candidate: Viewer price/writeback, workflow-trigger, wire, and projection suites passed 25/25; the four Admin/V5/public-endpoint checks passed; syntax and whitespace checks passed. The first exact PR candidate (`63717cee48f9613520bf866af6396267fba4abea`) failed one browser assertion because the projection omits empty `requirements`; the assertion was corrected to treat an omitted empty list as empty. PR #694 head `48d743d151bf27a3eea4405eef4a8b61c74a3d8f` passed Viewer contract run `46465062459` and impact-plan run `46465062420`; its positive consumer cases compare the production projection to Viewer surfaces and module selection. PR #696 head `5ce73e960f95949192299694a311a5a1a287c681` passed Viewer contract run `46468247402` and impact-plan run `46468247384`, adding hidden-module deep-link denial in both Chromium and WebKit. PR #698 head `02c96f9ef572644dae3d8d13159f457191dc959f` passed Viewer contract run `46470535404` and impact-plan run `46470535382`; it generalized the negative case to both a hidden module and an ID outside the allowlist. PR #698 was squash-integrated into Product `development` at `714c5e509621cf89fe56566fb5221824ed9728e5`; no separate post-merge Viewer gate is claimed. The existing 16 viewport/theme/public-price combinations remain in the same contract workflow. Hosted preview #634 now provides one authenticated Admin V5 and Viewer ON/OFF readback, recorded below; production approval/publication and other Identity/Blob boundaries remain open.

## State and exclusions

- DOM-012 is reconciled only to this public Viewer consumer slice and remains **partial**.
- TST-002 gains this assertion-to-consumer candidate and remains **partial**; it is not a complete risk-based matrix.
- Preview #634 proves authenticated Admin V5 save/readback and one Viewer ON/OFF path through deploy-scoped Blobs. The raw hosted 0.2 body, private session-grant boundary, production approval, and production publication remain unproven.
- Product `main` and Design System `main` are unchanged.


## Additional hosted price-boundary readback

On the exact Product PR #634 Deploy Preview (deploy `6b0cdf6fdb1c1999eb5bd562`, source `d8695cfc14514c9e4f4a1edd8d2134bf4fbf3452`), authenticated Admin V5 persistence was exercised with two ON/OFF save-and-readback cycles. While ON, the public Viewer rendered the base price for module 01; a no-header GET continued to return schema 0.1 with seven modules and no `basePriceCents`. After the final OFF save and reload, the Viewer showed no price. The V5 configuration ended at version 9 with publication OFF. The exact preview source routes configuration reads/writes and public reads through `getDeployStore`, while production uses `getStore`; no production state was read or written. This adds one hosted non-production consumer proof. The raw 0.2 response body was not captured, other Viewer consumers remain out of scope, and neither DOM-010 nor DOM-012 is closed.

## Candidate extension — public DTO denial boundaries (2026-12-07)

Pinned Product `development` base: `5306c4ba8ca37f16ca5685c782811b6d0d0ed1b0`. The candidate extends the existing cross-engine browser gate without changing Viewer runtime code. Four additional malformed-publication cases now use the same generic accessible failure assertion in Chromium and WebKit:

| Added DTO case | Contract risk | Expected consumer behavior |
|---|---|---|
| Schema 0.1 carrying `basePriceCents` | A schema 0.1 DTO must not carry a price field reserved for schema 0.2. | Reject the DTO, render only the generic alert, reveal no fixture sentinel, and expose no module data. |
| Unrecognized additional module field | The Viewer must enforce the public module allowlist and reject unrecognized keys. | Reject the DTO before overview, detail, or scene content appears. |
| Nominal width above 5,000 mm | Invalid source dimensions must not enter scene or technical views. | Reject the DTO with the same no-data behavior. |
| `finishId` absent from `availableFinishes` | Selected material state must be a member of the published finish set. | Reject the DTO before rendering consumer surfaces. |

The existing 503 and unknown-schema cases remain. The result expectation rises from 4 to 12 cross-engine failures (six cases per engine). Local validation on this candidate: Viewer wire, public projection and V5 save suites passed 17/17; public endpoint safety passed; browser-gate syntax passed. The local Playwright dependency install stalled in the restricted environment, so Chromium/WebKit results are **pending exact-head Actions** and are not claimed here. The existing workflow is reused and does not itself invoke Netlify. No Deploy Preview was requested for this branch. Exact candidate head `646013a119496b7f4cad1696b8a7e4064cb0a66b` passed GitHub Actions run `47764980942`: 24/24 price matrix, 2/2 public consumers, 2/2 hidden links, 2/2 unpublished links, and 12/12 public-failure cases in Chromium and WebKit. V5, endpoint safety, wire/projection checks, syntax and build also passed. Browser artifact `viewer-base-price-browser` is retained as artifact `16035871627` through 2026-12-14. The workflow was manually dispatched on the branch; no PR was opened. The evidence-update head `c819c03d04ffd8c5db45491ccf0a8288ee2d066c` also passed run `47765406275`; artifact `viewer-base-price-browser` is `16034959337` (expires 2026-12-14).

This adds a bounded assertion-to-contract slice for DOM-012 and TST-002; neither objective is closed. Hosted Identity/Blob and production behavior are outside this evidence.

## Residual branch reconciliation (2026-12-08)

The four additional browser-consumer cases were ported unchanged from the residual branch head `d22504bd02fb32c61f8a9d8a63ebccc2028bb6e1` onto `development@e399806ba249f67bfa3e0e2d82c38a1bc73dca39`. The test blob is identical to the historical manually dispatched passing head `c819c03d04ffd8c5db45491ccf0a8288ee2d066c`; the wire unit suite already covers legacy-price rejection, unknown keys, invalid finish membership and invalid dimensions, while the browser extension independently checks the actual no-data, no-sentinel UI boundary. The previous 503 and unknown-schema cases and all positive consumer assertions are retained. Historical run success is not a claim of success on the new integration candidate; require its own exact-head gate before integration. No runtime or Production change; DOM-012 and TST-002 remain partial.
