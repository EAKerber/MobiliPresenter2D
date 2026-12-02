# CMP-004 / TST-012 — NAV-005 current readback

**Capture:** 2026-12-02  
**Repository:** EAKerber/MobiliPresenter2D  
**Refs:** main@7ed8afca55270793ba2e1efc1e29226c86624706; development@38849375454976c3edaa9b51bb56289b4bdfe020.

## Source and consumer readback

- The primary header fragment reads the same after text normalization in both refs; its blob identifiers differ. The route map is identical (403236777f2eef3abfcb189a9e693e125db8f0a3) and the shared controller is identical (b56900009aca9cc7212b5f2134a310ff539be86b).
- The generated header blocks match across `/`, `/about/`, and `/how-it-works/`. The authored page templates and full page files differ for other content; that does not imply the header is missing or authorize a whole-tree merge.
- The landing stylesheet blobs differ (main ba7986155558b09b335f506da9cc125ed84f8ac7; development d2ce868ccf8f97021f839fc1824a66078b1332b8). The reviewed header-related selector lines match; the observed stylesheet difference is the environment carousel track sizing rule and its comment.

## Existing test and evidence boundary

- Current development test source: `tests/ci/public-navigation-semantic-browser.mjs`, blob 223367d2dc4cd40c34410074bc79bbf5e0e7369c. It defines 124 scenarios across four routes, two themes, and Chromium/WebKit, with narrow public widths down to 275 CSS px and additional `/how-it-works/` breakpoints.
- The test checks responsive reflow at those viewport widths, but contains no direct browser zoom or text-enlargement scenario. Narrow viewport coverage is useful reflow evidence, not proof of 200%/400% zoom.
- PR #612 passed its historical exact-head gates; that result is not a fresh run on development@3884937. The current documentation-only PR #837 preview is READY. A read-only desktop check confirmed the homepage and primary header render; it did not test zoom or provide route-by-route homologation.
- No application test was rerun for this readback. No runtime, main, production, or hosted data changed.

## Disposition

Keep CMP-004 and TST-012 partial; keep approval/publication unknown. Reuse the existing navigation gate, adding coverage only if a distinct contract gap is confirmed. The remaining focused evidence is zoom/text enlargement on the three primary routes and explicit visual homologation. Do not port the full development tree to main.
