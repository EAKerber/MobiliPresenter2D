# DOM-001 — Admin V5 form-to-schema field map

**Original capture:** 2026-11-26  
**Current readback:** 2026-12-02 (see the final section)  
**Repository:** `EAKerber/MobiliPresenter2D`  
**Scope:** Admin's editable form and the saved V5 configuration paths. This is a separate, bounded subinventory; it does not close the complete DOM-001 contract or CMP-001 route inventory.

## Ref identity

Source code was reviewed on Product `main@7ed8afca55270793ba2e1efc1e29226c86624706` and `development@f94c492792563a32e95e2342a140e7bc7b1a29e8`. The map and field paths below were re-read on the exact development source; `app/admin/admin.js` is blob `daf18af367d98bd435a9d882d848311cf2866efb` and the native save browser fixture is `fa1209673ddcd4817f3d6b426054d5fe039a0573`. Main and development Admin shells/controllers differ; this map describes the development form.

## Editable controls and persisted paths

| Admin area | Persisted V5 paths | Observed editor behavior and constraints |
|---|---|---|
| Stages | `stages[].id/kind/label/enabled`; `groups[].id/label/columnSpan`; `sections[].id/label/component/itemIds` | Add/remove/reorder stages; move/split items and sections; split/merge groups; edit labels, group width, component, and order. Section `behavior` is not directly editable; valid components are filtered by the semantic behavior. Availability controls can be disabled for required or empty stages. Schema validation checks behavior/component compatibility and ownership. |
| Initial state and dimensions | `initialState.entities`, `viewerEntities`, `services`; `moduleDimensions[id].width/height/depth` | Distinct Configurator and Viewer visibility controls, service controls, and nominal dimensions in mm with range and tenth-mm step checks. |
| Object copy | `objects[id].title/description/benefits[]/components[]/requirements[]` | Text inputs and newline-separated lists. |
| Images and masks | `objectAssets[id].imageAsset/detailImageAsset/maskAsset` | Asset-path selectors and previews; controls depend on a corresponding scene entity. |
| Materials | `materials[].id/label/kind/color/textureAsset/groupIds` | Create/remove, edit label/color/kind/texture, and choose target groups/handle products. “No color” is stored as `color: null` for texture kind. Removal cleans dependent references in groups, handles, finishes, and eligible pricing rules. |
| Material groups and handles | `materialGroups[].id/label/materialIds`; `handleProducts[].materialIds` | Group labels and availability membership are editable. Handle identity, label, description, and price-entry mapping are derived/read-only in this form. |
| Finish availability | `finishes[].id/enabled/scope/moduleIds` | Toggle, set global/local scope, and associate modules for local availability. UI enforces at least one usable global finish or a module association in the displayed cases; schema validation remains authoritative. |
| Initial material defaults | `initialState.finishId/handleId/stonePackageId` | Select defaults; the editor reconciles an invalid selection when availability changes. |
| Dependencies | `dependencies[].id/dependentId/requires[]` | Add/remove rules and edit the dependent and required items. |
| Events | `events[].id/triggerId/when/action` plus action-specific `targetId/enabled/dimension/valueMm` | Add/remove and edit event trigger, condition, effect, and target. Changing the action resets or removes fields that belonged to the prior action. |
| Typed pricing | `pricing.roles[role][id].type`, `cents` or `bps`, and supported percentage `basis` | Edit values and supported type choices. Switching amount/percentage resets the value to zero; basis choices come from role capabilities rather than a direct editor. |
| Viewer base-price publication | `viewerPricePublication.enabled` | Draft-only checkbox, available only when the stored source is V5. The public projection uses the persisted boolean as its price-authorization boundary. |

## Persisted fields without a direct Admin editor

These are retained or validated but are not directly editable in this form:

- `presentationPolicy`: required and validated; V3→V5 upgrade supplies `presentation-policy-defaults.js`.
- `pricing.allocation.handleFrontTotal`: part of typed pricing, with no direct control.
- `materials[].textureSize` and `locked`: no editor; `locked` constrains removal.
- Most `handleProducts[]` fields apart from `materialIds`: derived labels or selector inputs.
- Schema version and revision are not form controls. Revision is displayed and checked during save.

Selected tab, paging, selected object, previews, and the unsaved local draft are UI state rather than persisted configuration. Login, password, and identity are separate from V5 data.

## Schema, defaults, and save route

- `app/core/administration-v5.js` owns the V5 schema, validation, upgrade/normalization path, and exact `viewerPricePublication.enabled` shape.
- `app/core/configuration.js`, `hierarchy-administration.js`, `presentation-contract.js`, and `pricing-contract.js` own legacy compatibility, hierarchy, component/presentation, and typed-price rules.
- `app/data/configurator-settings.js`, `hierarchy-defaults.js`, `presentation-policy-defaults.js`, `catalog-data.js`, and `mock-price-book.js` provide defaults and authored data.
- On load, Admin keeps the published source separate from its edit model. V5 saves as native V5 after validation/normalization; revision must match the loaded source. The server increments it, then the client reads again and compares the returned JSON before reporting success.
- V3 save uses a loss-aware projection to the existing schema; it blocks when hierarchy or pricing would be lost and directs the user to the hierarchy-publication checkpoint. “Persistir Puxadores no v3” is V3-only.
- The V5 normalization observed trims stage/group/section labels and normalizes typed pricing. Other cloned authored fields are retained rather than independently normalized by that routine.

## Evidence coverage and gaps

**Existing tests inspected; not run in this source review:**

- `app/tools/test-administration-v5.js`: schema, defaults/upgrades, normalization, typed pricing, projection, and invalid contracts.
- `app/tools/test-v5-normal-save.js`: conditional write/readback failure modes, revision conflicts, and mocked concurrent-edit race.
- `tests/admin-v5-save-browser.cjs`: browser save flow, structural edits, pricing, conflict, and readback mismatch with stubbed auth/API. Its fixture differs between main and development.

The browser harness does not exercise every form control. A focused round-trip now covers finish scope and module association (see the exact-head follow-up below); remaining focused gaps include other valid asset choices beyond one tested scene image/detail-image/mask triplet, material creation/removal, the finish enabled toggle and all availability guards, initial-state controls, dependencies, events, and assertions that every immutable V5 field survives unrelated edits. The fake-store race does not establish real Netlify Blob concurrency.

## Remaining work

This map closes only the observed Admin control-to-schema path. DOM-001 remains partial until field-level round-trip coverage is proportionate to the exposed controls, full compatibility/default inventories and all prioritized route consumers are reconciled, and actual hosted Identity/Blob write/readback is proven in an authorized non-production environment. Keep Buyer and public Viewer projections as distinct consumers and preserve their separate allowlists.

## Exact-head follow-up: finish scope and module association

PR #563 (`fb5846df215792cd3e1a2b66919a8c0ed54b4725`) added a browser round-trip for cocoa finish availability: change global to local, remove one module association, leave edits as a draft until explicit V5 save, verify normalized response and fresh reload. The Admin hierarchy browser gate run `46086574803` and development test-impact plan `46086574838` passed on the exact head; PR #563 was squash-integrated into development at `91c242c7ee869975dbd33df230052a45a8036df6`.

This fixture uses an in-memory endpoint and stubbed Identity. It does not test the enabled toggle, every availability guard, hosted Identity/Blob behavior, or all Admin controls. The covered scope/module-association case is removed from the uncovered list; DOM-001 remains partial.

## Object authoring contract — DOM-001 / TST-002

The focused extension of `tests/admin-v5-save-browser.cjs` covers the following assertion groups using the existing Admin hierarchy browser gate. These are candidate assertions; exact-head Actions results are separate evidence.

| Assertion group | Contract / risk | Consumer and state |
|---|---|---|
| OBJ-DRAFT | Editing title, description, benefits, components, requirements, scene-image, detail-image and scene-mask selections is local until explicit Save; no fixture PUT or mutation. | Admin object form, existing validated V5 |
| OBJ-SAVE | Native V5 PUT carries the five authored fields and all three selected asset paths; normalized readback equals the previous entire document with only the expected object, those three asset paths and revision changes. | Admin Save and in-memory V5 endpoint; catches unrelated field loss and schema downgrade |
| OBJ-RELOAD | Fresh GET/reload restores the five fields and chosen scene image, detail image and scene mask without additional write. | Admin initialization from persisted fixture |
| OBJ-NONSCENE | All three asset controls remain disabled and have a policy description for a non-scene catalog item. | Admin asset form, catalog/scene boundary |

The focused object-asset round-trip selects one alternate existing catalog/scene path for each exposed field: `imageAsset`, `detailImageAsset` and `maskAsset`. The test uses synthetic object-copy values and an in-memory V5 fixture. It does not modify actual data, prove hosted Identity/Blob, or exercise every possible asset choice. No workflow is added: `.github/workflows/admin-hierarchy-browser.yml` runs the fixture on matching PR paths.

### Exact-head readback for object authoring

PR #611 head `678dc485e2875f8bab5badbc31a45fbf87054150` passed Admin hierarchy browser `46223308188` and development impact `46223308403`; squash integrated in development at `98e782858da04ede0ef5bcb094d6fb0ee1e03df8`. OBJ-DRAFT/SAVE/RELOAD/NONSCENE are proven for the tested fixture's five authored fields and detail image. PR #759 later added the scene-mask field; live provider behavior remains separate.

## Initial-state and nominal-dimension contract — DOM-001 / TST-002

| Assertion group | Contract / risk | Consumer and state |
|---|---|---|
| INIT-INDEPENDENT | Configurator entity visibility and public Viewer module visibility edited independently; service activation is not either visibility control and exposes no module dimensions. | Admin hierarchy editor, native V5 fixture |
| DIM-GUARD | Representative edits below 1 mm, above 5000 mm and finer than one decimal are rejected; previous values and catalog error are restored. | Nominal width/height/depth controls |
| INIT-DRAFT | All valid state and axis edits remain local; rejected/draft input does not write or change stored document. | Before explicit Save |
| INIT-SAVE | Native V5 revision, independent state maps/service membership and all three axes are sent; normalized entire document equals baseline plus explicitly expected changes. | Real Admin renderer with stubbed provider |
| INIT-RELOAD | Fresh GET restores state and axes without another PUT; both independent unchanged counterparts remain intact. | Reloaded Admin |

Candidate assertions, not assumed results. No deployed service, actual Identity session, Blob, Buyer/Viewer runtime projection or physical device is exercised in this fixture. Existing browser CI remains unchanged; all previously existing conflict/readback-negative assertions retained. This package changes tests and documentation only, no runtime data/schema/CSS. Development work was performed via GitHub connector; local Git checkout/network access and hosted provider validation are unavailable in this environment. Exact-head GitHub Actions run the real source with mocked provider boundary. Do not use this result as hosted or visual homologation.

### Exact-head readback for initial-state and dimensions

PR #616 exact head 5176f5db643ec11f6c54b3a6b27f393ea66b4fa0 passed Admin browser 46227071785 (job 141234428393, all three browser steps successful) and impact 46227071765. M2D_ADMIN_INITIAL_STATE_ROUNDTRIP reports module-01 Configurator, module-02 Viewer, move-stone service, width/height/depth, below-min/above-max/fractional-step rejection, draft-only/native V5/fullDocumentEqual/reload true. Integrated development 934af6eac574ecbec01c36e4820b2e2ba45a1769. The focused fixture covers independent persisted state and nominal dimensions; hosted Identity/Blob, Buyer/Viewer projection and all other control variants remain separate.

## Material library lifecycle — DOM-001 / TST-002

| Assertion group | Contract / risk | Consumer and state |
|---|---|---|
| MAT-CREATE | Real Add material prompt creates fixture-only solid material; texture selection and no-color policy create null color only for texture. | Admin material library |
| MAT-REFERENCES | Assign existing front/stone groups and a handle; disabled-by-default finish and zero-valued typed pricing are created. | Admin availability/price authoring |
| MAT-DRAFT | Creation/removal stays local until explicit Save. | Native V5 draft |
| MAT-SAVE | Entire normalized document equals original plus only expected material, groups, handle association, finish and two typed pricing rules. | In-memory native V5 save |
| MAT-RELOAD | Fresh GET restores texture, null color and target selection and pricing controls. | Admin readback |
| MAT-REMOVE | Deletion plus explicit Save returns entire normalized document to pre-create baseline except revision; reload checks every material page and price controls for absence. | Lifecycle/reference cleanup |

Candidate assertions only until exact-head CI. Environment: GitHub connector authoring, remote source reads, no authorized local checkout or direct Git network; actual browser validation in GitHub Actions Chromium/loopback with stubbed Identity and in-memory configuration endpoint. No real provider/hosted write or publication, no physical device or raster/visual approval, no full material/availability/default selection or Buyer/Viewer consumer coverage. No gates changed or omitted; previous native V5 Save, state/dimensions, conflict and readback mismatch checks retained.

### Exact-head readback for material lifecycle

PR #617 exact head aff22572743bd580c6fe7597f852de18bacaedf6 passed Admin browser 46227287749 (job 141235079163) and impact 46227287702, with M2D_ADMIN_MATERIAL_LIFECYCLE create/draft/fullDocumentEqual/remove/referencesCleaned/reload true; integrated at 1a0aa957d1e7e604e84e424469d7641b26ca49f0, tree 947427c91054028662e52aceceba062ceb9bc5a4; cleanup 46227397889 succeeded and head absent.

## Dependency and event rule authoring — DOM-001 / TST-002

| Assertion group | Contract / risk |
|---|---|
| RULE-DEPENDENCY | Add a dependency with two required entities, reject self-dependency and reverse-edge cycle before PUT. |
| RULE-EVENT | Create set-dimension and set-enabled events, edit the existing legacy set-depth value; verify action-specific fields, condition, entity/service triggers. |
| RULE-REJECT | Reject conflicting dimension target, out-of-range integer and self-target state event before PUT; persisted V5 remains unchanged. |
| RULE-DRAFT / SAVE | No draft PUT; explicit native V5 save compares exact rule fields and entire normalized document. |
| RULE-RELOAD / REMOVE | Fresh readback restores all selected controls; remove synthetic rules and restore legacy value, exact baseline except revision, read-only reload. |

Candidate test assertions, not assumed results. The test exercises actual Admin editing and native V5 validation/normalization in the existing CI Chromium loopback fixture, with stubbed Identity and in-memory configuration endpoint. It does not prove runtime application of the rules by Buyer/Configurator/Viewer or all combinations of graph/event policy. Direct Git/local checkout unavailable; no local M2D Operations, hosted Identity/Blob, deploy, physical-device or visual homologation. No product runtime, workflow or ARC-13 inventory changes. #618 remains separate, blocked at ARC-13 provenance. All previous checks retained.
## Dynamic finish availability and initial default — DOM-001 / TST-002

Initial reproduction PR #618 head `4b1d7efd483e9f09e5c4073130e57169e9d8d9be` used unchanged runtime. Admin browser `46227593576` job `141236021703` failed at the new assertion that adding a second module immediately unlocks the formerly last association. The correction reuses the existing finish policy renderer after edits, refreshes eligible initial-finish choices even when the selected default is unchanged, and restores keyboard focus after controls are replaced. No schema or policy change.

| Assertion group | Contract / risk |
|---|---|
| FIN-LOCAL-LIVE | Adding/removing module associations updates last-module guard, note, aria-describedby and keyboard focus without reload. |
| FIN-GLOBAL-LIVE | Changing scope and enabling/disabling updates last-global toggle/scope guards, notes and keyboard focus. |
| FIN-DEFAULT-LIVE | Eligible initial-finish options always reflect current global availability; an invalidated default reconciles to the remaining valid option. |
| FIN-DRAFT / SAVE / RELOAD | No draft PUT; native V5 full-document equality after disabling initial finish and reconciling its default; fresh readback does not write. |

The previous candidate head `6995107bc066f1ca1d01a274cc96395c985a6f68` had a separate ARC-13 inventory failure: `admin.loadState.bootstrapFailures.network` lacked a proven consumer sink (run `46227736565`, job `141236465478`). The #622 classifier change does not establish this sink. This candidate has since been combined with current development; exact-head gates must be rerun, and the ARC-13 failure must be resolved or shown stale before merging #618.


### Scene mask asset round-trip — verified

PR #759 head `e2027c76c6ea7ca86e0bce5c1e937ba888111415` passed Admin hierarchy browser run `46583408227` (including “Verify native v5 admin Save and exact readback”) and development impact run `46583408312`, then squash-integrated into development at `3df57d88e2713030d7fd8aa5c50fedaab8b82515`. The test verifies draft-only behavior, the exact native V5 PUT/readback delta, and restoration after fresh Admin reload for `detailImageAsset` and `maskAsset`. It does not prove hosted Identity/Blob behavior.

### Scene image asset round-trip — verified on candidate head

PR #765 code head `c429f93f74583307041d563657c283c80bec85ee` passed Admin hierarchy browser run `46771996889`, including “Verify native v5 admin Save and exact readback”, and development impact run `46771996719`; it was squash-integrated into development at `d3479a49773e71926a904f9134ec90ac738ce942`. It verifies `imageAsset` alongside `detailImageAsset` and `maskAsset` in one draft → V5 save/readback → fresh reload transaction. The fixture uses Identity stub and in-memory storage; it does not prove hosted Identity/Blob, all asset options, or actual Configurator rendering of the selected image. DOM-001 remains partial for the broader form, compatibility/defaults and route/consumer closure.

### Configurator consumption of imageAsset — verified on candidate head

PR #766 code head `f2adc368b24bc5cd43ae2021472882ae0bae18a7` passed Stone browser run `46773393818` and development impact run `46773393856`. The test intercepts only the test page's Buyer DTO GET, changes `module-01.imageAsset` in memory to another valid scene path, and confirms that the Configurator loads that path into the matching rendered layer. No V5 write occurs. This local consumer proof does not establish hosted Identity/Blob or close the other DOM-001 obligations; PR #766 integration is pending.


## Current readback — 2026-12-02

Product main remains `7ed8afca55270793ba2e1efc1c29226c86624706`; Product development is `f998274e77edff5b0b1c15acf882a4b93c06c136`. The following evidence is integrated in development:

- PR #765 integrated at `d3479a49773e71926a904f9134ec90ac738ce942`: native V5 Admin edits `imageAsset`, `detailImageAsset`, and `maskAsset`, saves, reads back, and reloads the authored values.
- PR #766 integrated at `f2239a14e34581a7fb3e181bdba64fc486060a6f`: the Configurator consumes an authored `imageAsset` from its Buyer DTO and renders that selected scene image.
- PR #786 head `76abcc4d49af0ec67058dbd3bd01457ad3b477b8), merged at `e4cec309c8dc5f5f45403f3df45bbd10b16072cb): Flow browser run [46821824334](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46821824334) passed. In one job, Admin Save/readback generated the V5 fixture, and Buyer consumed its projection and rendered the exact `imageAsset`, `detailImageAsset`, and `maskAsset`; the log emitted `M2D_BUYER_ADMIN_AUTHORED_OBJECT_ASSETS PASS`. The impact-plan and inventory run [46821824338](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/46821824338) also passed.
- PR #787 integrated this evidence register at `f998274e77edff5b0b1c15acf882a4b93c06c136).

The native V5 Admin browser suite also exercises persisted finish availability, including the enabled toggle, global-to-local scope, module associations, reconciliation of an invalid initial finish, explicit Save, normalized readback, and fresh reload. It separately covers material create/remove and reference cleanup, initial-state and dimension editing, dependency/event authoring, and stage availability. These cases were already present in the integrated source; the earlier “remaining gaps” list below predates them and should be read as historical.

This evidence uses a stubbed Identity and an in-memory endpoint. The latest Buyer test consumes the fixture directly; it does not prove a hosted grant/Identity/Netlify Blobs path. DOM-001 remains partial for the full prioritized route/consumer and compatibility inventory, untested alternatives, and authorized hosted boundary evidence. Product main was not changed.

### Admin-authored hierarchy through the Buyer consumer — candidate 2026-12-07

Product candidate commit `e88201414dce2fa1c859a09fab67af2cc9d8e999` implements the bounded DOM-001 Admin hierarchy → Buyer consumer seam without changing the published DTO or storage contract. The Buyer flow reconciler now locates the unique semantic section across its stage and appends it to the Admin-authored destination group, carrying its interactive adapters with it. The Admin V5 browser exports the exact persisted hierarchy after section transfer, explicit save, and fresh reload; the Buyer V5 browser consumes that fixture through the published projection, verifies group order and item ownership, then checks that the `handles-all` options adapter renders once inside the transferred section under `stone` and is absent from its former group. The existing `.github/workflows/flow-layout-browser.yml` carries the fixture between those steps and retains it in the run artifact.

The local checks `node --check tests/admin-v5-save-browser.cjs`, `node --check tests/buyer-v5-browser.cjs`, `node --test tests/md002-arc-obligation-matrix.test.mjs` (1/1), and `git diff --check` passed. The initial browser run exposed that the transferred section stayed in its old group; the Buyer reconciler fix rehomes it with its interactive adapter. On tested PR head `2fe7a3f203cd5c5e8bafced9c21005dd5077ae5c`, all 14 triggered workflows passed, including Flow layout, Admin hierarchy, development impact, ARC-13 determinism, responsive boundaries, and the 500px navigation gate. Flow run `47880356102` retained artifact `16088280844` (SHA-256 `c69a0f61ea9bd46b393bb3e312c1881038e169e577236016bc6c0602557a1c82`); Admin run `47880356031` retained artifact `16086287986` (SHA-256 `f201382adea1dc6dd3c51881c46d65e22afda78a3c20ae194e7faa119bcf5d83`). Local Playwright and the ARC-13 Acorn dependency are unavailable, so those gates ran in Actions. They use a local Buyer server and stubbed/in-memory Admin persistence; they do not prove hosted Identity/Netlify Blobs. DOM-001 and TST-002 remain partial.
