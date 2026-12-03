# GIT-023 — Production source and served-file readback

Recorded: 2026-12-03  
Repository: `EAKerber/MobiliPresenter2D`  
Scope: public, read-only requests to the published Production site; no authenticated session, write, deployment, or configuration change.

## Exact pins

- `main`: `03245cd333ec74a261bdc234dc3af2113514a559`.
- Netlify deploy: `6b10e7c2c5ba5d73e261945f`, state `READY`, branch `main`, commit exactly `03245cd333ec74a261bdc234dc3af2113514a559`.
- Production URL queried: `https://casaemmodulos.casa`.

## Page and asset correspondence

The four public page responses were byte-for-byte equal to the source files at the exact `main` commit:

| Route | Source path | SHA-256 |
| --- | --- | --- |
| `/` | `app/index.html` | `bcf1fc89f5cdc2763b359766cfd7b1f5ecae43a9818cbe2f1598e19135cf1f4e` |
| `/about/` | `app/about/index.html` | `94cf6b57bbff58239d373a1ef57d3c441a1e269e93955b5dfaf95b0a76bcb772` |
| `/how-it-works/` | `app/how-it-works/index.html` | `b0da4a17f848601d4763c78c1ecce6f2cfc268f599fdee426f783092ed58e8a1` |
| `/viewer/` | `app/viewer/index.html` | `c06467250b0403beae08b13214253f0b14b17ca101d958e13f378fbd3501830f` |

The local stylesheet, script, image, icon, font, and data references in those pages and their linked CSS were resolved and read from Production. All 66 distinct referenced files returned HTTP 200 and their response bytes matched the corresponding raw source at the exact `main` SHA.

A Development-only path, `/core/scene-component.css`, was initially included by mistake in a broad sample; it returned 404 because it is absent from the exact `main` tree and is not referenced by the four `main` pages. It is not counted as a Production mismatch.

## Public endpoint smoke

`GET /api/public-modules` returned HTTP 200 with `application/json; charset=utf-8`, schema `PublicModulePresentation2D 0.1`, and seven modules. This was a read-only public projection request; no data was changed.

## Exact-main reproducible build

On 2026-12-03, GitHub Actions App build purity run [#1106](https://github.com/EAKerber/MobiliPresenter2D/actions/runs/47056400319) built the exact Production source commit `03245cd333ec74a261bdc234dc3af2113514a559` (tree `205aa24569bb064eed8ef38d0fbe85ac350bc058`). The workflow ran from `development@3f9f49264dfa5180cfbc7eefa2d9481b511b3f93`, recording both source and workflow SHAs in the manifest.

The clean baseline and independent build were identical: 326 publish entries, 9 Netlify Functions, 1 Edge Function, 1 deploy configuration and 2 deploy plugins. The publish-manifest SHA-256 is `54aefc97b8fb5f4aa2c78cc3534c4adb3951ce38e7c890614d4a158ce91ffd6f`; the other group digests are recorded in the artifact. The tracked-source no-rewrite check, source tests and explicit historical replay also passed.

Artifact `15694798176` (`git023-publish-build-03245cd333ec74a261bdc234dc3af2113514a559-3f9f49264dfa5180cfbc7eefa2d9481b511b3f93`) is 31,235 bytes with ZIP SHA-256 `d5b2801401304d0dc1b686b52a914bc46e751a3fc40c5358410cc7cd20a66642`. GitHub currently reports expiry on 2026-12-17. The run and this checksum identify the retained artifact; the artifact is not a Deployment or a Production write.

This links the exact main source, clean reproducible publish and function manifests, workflow version, retained artifact, and already-READY Production deploy. It proves build/source/deploy traceability and the distinction between integration and publication; it does not imply visual or functional acceptance of every page state.

## Boundary

This confirms source/deploy identity and served bytes for the four public pages and 66 local assets referenced by those pages and their CSS, plus a successful public API response. Visual/functional acceptance of every route and state remains outside this readback.

The exact-main build artifact and Production readback now satisfy GIT-023's traceability DoD. Reopen the ID if the publish configuration, source/deploy mapping or required readback changes.
