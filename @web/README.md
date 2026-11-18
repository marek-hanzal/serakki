# Serakki Web

The public website owns its Vite/TanStack Start app, static publication, wiki
presentation and browser demos. It imports Game components and domain code and
runs the standalone WASM engine.

## Setup

Run inside `@web/` on macOS arm64 with mise and Xcode Command Line Tools. Node
and npm plus the standalone srvx CLI are pinned here. Prepare xmake and WASI SDK
through the [WASM module setup](../@wasm/README.md).

```bash
mise trust
mise install node npm npm:srvx
mise run install
```

Imported Game source uses Game's own npm dependencies. Prepare them once with
`mise exec -- npm --prefix ../@game ci` when setting up a fresh checkout. Web's lockfile,
dependency patches, Biome/Grit, Dependency Cruiser and TypeScript configuration
stay in this module.

Canonical inputs remain in their owners: `@game/`, `@wasm/` and `@engine/`, public
Markdown under `wiki/`, the authored `project/serakki-web` demo and the repository
legal/changelog documents. Repository `tools/` and a root npm project are not
required.

## Local workflow

```bash
mise run build
mise run preview
```

`build` depends on WASM compilation and the existing demo/publication preparation,
then runs `vite build --app`. `dev` performs the same preparation before starting
Vite with HMR. `preview` serves the prepared static site with srvx at
http://127.0.0.1:4173. After changing authored demo inputs, rerun preparation.

Use `mise run test` for Web tests or `mise run check` for tests, TypeScript,
Biome/Grit and the complete Web dependency graph. The individual checks remain
available as `typecheck`, `lint` and `deps`. From the repository root, use
`mise -C @web run <task>`.

Generated public/demo inputs live in `.out/site/`, production output in
`.out/build/`, development output in `.out/dev/` and tool caches in `.out/cache/`.
TanStack Start generates its native `src/routeTree.gen.ts`; the router imports
that output directly. Route generation belongs to the Start plugin.

`SERAKKI_APP_ORIGIN` selects the public origin for a build. For example, to use
another local preview port:

```bash
SERAKKI_APP_ORIGIN=http://127.0.0.1:4217 mise run build
mise run preview -- --port 4217
```

Deployment continues through the existing infrastructure-owned publication flow;
local build and preview do not publish anything.
