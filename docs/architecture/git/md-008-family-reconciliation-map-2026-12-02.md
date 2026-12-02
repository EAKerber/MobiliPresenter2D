# MD-008 — Product main/development family reconciliation map

**Captured:** 2026-12-02  
**Product refs reviewed:** `main@7ed8afca55270793ba2e1efc1e29226c86624706`; `development@ea793e613dee23007e545ef4a4a88a2c9a81760e`  
**Tree receipt:** `docs/architecture/git/git-008-main-development-tree-diff-2026-12-02.json` (captured at `development@4f3492be0e11b17ac17e36887627d78890dea0b2`; the later PR #834 changed documentation only).  
**Purpose:** define destinations, precedence, and integration gates for the current divergence. This is a policy map, not an instruction to merge the refs.

## Reconciliation policy

- Keep `main` as the stable release branch and `development` as the integration buffer.
- A commit being exclusive to one history does not prove that its behavior is missing from the other tree.
- Send any justified behavior change through a bounded PR to `development`. Preserve the current development contracts unless exact evidence shows a regression against an approved decision.
- Only carry a main-side behavior when a consumer-level review demonstrates it is absent from development, and its test passes on the combined target tree.
- Do not transport dated evidence, retired branch records, or branch-specific operation state as runtime changes.
- Re-read both refs and their gates immediately before every selected family integration. No wholesale tree merge is planned.

## Family map

| Family | Current divergence | Destination and precedence | Integration evidence to require |
|---|---|---|---|
| Public pages, navigation, and copy | HTML/CSS/cache references and carousel sizing differ. `ui-copy.js` and `ui-theme.css` have blob differences with normalized source lines matching. | `development`; preserve the approved copy/brand and current stable behavior. Import only a user-visible correction proven absent in development. | Public pages smoke, navigation/header, keyboard, and mobile browser gates relevant to the changed route. |
| Admin, V5 configuration, and Buyer projection | Development uses scene-aware normalization and deep-merges partial object assets; keeps the Buyer event `dimension` field; and resolves the store after authorization. | `development`; preserve fail-closed authorization, typed V5 contracts, and the separate public Viewer/Buyer projections. No main-side code change is selected by commit count alone. | Admin hierarchy, Access/temporary-session boundaries, V5 endpoint safety, Buyer DTO/projection, and Viewer-price contracts as applicable. |
| Viewer, scene, and masks | Development has typed missing-mask handling and a scene fallback; Viewer pages include the shared scene stylesheet. | `development`; preserve the explicit missing-asset/fallback behavior and verify scene consumers together. | Stone browser, asset provenance, flow layout, and mobile browser gates as applicable. |
| Netlify routing, storage, and preview fixture | `netlify.toml` and `configuration.mjs` differ. Development scopes the DOM-010 fixture to a deploy preview and uses deploy-specific storage there. | Keep the fixture confined to its exact non-production deploy. Do not copy the fixture or change production/store routing without a separate exact-context proof. | Configuration endpoint safety, deployment-context allowlist, exact Deploy Preview identity, and readback required by the affected contract. |
| Workflows, tests, tools, and operations | Many paths are branch-specific. The six files existing only on main are two branch-hygiene workflows, one dated ARC-13 inventory note, and three branch-hygiene operation records. | Keep operational and evidence files with the branch/process they describe. Carry a workflow only when its target branch, trigger, consumer, and required-check role are established. | Workflow inventory and plan gates plus each selected consumer gate; compare integrated triggers, not just YAML text. |
| Architecture documents and historical evidence | Most differing docs are development-only evidence; historical handovers are not current authority by filename alone. | Preserve dated evidence. Move only a current authority document when its destination and ownership are explicit. | Inventory/hierarchy integrity and source/readback checks. |

## Exact code observations

At the refs above, development's `app/core/configuration.js` deep-merges per-object asset fields with scene defaults; `published-configuration.js` passes the scene into normalization; `published-buyer-projection.js` preserves `dimension` in allowlisted events; and `netlify/functions/configuration.mjs` resolves storage after the authorization path and normalizes with the scene. The corresponding exact source/test blobs are pinned in the Product tree receipt and current GitHub tree.

No runtime file exists only on main. The main-only commit count (67 at the capture) overstates absent functionality; the full tree receipt distinguishes paths that exist only on one side from same-path content changes.

## Disposition

MD-008's policy DoD is satisfied: each current family has a destination, precedence rule, and relevant integration gate. This does **not** classify every individual main-only commit or authorize a code integration. That narrower commit-level task continues under GIT-003.
