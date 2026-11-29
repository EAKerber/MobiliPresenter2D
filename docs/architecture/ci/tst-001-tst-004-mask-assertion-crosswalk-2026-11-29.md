# TST-001 / TST-004 — candidate mask assertion crosswalk

**Captured:** 2026-11-29T23:57:58Z  
**Product refs:** main `19f6e2f6a257767af4833988950d3b04b8542f6a`; development `69625a6e1c072c9c1745dc78681ad5a4215d40af`  
**Development tree:** `2087323773cb25d2665f08b6bad56926a975d45d`  
**Branch count at capture:** 5, before creating this documentation branch.  
**Scope:** Two Python mask-related commands and their single workflow step and trigger paths. This is not a complete asset or Viewer visual audit.

## Exact source pins

| Ref | File | Blob |
|---|---|---|
| development | `.github/workflows/candidate-assets.yml` | `23c1f7573d00ad1c5cb2890482a8a43b6899162f` |
| development | `tests/test_mask_semantics.py` | `b2a317da7097e7d9c70979fc10983c230e3b94a5` |
| development | `tests/validate-exposed-side-pixels.py` | `5bf0f37c3b31e23786efc6a0c51f4a2041be0d11` |

## Assertion ownership

| Command | Assertions |
|---|---|
| `python -m unittest tests.test_mask_semantics` | For masks 01–07: alpha channel exists, top-left pixel is transparent, and the image alpha bounding box equals the corresponding technical-data `alphaBounds`. For mask 02: decoded inline RGBA bytes equal the canonical PNG bytes. |
| `python tests/validate-exposed-side-pixels.py` | Exact glass alpha bounds; selected glass-versus-hood pixels; transparency of two stone variants in the pane strip; and module 02 foreground pixels at two coordinates. |

The workflow runs both commands in one step, records both exit codes, and fails if either is nonzero. These checks protect alpha-bound metadata, inline/canonical mask parity, and selected glass/overlay/stone pixel relationships. They do not prove whole-mask visual correctness, every pixel in every variant, or current Viewer rendering.

## Trigger reachability

The pull-request path filter explicitly includes both test files and also includes `app/**`, which covers the relevant mask, technical-data, overlay, layer and variant assets. The push filter has the same paths but is restricted to `main`. Manual `workflow_dispatch` is enabled. Therefore, a PR against `development` can run the gate, but a direct push to `development` does not trigger this workflow. Whether that direct-push asymmetry is intended is unknown; this crosswalk does not change it.

## Disposition and limits

- Preserve both commands and the combined fail-on-either behavior.
- No exact post-#652 Actions result or candidate-assets artifact for these two commands was read in this slice. The workflow definition shows reachability, not execution success.
- No local tests were run.
- TST-001 and TST-004 remain partial; continue with remaining command families and exact workflow conditions.
