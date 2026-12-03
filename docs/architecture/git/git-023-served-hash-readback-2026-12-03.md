# GIT-023 — served publish-file hash readback

Recorded: 2026-12-03  
Repository: `EAKerber/MobiliPresenter2D`  
Scope: read-only verification of the Development branch deploy; no deploy configuration or site content was changed.

## Exact pins

- Development: `467bb6207100e42f64a3fcc99c57f59f854f584a`, tree `0ecd9ace7863121d51b8e9b52b9fa0c37e32e687`.
- Netlify branch deploy: `6b110442037ff2161825c33d`, state `READY`, branch `development`, commit exactly `467bb6207100e42f64a3fcc99c57f59f854f584a`.
- Reproducible-build source: GitHub Actions run `46944200209` / #1098 on `ad578401c6bcfac2f78fd8f21cd09fe78c71a8e6`. The run compared two clean builds and reported identical publish, Functions, Edge Functions, deploy configuration, and plugins. Artifact `15640403671`, 31,627 bytes, ZIP SHA-256 `04504fa3b124dc35296d520487c752ab1022d58ccaf5a7a05ecc9bc55409174c`.
- GitHub compare from the build source to the current Development SHA has 54 commits ahead and zero behind; the changed paths do not include `app/`, `netlify/`, `netlify.toml`, the root build manifest or lockfiles. This is the basis for applying the build's app output manifest to the current Development deploy; it is not a claim that the full Git trees are identical.

## Readback result

The build manifest contains 327 entries. Each path under `app/` was requested from the matching public path on the READY branch deploy and SHA-256 compared with the manifest.

- 255 direct requests returned HTTP 200 and matched the manifest's expected bytes.
- `/access/manage.html` redirects to `/admin.html`; the final body matched manifest entry `app/admin.html` (12,669 bytes; SHA-256 `d1643f5b8434b84c576f3c3baff6c7a78ec0182fe409a681b24472e727b64f3f`).
- `/config/index.html` redirects to `/access/`; the final body matched `app/access/index.html` (3,430 bytes; SHA-256 `2893a59c06deff959760b67b4c76de80d072d79b641497f9f75c8fcedbb7e8d2`).
- 67 `app/dist/` entries returned 404. The directory is excluded by `app/.gitignore` (`/dist/`), so these ignored generated files are not part of the Git-based Netlify publish.
- `app/.gitignore` and `app/.openai/hosting.json` returned 404 as non-public metadata.
- `app/data/mock-price-book.js` also returned 404. Its absence is observed, but its intended publish status has not yet been established.

Nine representative critical files were individually inspected before the full manifest pass:

| Path | SHA-256 |
| --- | --- |
| `app/index.html` | `1b89b11b1e15649677b8eebe2109c94df5097c36b81cb49790e6ae9641f94bf9` |
| `app/public-theme.css` | `ba5ac9839edd7b410d7dfe814241acfd1e4e034159e34d261e8c4552f0163bad` |
| `app/ui-theme.css` | `c10dd999562083a5452cc328dc43c02a7c5aa6a1c1f7c27ba300524cb78973dd` |
| `app/core/scene-component.css` | `0b897187f5ae6e4d54543bc3675615b59fab138e2ff1be1ca60c5fce9ceef76a` |
| `app/viewer/viewer.css` | `73eb7a78449296e51f798bfbc58a8316b3996811564ae8035ed940f9ca7a4687` |
| `app/viewer/viewer.js` | `1fbc57b9f546f9309639aa4a908bca3a174c41c361262d4036746d6cbc259cfa` |
| `app/branding/logo-light-380.png` | `5868755f52b4406e24061381e56eeb7052efc0ab8fb664eb900b80a09518edea` |
| `app/branding/logo-dark-380.png` | `1946f4e2ce849a06e67d64ae0a402ebb6fa43a5155dade1ea4dbc1ce8a144cb0` |
| `app/about/about.css` | `bf893b03574d2e77f7d544bbdf4e7f51be5963e09627198b53d97aa359be3bb1` |

## Limits and next action

This verifies the current Development deploy's published static bodies against the exact reproducible-build manifest wherever the file is meant to be public, including the two canonical route redirects. It does not prove the intended disposition of `mock-price-book.js`, a current exact-SHA seeded API response, or production's served bodies against a build artifact for the exact production SHA.

Keep GIT-023 partial. Next: classify why `app/data/mock-price-book.js` is excluded and obtain/compare build and served-file evidence pinned to the current production commit. Do not infer Production identity from Development.
