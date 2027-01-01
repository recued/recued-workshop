# What others have made

The [MIT License](LICENSE) covers Recued Workshop’s own code, industry apps, packs, recipes and documentation
starting with v0.1.1. The [v0.1.0 release](https://github.com/recued/recued-workshop/blob/v0.1.0/LICENSE)
remains available under AGPL-3.0-only.

The components below keep their own licenses and notices. npm fetches the packages, the Windows installer can
fetch Node.js, and the app fetches Caddy when an owner wants it.

## Practice photos

The public-domain NASA photograph of astronaut Eileen Collins and a crop are from the
`skimage.data.astronaut` sample used by the Recued photo tests. Practice uses a fictional name.

## Node.js

Workshop runs on [Node.js](https://nodejs.org) 24.x. The Windows installer uses a local copy with npm when one is available.
Otherwise it downloads the official [Node.js 24.24.0 Windows archive](https://nodejs.org/dist/v24.24.0/) for x64 or ARM64
and checks its SHA-256 digest. It uses npm during installation and keeps `node.exe` with its [MIT license and third-party
notices](https://github.com/nodejs/node/blob/v24.24.0/LICENSE) in the app's `runtime` folder.
The Windows ZIP and the Mac app include the matching official runtime with its license and the production npm dependencies.

## Optional local face matching

The **Local face matching** installer downloads [standalone CPython 3.12.16](https://github.com/astral-sh/python-build-standalone/releases/tag/20261215)
and binary packages from PyPI. These include the third-party [dlib-bin](https://pypi.org/project/dlib-bin/) 20.0.1.post1
(19.24.6 on Intel Macs), NumPy 1.26.4, Pillow 13.0.0, setuptools 80.10.2 and the two recognition packages below.
The [package list](app/server/face-packages.json) records each URL, byte count and SHA-256 digest. The installed files
and package notices live under `local-faces` beside Workshop's settings.

For the manual install, `npm run setup:faces` downloads
[face_recognition 1.3.0](https://github.com/ageitgey/face_recognition) (MIT),
[face_recognition_models 0.3.0](https://github.com/ageitgey/face_recognition_models) (MIT package),
[dlib 20.0.1](https://github.com/davisking/dlib) (Boost Software License) and their build and runtime dependencies.
Their installed package information lives in `.venv-faces`. The Workshop archive contains no Python binaries or model files.

## Caddy

[Caddy](https://caddyserver.com) 2.11.9 is a web server by The Caddy Authors, under the
[Apache License 2.0](https://github.com/caddyserver/caddy/blob/v2.11.9/LICENSE).

- **What it is here for:** it gets the certificate for a name of the shop's own, and leads customers who come by that name to their page and
  nowhere else. It hears only this computer: the app takes customers in and passes them on to it.
- **When it comes:** when the owner presses the button for it on the setup page, which says all this first. An app without such a name never
  fetches it.
- **Where it comes from:** its makers' own files at GitHub, as they are. The app knows the sum of each and throws anything else away.
- **Where it is:** in the folder `caddy` beside the app's settings, with its license. It runs only while the app does.

Caddy is a registered trademark of Stack Holdings GmbH, which has nothing to do with this app.

## Packages

| Package | Version | License |
|:--|:--|:--|
| @emnapi/runtime | 1.11.3 | MIT |
| @img/colour | 1.1.0 | MIT |
| @img/sharp-libvips-… | 1.3.5 | LGPL-3.0-or-later |
| @img/sharp-… | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later AND MIT |
| @img/sharp-… | 0.35.6 | Apache-2.0 AND LGPL-3.0-or-later |
| @img/sharp-… | 0.35.6 | Apache-2.0 |
| ansi-regex | 5.0.1 | MIT |
| ansi-styles | 4.3.0 | MIT |
| buffer-crc32 | 1.0.0 | MIT |
| yazl | 3.3.1 | MIT |
| camelcase | 5.3.1 | MIT |
| cliui | 6.0.0 | ISC |
| color-convert | 2.0.1 | MIT |
| color-name | 1.1.4 | MIT |
| decamelize | 1.2.0 | MIT |
| detect-libc | 2.1.2 | Apache-2.0 |
| dijkstrajs | 1.0.3 | MIT |
| emoji-regex | 8.0.0 | MIT |
| fflate | 0.8.4 | MIT |
| graceful-fs | 4.2.12 | BlueOak-1.0.0 |
| node-int64 | 0.4.0 | MIT |
| read-excel-file | 9.3.32 | MIT |
| saxen | 12.1.0 | MIT |
| unzipper-esm | 0.13.3 | MIT |
| worker-f | 0.1.27 | MIT |
| find-up | 4.1.0 | MIT |
| get-caller-file | 2.0.5 | ISC |
| is-fullwidth-code-point | 3.0.0 | MIT |
| locate-path | 5.0.0 | MIT |
| p-limit | 2.3.0 | MIT |
| p-locate | 4.1.0 | MIT |
| p-try | 2.2.0 | MIT |
| path-exists | 4.0.0 | MIT |
| pngjs | 5.0.0 | MIT |
| qrcode | 1.5.4 | MIT |
| require-directory | 2.1.1 | MIT |
| require-main-filename | 2.0.0 | ISC |
| semver | 7.8.6 | ISC |
| set-blocking | 2.0.0 | ISC |
| sharp | 0.35.6 | Apache-2.0 |
| string-width | 4.2.3 | MIT |
| strip-ansi | 6.0.1 | MIT |
| tslib | 2.9.1 | 0BSD |
| undici | 7.30.5 | MIT |
| which-module | 2.0.1 | ISC |
| wrap-ansi | 6.2.0 | MIT |
| y18n | 4.0.3 | ISC |
| yargs | 15.4.1 | MIT |
| yargs-parser | 18.1.3 | ISC |

`sharp` brings one package for the kind of computer it is on, and with it [libvips](https://github.com/libvips/libvips), the library that reads
and makes the pictures. That one is under the LGPL, and it is a file of its own that can be replaced with another.

The app's own tests also use this one, which `npm install --omit=dev` leaves out:

| Package | Version | License |
|:--|:--|:--|
| playwright-core | 1.61.1 | Apache-2.0 |

## What you bring yourself

[Recued](https://recued.com) needs to be running when you set up your shop. [Tailscale](https://tailscale.com) and
[Cloudflare](https://www.cloudflare.com) are services of others with terms of their own. The app uses them only when you choose to.
