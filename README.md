# MobiliPresenter2D

> **Current project entry point:** [CURRENT_STATE.md](CURRENT_STATE.md). It identifies the live authority sources and preserves dated checkpoints as historical records.
>
> **Architecture method:** [Plano Diretor v0.9](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md).  
> **Execution state:** [operational register](https://github.com/EAKerber/MobiliPresenter2D/blob/development/docs/architecture/plan-v0.9-execution-register.json).  
> **Design decisions:** [Design System decisions](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/decisions.json).

MobiliPresenter2D is a fixed-camera 2D configurator for modular furniture, with public presentation, Viewer, Admin, and configuration flows.

Before changing or publishing behavior, read the current state pointer and confirm the exact remote branch and commit. `main` is the stable publication branch; `development` is the integration buffer. Promotion is selective and requires the relevant contract checks.

For local development, open `app/index.html`. The application test suite is run with `cd app && npm test`.

## Route composition

| Route | Authoritative composition | Without JavaScript |
| --- | --- | --- |
| `/` | Generated editorial HTML and shared public header; landing controller owns interactive content | Editorial HTML and navigation remain available |
| `/about/` | Generated editorial HTML and shared public header; local editorial controller | Editorial HTML and navigation remain available |
| `/how-it-works/` | Generated editorial HTML and shared public header; local accordion and video controller | Editorial HTML and navigation remain available |
| `/viewer/` | Independently authored header and compiled static shell; specialized Viewer renders public projection | Static shell and explicit JavaScript notice |
| `/config/` | Authored private shell; V5 configurator renders authorized data | Explicit JavaScript notice |
| `/admin.html` | Authored private shell; domain editor and Identity own runtime state | Explicit JavaScript notice |
| `/access/` | Authored private shell; access controller confirms the session | Explicit JavaScript notice |
| `/access/manage.html` | Authored private shell; access administration controller owns grants | Explicit JavaScript notice |

The shared theme controller enhances all surfaces. The private navigation controller
uses the server session; access decisions remain server-side. The public compiler
writes only its four declared outputs. Private shells and runtime domain data stay
outside its write scope. The checked route contract is covered by the existing
ARC-03C source-authority test and private script-free browser checks.

## Public source and UI-copy maintenance

- Edit primary public pages in `architecture/pages/` and their shared header in `architecture/fragments/`. The Viewer has a separate authored page and header; it shares copy compilation, not the primary header fragment. Private shells are not compiler outputs.
- After intentional authored HTML or catalog changes, run `npm run pages:sync`, review the generated HTML and provenance manifest diff, and run `npm run pages:check`. The Netlify build calls the compiler's fail-closed `--build` operation; do not hand-edit the generated pages or manifest.
- `app/core/ui-copy.js` owns the versioned `M2DUIStringCatalog/1` pt-BR UI copy. Keep keys semantic, nested objects frozen, leaves nonblank and named placeholders such as `{item}` explicit. Preserve the approved wording and accessible variants; do not move product content, prices, IDs or administrative data into this catalog. Unreviewed inventory candidates are not approved copy. The existing ARC-13 gate validates source structure, compiler escaping, provenance and bounded runtime consumers; full dynamic-key/parameter/unused-key review remains LOC-007.
- Keep an explicit built-in fallback where the runtime consumer requires it, and test missing keys, invalid schema or locale. Insert copy as text or through the compiler's HTML escaping; do not interpolate untrusted HTML. Keep catalog and theme bootstraps synchronous and ordered. Use versioned asset URLs and bump the relevant token when publishing changed assets; the historical token spelling is not a UI contract.
