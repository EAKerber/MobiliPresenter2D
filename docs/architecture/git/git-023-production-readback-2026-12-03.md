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

## Boundary

This confirms source/deploy identity and served bytes for the four public pages and 66 local assets referenced by those pages and their CSS, plus a successful public API response. It is not visual/functional acceptance of every route or state, nor a same-SHA reproducible-build manifest generated for `main`. The exact reproducible-build artifact currently available is for Development source `ad578401c6bcfac2f78fd8f21cd09fe78c71a8e6`; it must not be reused as a Production artifact.

GIT-023 remains partial until a reproducible build artifact is pinned to the exact Production commit and the remaining procedure checks are reconciled.
