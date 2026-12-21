# MobiliPresenter2D

> **Current project entry point:** [CURRENT_STATE.md](CURRENT_STATE.md). It identifies the live authority sources and preserves dated checkpoints as historical records.
>
> **Architecture method:** [Plano Diretor v0.9](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/docs/architecture/MOBILIPRESENTER2D_PLANO_DIRETOR_CONSOLIDADO_v0.9.md).
> **Execution state:** [operational register](https://github.com/EAKerber/MobiliPresenter2D/blob/development/docs/architecture/plan-v0.9-execution-register.json). Resolve the live `development` HEAD and file before relying on item status.
> **Design decisions:** [Design System decisions](https://github.com/EAKerber/MobiliPresenter2D_DesignSystem/blob/main/decisions.json).

MobiliPresenter2D is a fixed-camera 2D configurator for modular furniture, with public presentation, Viewer, Admin, and configuration flows.

`main` is the stable publication branch; `development` is the integration buffer. Promotion is selective by architectural family and requires the relevant source, consumer, and contract evidence. Do not merge the divergent branch trees wholesale.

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

For local development, open `app/index.html`. The application test suite is run with `cd app && npm test`.
