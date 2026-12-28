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
## Current runtime reconciliation, 2026-12-27

Compared Product main `ebeecf1473166dd1c29a57540785cbc2060de2e2` with development `b4572f7d89be7b4e71e8dfcd6c1c85c7f25b4946`. The comparison excludes end-of-line whitespace and dated documents. It identified 16 differing runtime/test paths. This is a family decision for these exact trees. Recheck both refs before a promotion.

| Family and paths | Semantic disposition and destination | Integrated test |
|---|---|---|
| Public pages and video, `app/index.html`, `app/how-it-works/index.html`, `app/about/index.html` | Keep main cache revisions in production and development revisions in the buffer. The video script is the same file on both trees; changing its query alone can resurrect a cached revision. About differs in the copy catalog revision. Promote only with the corresponding script and page tests. | Public video fullscreen and public navigation browser contracts |
| Configurator and copy, `app/config/index.html`, `app/app.js`, `app/core/ui-copy.js` | Retain development's coordinated runtime/cache revisions and count-label implementation. The count label is resolved once after the DOM is present; singular/plural copy is preserved. The catalog moves dimension keys without changing their values. Main retains its current release until a tested family promotion. | Core configuration and count/copy contracts; verify script order and cache references on the combined tree |
| Admin and private access, `app/admin.html`, `app/access/manage.js` | Preserve development's presentation topology cache reference and typed configuration revision. The access difference is a trailing blank line. No authorization behavior is selected for promotion from that difference. | Admin V5 and private access boundary gates |
| Viewer, `app/viewer/index.html`, `app/viewer/INTEGRATION.md` | Keep development's scene fallback and viewer resume cache references together with their scripts. The integration note is non-runtime. Preserve the existing public projection boundary. | Viewer scene and asset provenance contracts |
| Theme, `app/ui-theme.css` | The only difference is trailing whitespace. No style promotion is required. | Existing theme and contrast gates when styles change |
| Core test, `app/tools/test-core.js` | Keep the development assertions for its own cache revisions. Require both referenced scripts to exist when checking order, so a missing first script cannot pass through the negative index. | Core test on both trees, with versioned assets present |
| Deploy context, `netlify.toml`, `netlify/plugins/dom010-preview-v5-fixture/index.js`, `manifest.yml` and `package.json` in the same plugin directory | Keep the synthetic fixture restricted to the exact non-production preview. Main has no plugin. Do not promote the preview configuration into production. | Deployment-context allowlist, configuration endpoint safety and exact-preview readback |

The core suite passed on both trees in isolated temporary copies with the versioned assets restored. This result covers the core suite only. The other gates in the table are required when selecting a family for integration. No runtime promotion is authorized by this map.

## Revalidation on 2026-12-28

Product main `e82a0c7405de24b6f048345d731dce9ce4bb54aa` and development `6acd5494e6ebd47da379de0184060e0094a9ce75` were compared by runtime and workflow path, ignoring end-of-line whitespace. Candidate `8dbfb1537380f9ab10799b04c4408c4ed2843fd9` was also compared to main.

The remaining differences fit the existing families. Public pages and video retain their coordinated cache and motion changes. Configurator and Admin retain their own focus, feedback and copy contracts. Private access retains its session handling. Viewer retains its separate scene and selection behavior. The deploy-context plugin stays confined to the isolated preview. Branch-specific workflows and dated records stay with their owners. No whole-tree merge is selected.

This policy is maintained in the development buffer and governs selective promotion to main. Its map is not a runtime release artifact and does not require a separate production publication. Each future promotion still requires current ref readback and the integrated gates listed above. The comparison establishes the policy disposition, not hosted validation or approval of the candidate.
