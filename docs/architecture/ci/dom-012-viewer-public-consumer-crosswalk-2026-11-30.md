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
| Deep-link selection | `?module=` selects a published, visible item consistently; risk: URL selection and scene selection diverge or select an unpublished module. | `tests/viewer-base-price-browser-gate.mjs`: overview title, dimension, selected-scene caption, and hotspot `aria-pressed` agree for `module-01`. | Local browser candidate; Chromium and WebKit required in CI. | Covers one published, visible target only; hidden/unpublished deep-link rejection is not tested. In-memory route; no hosted endpoint or publication readback. |
| Overview and detail values | The validated DTO, not static fallback copy, supplies public title, dimensions, components, and requirements; risk: stale or private data appears on one surface. | Same test compares overview and detail DOM values to the DTO returned by the production `project()` function. | Local browser candidate. | Does not audit every content field or every locale/theme state. |
| Technical view | Nominal dimensions displayed in technical drawing derive from the public DTO; risk: overview updates while technical drawing silently keeps stale dimensions. | Same test checks the rendered front-view accessible label against DTO width for two selected modules. | Local browser candidate. | Covers width labels for two representative items, not every technical view/layout. |
| Scene selection continuity | Selecting another published hotspot updates the overview, dimension, details, drawing, scene caption, and selected hotspot from the same DTO. | Same test selects `module-02` after the `module-01` deep link and compares each rendered surface to that module's DTO. | Local browser candidate. | Browser route is intercepted; the test does not establish Netlify, Identity, Blob, or production publication behavior. |
| Wire and projection boundary | 0.1/0.2 versioning, price allowlist, and projection membership stay fail-closed. | Existing `tests/ci/viewer-price-wire-contract.test.cjs` and `tests/public-module-projection.test.cjs`; both remain in the same workflow. | Local unit tests; workflow CI pending for this candidate. | These tests are separate from the browser-consumer assertions and should not be counted as separate product runs. |

## Gate and path ownership

The existing `viewer-base-price-contract-gate.yml` continues to run the wire, projection, and cross-engine browser checks. Its watched paths now include the Viewer scene/drawing, copy/theme, mask, and stylesheet dependencies used by the browser page. The path-filter contract test checks both `pull_request` and `push` coverage. The test also normalizes CRLF so that the workflow contract can be checked on Windows and Linux.

Local verification on the isolated candidate: Viewer price/writeback, workflow-trigger, wire, and projection suites passed 25/25; the four Admin/V5/public-endpoint checks passed; syntax and whitespace checks passed. The first exact PR candidate (`63717cee48f9613520bf866af6396267fba4abea`) failed one browser assertion because the projection omits empty `requirements`; the assertion was corrected to treat an omitted empty list as empty. Final PR head `48d743d151bf27a3eea4405eef4a8b61c74a3d8f` passed the Viewer contract workflow run `46465062459` and impact-plan run `46465062420`. After squash integration, Product `development` at `50fcbab6cf1ee39d1608f407620ea031eb81a487` passed the Viewer contract run `46465431735` and impact-plan run `46465431228`. Supabase Preview was skipped because no database branch was attached. The browser gate exercised Chromium and WebKit. These runs validate this bounded candidate only; the limits in this crosswalk remain.

## State and exclusions

- DOM-012 is reconciled only to this public Viewer consumer slice and remains **partial**.
- TST-002 gains this assertion-to-consumer candidate and remains **partial**; it is not a complete risk-based matrix.
- No Identity, session grant, Netlify Blob, raw hosted 0.2 response, production approval, or production publication is proven here.
- Product `main` and Design System `main` are unchanged.
