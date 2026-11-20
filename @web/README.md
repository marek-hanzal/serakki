# Serakki Web

The public website owns its Vite/TanStack Start app, static publication, wiki
presentation and browser demos. It imports Game and Studio components and domain code and
runs the standalone WASM engine.

## Setup

Run inside `@web/` on macOS arm64 with mise and Xcode Command Line Tools. Node
and npm plus the standalone srvx, sharp, cpy, rimraf and Pagefind CLIs are pinned here. Prepare the
[CLI module](../@cli/README.md) for native pack compilation and the
[WASM module](../@wasm/README.md) for browser demos.

```bash
mise trust
mise install node npm npm:srvx npm:sharp-cli npm:cpy-cli npm:rimraf npm:pagefind
mise run install
```

Imported Game and Studio source use their owning npm dependencies. Prepare both with
`mise -C ../@game run install` and `mise -C ../@studio run install` on a fresh checkout. Web's lockfile,
Biome/Grit, Dependency Cruiser and TypeScript configuration
stay in this module.

Vite and Vitest declare Web's source aliases directly: `~` imports Game production
source, `~studio` imports Studio production source, `~web` imports Web source, and Vitest's `~test` imports Web tests. They do
not import Game's bundler configuration. TypeScript registers only Web's generated
route tree in `src/router-register.d.ts`. Shared Studio routes narrow their IDs
to the consuming application's registered paths; each host supplies its own Studio
entry through the required provider. Electron contract types remain explicit
dependencies of reused Game source.

Web uses unpatched TanStack packages. Prerendered timestamps may change between
builds. The pinned upstream Router can leave rejected navigation promises pending;
this known limitation is accepted for the browser Studio demo.

Web owns its `vendor/jsquash-webp/` archive and test setup/fixtures under `test/`.
Its `~test` alias resolves locally. Engine-backed tests use the Web's WASM build;
Game dependencies consume production source, not Game's test support or vendor files.
Node image loading belongs to `test/engine-worker/support/`; production loads
the engine through the browser Worker. Node platform services are test dependencies.

The browser Studio exposes only its supported workspaces. Desktop MCP and Build
have no Web routes or view bundles; SQL analytics and SQLite WASM remain with
Studio's native MCP host. Nitro is a development dependency for Vite, local serving
and prerendering; publication ships only the generated client tree.

Canonical inputs remain in their owners: `@cli/`, `@game/`, `@studio/`, `@napi/`, `@wasm/` and `@engine/`, public
Markdown under `wiki/`, the authored `project/serakki-web` demo and the repository
legal/changelog documents.

## Local workflow

```bash
mise run build
mise run preview
```

`build` builds the CLI, compiles and validates `project/serakki-web` through its
native engine, stages public files, and builds WASM for the browser
demos before running `vite build --app`, then indexes the rendered wiki with Pagefind.
`dev` performs the same preparation before starting Vite with HMR and serves the
Pagefind index from the last build. Rebuild to refresh search; no development
indexer runs. `preview` serves the prepared static site with srvx
at http://127.0.0.1:4173. Restart `dev` after changing authored demo inputs.

`pack` runs the CLI `compile` task and `game build --project ../project/serakki-web`.
Nitro mounts that project's exact `build/` directory under
`/__packs/site/<pack SHA-256>/` in development and copies it into the static build.
The manifest and flat resource filenames stay unchanged. A changed pack gives
all its resources a new URL namespace.

`clean` removes `.out/site/` through rimraf before public staging.

`site.json` owns explicit resource, Board, gallery Item and production UID bindings.
Vite reads the CLI pack once and computes its hash and URL. The pure projection in
`build/site.ts` selects page metadata; `src/site-home` owns its runtime schema and
the single injected `siteContent` snapshot. Production never imports `build/`.
Titles can change freely; update bindings when replacing definitions
or resources with new UIDs. Gallery captions, Artwork and scale stay in the pack.

`media` follows `pack` and `clean` and runs the three sharp conversions declared in
`mise.toml`: the 1200 × 630 social PNG, the 1200 × 630 Unicorn JPEG on `#181221`,
and the 32 × 32 PNG favicon. Source UIDs come from `site.json`
and the pack's configured icon through mise's JSON templates. Outputs live in
`.out/site/public/media/`; Vite publishes them with the remaining public inputs.

`legal` follows `clean` and uses cpy-cli to copy the canonical root `EULA.md`
and `PRIVACY.md` into generated public output at `/legal/`. Third-party notices
belong to the Electron distribution; Web does not publish them or link to them.

EULA, Privacy, Changelog and public wiki articles compile into React components
through `@mdx-js/rollup` in Vite and Vitest. `format: "md"` retains plain Markdown
and omits embedded HTML; `remark-gfm` handles tables, `rehype-slug` owns heading IDs
and `rehype-mdx-toc` exports their table of contents. Internal wiki sources stay
outside compilation. These build dependencies belong to Web. Raw downloads
remain independent.

`wiki` follows `clean` and uses cpy-cli to publish `wiki/**/*.md` and
`wiki/llms.txt` under `/wiki/`, preserving source bytes, relative links and directory
structure. The single `!_internal/**` glob excludes the internal corpus. Maintain
the authored index when article titles, paths or the document inventory change.
Article components load together with the wiki route. Route loaders read their title and table of
contents; navigation stays in `wiki/navigation.json`. Existing relative Markdown
links map to Web routes only when rendered. The source downloads stay unchanged.
Pagefind indexes only rendered `.wiki-document` content under `/wiki/`, supplies
its stock modal search UI and publishes its own static assets under `/pagefind/`.

Use `mise run test` for Web tests or `mise run check` for tests, TypeScript,
Biome/Grit and the complete Web dependency graph. The individual checks remain
available as `typecheck`, `lint` and `deps`. From the repository root, use
`mise -C @web run <task>`.

Generated public files live in `.out/site/public/`; metadata is injected by Vite
without a generated JSON file. The compiled pack stays in `project/serakki-web/build/`. Production output lives in
`.out/build/`, development output in `.out/dev/` and tool caches in `.out/cache/`.
Nitro owns the output root and publishes the client under `client/`, using its
native `server/` output and server bundling defaults for prerendering.
Authored `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt` and the agent SVG
live in Vite's default `public/` directory. Maintain the two agent references
manually when product facts or links change. Nitro mounts generated
`.out/site/public/` alongside it; staging does not copy the authored public tree.
TanStack Start generates its native `src/routeTree.gen.ts`; the router imports
that output directly. Route generation belongs to the Start plugin.

`SERAKKI_APP_ORIGIN` selects the public origin for a build. For example, to use
another local preview port:

```bash
SERAKKI_APP_ORIGIN=http://127.0.0.1:4217 mise run build
mise run preview -- --port 4217
```

For publication, use `mise run web:deploy-dev` or `mise run web:deploy-prod` from
the repository root. [Infrastructure](../infra/README.md) selects credentials and
the public origin, runs this module's build, then plans and publishes the static
tree through Terraform. `web:plan-dev` and `web:plan-prod` prepare a plan for review;
keep the output unchanged until applying it. Local build and preview do not publish.
