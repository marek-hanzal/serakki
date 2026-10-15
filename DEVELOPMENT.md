# Serakki development

[`Argcfile.sh`](Argcfile.sh) owns every repository command; use `argc --help`
and `argc <command> --help` for current arguments. [`mise.toml`](mise.toml)
pins the toolchain. There are no repository npm scripts.

`mise install` runs `argc install` through its postinstall hook. That command
installs the exact JavaScript dependencies and the pinned Terraform provider
binaries on macOS arm64/amd64 and Linux amd64. Other hosts install JavaScript
dependencies and report the unavailable provider distribution. No cloud
credentials or infrastructure operations are involved. To repeat project
installation directly, run `argc install`; mise reports failed hooks as warnings,
while the direct command returns a failure. CI disables hooks during toolchain
setup so its dependency cache is restored before installation.

## Web infrastructure and deployment

[`infra/README.md`](infra/README.md) owns Terraform, Bunny S3/CDN/DNS, Neon projects,
SOPS credentials and the `dev`/`prod` Frankfurt environments. `argc infra-check`
validates isolated configuration and mocked plans without cloud credentials.

[`web/README.md`](web/README.md) maps `site`, `my`, `studio`, `game` and `api`.
`argc web-build dev|prod` builds the site, My, Game, Studio, bundled Neon API and
standalone migration artifact, including canonical Serakki/Mini static media and
metadata in separate Pack output. Game/Site builds contain no hosted gameplay
media. Local publication admission hashes all seven target manifests, validates
pack bodies and the exact readiness receipt, and writes credential-free
`deployment.json`. `argc deploy dev|prod` builds all targets before Terraform
apply. Terraform runs the migration before Function deployment and owns static
file-set upload, readiness receipt, channel metadata, HTML, native Bunny purge
requests and filtered project cleanup in its dependency graph.
`argc web-publish-plan dev|prod` aliases the complete `infra-plan` for an already
prepared build; it refreshes infrastructure/publication state without apply,
upload or purge. There is no separate publisher build or publication command.
The four pinned host provider artifacts are verified before schema/runtime
operations; state/output reads need no provider binaries. `argc install` downloads
their macOS arm64/amd64 or Linux amd64 GitHub Release binaries into the local
mirror; no provider source checkout or Go toolchain is required.
`argc infra-provider-install` repeats only provider installation when repairing
or changing a pin. `argc web-smoke dev|prod` checks public HTTPS and anonymous
channel access/denial after deployment. The public site keeps its `website-*`
development commands. Deployment runs locally through `argc deploy`; GitHub Pages
and its workflow are retired.

`argc preview-web` builds the current checkout inside Docker and starts Site,
My, Game, Studio and the canonical API against cloud **dev**. This preview is
macOS-only. Docker Desktop (or another running Docker engine) and Portless
must be available on the host.
Existing SOPS credentials, initialized dev Terraform state and the pinned
provider mirrors are reused; no credentials need manual copying. The command
never applies Terraform or publishes/activates a game catalog.

Open `https://serakki.localhost:1355`, `https://my.serakki.localhost:1355`,
`https://game.serakki.localhost:1355` or `https://studio.serakki.localhost:1355`.
The local API is `https://api.serakki.localhost:1355/api`. Portless owns HTTPS
and automatic host synchronization, including Safari/system resolver support;
first use may ask for local certificate authorization and a macOS administrator
dialog to synchronize hostnames. Those stable loopback entries remain for later
runs; no manual editing is needed. There is no manual
DNS or per-app port setup. Ctrl+C removes this run's containers and aliases,
while retaining the shared Portless proxy and Docker build caches.

One image runs separate frontend and API containers. Only API receives the dev
database/S3/Auth configuration, read from Terraform state after the credential-free
build. It runs the same migration artifact before opening HTTP. Project/save edits
affect cloud dev. Game catalog and media remain the active cloud publication;
the landing's source-built Pack is served locally under `/__packs/`. The API uses managed Auth for account entry and product admission. Local HTTPS
origins must be included in the environment's configured Auth redirect origins. `infra/preview/Dockerfile.dockerignore`
allows only build inputs, excluding host dependencies, environment files and
infrastructure state/secrets. No application dependencies are installed on the host.

For fully local hosted development, run `argc web-prepare local` once. Start an isolated
PostgreSQL 17 server with `argc web-test-db-start --bin <PostgreSQL bin directory>`;
its printed DATABASE_URL points only at localhost port 55433. This local database
includes a minimal `neon_auth.user(id uuid)` fixture for migration foreign keys;
it does not provide an Auth service or account creation. PostgreSQL regressions
use separate disposable databases and require the local role to have `CREATEDB`.
Stop it afterward
with `argc web-test-db-stop --bin <directory>`. `argc web-api-preview` uses an
explicit direct DATABASE_URL and S3 environment. It builds and runs the migration
artifact before building the API and opening its listener on port 4177. Kysely
owns migration history and SQL; there is no separate migration command.
`argc web-target-preview my|game|studio` builds current source and serves ports
4174/4175/4176 against that API, all at `http://127.0.0.1`.
Run `argc web-pack-preview` in another terminal to serve prepared public packs
with CORS on port 4178. Premium port 4179 returns 403 until access issuance
is implemented. Fully local previews have no Auth service: registration,
login and product data fail closed unless real managed-Auth configuration and
trusted HTTPS origins are supplied. Prefer `argc preview-web` for the authenticated
flow against cloud dev. The old anonymous `web-local-activate` command has been
removed; catalog activation needs a separate mechanism. Generated resources
require a configured S3 endpoint.
`argc web-target-build dev|prod|local my|game|studio|api` is the focused build/typecheck
command; `web-prepare` supplies the API publication input. Start builds stage
server/client artifacts under `.out/web-build/<environment>/<target>` and publish
only client bytes to `.out/web/<environment>/<target>`. SPA-only roots materialize
`index.html` from the emitted shell; prerendered roots keep their own HTML.
`argc web-static-preview <site|my|game|studio> <client-directory> --port <port>`
serves an existing build with the same fallback policy as Docker preview. These prepare/build/preview commands do not load provider credentials; `deploy`
performs the remote infrastructure and publication operations. The current hosted composition
requires managed login but still shares persisted data among authenticated users; [`web/README.md`](web/README.md) owns its exact
capability and data boundaries.

## Local development and CLI

Start with the setup in [`README.md`](README.md). Make changes, run focused checks, and use a real application build for UI verification. HMR is not required.

`argc dc` checks the dependency graph; `argc jscpd` checks duplicate
code across `src/` and all hosted targets with the same rules used by `argc check`.

```bash
argc preview-cli --build -- --help
argc utils -- --help
```

The first command builds the current product CLI. After that build, drill into
its commands with `argc preview-cli -- <command> --help`. The CLI defaults to
the current directory; authoring and resource import are documented in
[`CONFIG.md`](CONFIG.md). Repository utilities run from source and are excluded
from shipped applications.

`editor import` works standalone. A running desktop application takes
over the import through its local API so an open Editor sees the new resources
automatically. No MCP connection or manual Refresh is needed. The private
`~/.serakki/editor/runtime.json` advertises the process, port and authentication
token; it is removed on normal shutdown. A failed dispatched import is reported
without retrying, since it may already have committed.

Set `SERAKKI_DATA_ROOT` before launching desktop or CLI to replace the default
`~/.serakki` root, including Game data, Editor catalog and runtime metadata,
preferences, and diagnostics:

```bash
SERAKKI_DATA_ROOT="$HOME/serakki-sandbox" argc preview-macos --build
SERAKKI_DATA_ROOT="$HOME/serakki-sandbox" argc preview-cli -- project list
```

The value is the data root itself; `.serakki` is not appended. Relative paths
resolve against the process working directory; use an absolute path when sharing
the root between desktop and CLI. Empty values fail. Existing data is not moved.
Hard reset clears the selected root. This setting leaves Chromium storage and
Electron's single-instance admission unchanged.

## Project selection and previews

Repository commands default to `game/serakki`; `--project <path>` selects another
portable project. `--mini <name>` selects `game/<name>` and Mini mode for build
or macOS preview:

```bash
argc preview-macos --build
argc preview-macos --build --install
argc preview-macos --build --install "$HOME/Applications"
argc preview-macos --build --mini serakki-mini
SERAKKI_MODE=mini argc build --project game/serakki-mini
```

Always pass `--build` to preview the current source. Mini launches a fresh
process and shares regular preview output and user data paths. Use a distinct
`--port` for concurrent previews; return to the regular application with
`argc preview-macos --build`. macOS preview accepts `--skip-game` when no
bundled game is needed.

`--headless` is an application mode: it starts the same Start backend and built
frontend without an Electron window. Open the printed localhost address in a
regular browser. Desktop and browser share projects, catalog, preferences and
save/load behavior through the same HTTP/SSE client; native OS actions are omitted.
Each backend admits one active application session. Opening another tab or native
renderer replaces the previous session, which stops and discards unsaved changes.
The retired renderer shows `/session-replaced`; opening or reloading that page
does not claim ownership. Its Continue here action explicitly opens a new session.

```bash
argc preview-macos --build --headless --port 32310
```

Packaged applications accept `--headless` and `--port` directly on every platform.
Only one process should own a data root. For isolated parallel runs, select a
separate `SERAKKI_DATA_ROOT` and port. To target a separately hosted API, build the
frontend with `VITE_SERAKKI_API_URL` set to its complete API base URL (including
`/api`); that deployment supplies its authentication and CORS policy. No alternate
save or project client is needed.

Use `--install` to copy the complete build bundle to
`/Applications/Serakki Preview.app`, replacing the previous preview, and launch
that installed copy. The released `Serakki.app` remains untouched.
An optional directory selects another location;
relative directories resolve from the current checkout. Installation inside
`.out/desktop` is rejected. Installed previews keep their server modules, client
assets and bundled game directories when later builds or CLI imports clean desktop
output. Without `--install`, preview still launches from the shared build output.

Close the installed application before installing another preview into the same
directory. The command does not check running processes or ports before replacing
the bundle; a port clash at startup cannot protect files already replaced.
Installation preserves the existing application identity, user data and launch
arguments, including `--port` and Mini mode.

## Checks and packaging

Run `argc test <paths...>` for focused regression feedback, `argc typecheck`
for types, and `argc check` for the complete repository gate.

`argc build` compiles the desktop and prepares the selected game directory.
`argc game-build` uses the compiled CLI to build and stage only the game;
`argc preview-cli --build -- game build <directory>` builds an optimized copy at
`<directory>/build/`. The copy retains the portable project format. Artwork
preparation reuses a best-effort cache keyed only by input bytes; fresh config,
sidecars and references are validated on every build.

Packaging stages the default at `.out/desktop/game/default/` and embeds the
complete tree in the application's `game/` resources. Default full Serakki
builds also include `game/serakki-mini` under `additional/<encoded-package-id>/`;
Mini and custom-project builds retain their selected default. Only `default/`
designates the default; additional directories are available through Your games.
Build and preview stop when preparation or admission fails.

Native packaging commands are `argc package-macos`, `argc package-windows`,
`argc package-linux`, and `argc package-linux-arm64`. They normally clean and
compile the desktop. `--reuse-desktop` packages the current compiled output
without recompilation. Release jobs use `argc desktop-archive <file>` and
`argc desktop-restore <file>` to transport compiled output, preserving file
modes and verifying entrypoints and the exact CLI version. The build also copies
the canonical `EULA.md` and `PRIVACY.md` unchanged into `.out/desktop/legal/`.
Archive/restore requires and transports both files; each native package includes
them in its `licenses/` resources and verifies their bytes alongside the staged
game directories. The website pre-renders these same Markdown documents as native HTML.
Mini has no first-run EULA dialog: the official website presents the notice before
download.

## Release

Start from clean `main` containing `origin/main`. Existing `changelog/<ref>.md`
files must be committed, using the full tag in the filename:

```bash
argc release v0.5.3
argc release v0.5.3 --wait
```

When the changelog is missing, the command copies `changelog/TEMPLATE.md`,
opens `$EDITOR` (include any flag needed to wait), and asks `Y/n` after editing.
Cancelling keeps the draft without starting the release or changing the version.

With either a new or existing changelog, the command writes the ref's version
(without `v`) to `package.json` and `package-lock.json`, then commits those files
and any new changelog using the changelog's exact text as the commit message.
It skips an empty commit when retrying an unchanged release. `package.json` owns
the application version; GHA stamps the selected game projects during build.
The command creates or verifies the immutable tag, atomically pushes `main`
and the tag, dispatches GHA, and prints its exact run URL. `--wait` waits through
builds and both publications and returns the hosted result. GHA owns building,
packaging, and publication; the local command transfers no artifacts.
Tag pushes alone do not start Release.

The source release uses the unchanged tagged changelog as its body. Public Mini
notes prepend the website download/sharing notice to that same changelog. Both use
the tag alone as the title. [`changelog/README.md`](changelog/README.md) owns
release-note conventions. [`.github/workflows/release.yml`](.github/workflows/release.yml)
owns the game/platform matrix; add a game there as one project/mode pair.
The full application embeds the same canonical Mini game tree as the standalone
Mini application. GitHub Releases publish only application installers and portable
binaries; standard tar archives transport game directories between release jobs. The
source repository publishes applications for every game, while `marek-hanzal/serakki-game`
receives only the Mini application. Configure `SERAKKI_GAME_RELEASE_TOKEN` in the source
repository with Contents write access only to that public repository.

Release creates or resumes its run's unpublished source draft before compilation. Native
packaging jobs upload installers directly into that draft; the game/platform matrix
also defines the exact expected asset names and extensions. Publication requires
every packaging job to succeed and every expected asset to be fully uploaded and
nonempty, with no extra assets. Mini downloads only its exact installer names from
the published source release and checks SHA-256 digests and sizes before publishing
identical bytes through a public draft.

Compiled applications and canonical game-directory tar archives are temporary assets in the same unpublished
source draft, with names scoped to its run ID. Native packaging downloads those exact
assets. Actions artifacts
are not used. Publication first admits the complete
installer matrix, deletes only that run's named internal assets, and rechecks that exactly
the installers remain before making the draft public.

Failed uploads leave drafts unpublished with their handoffs available for retry.
Rerun failed jobs rather than dispatching a new run.
Uploads may replace only draft assets; publication retries verify an already
published release without replacing its assets. If source publication succeeded
but Mini failed, rerun the failed Mini job. A fresh dispatch refuses an already
published source tag before building. A partially completed handoff deletion can be
retried without rebuilding; already deleted internal assets are not required for
publication. After source publication, Mini retries use the published installers.

The source draft title includes its run ID until publication sets the tag alone.
A new dispatch cannot take over another run's unfinished draft: retry the original
run, or discard its unpublished draft before starting again.
This prevents packages from different canonical build runs from being mixed.

[`ARCHITECTURE.md`](ARCHITECTURE.md#hosted-validation-and-delivery) owns staging,
hosted validation, caches, and distribution boundaries.
[`VERSION.md`](VERSION.md) owns compatibility and portable project fields.

`argc game-cache-artwork --project game/serakki` prepares only missing 512px
Artwork derivatives in `.serakki-cache/artwork`; it does not compile config,
build the application or output directory. The **Media cache** workflow seeds
Serakki, Mini and web media on `main`; Serakki and Mini also seed Artwork.
Exact seed hits are lookup-only and download no media, dependencies or toolchain.
Only default-branch entries are shared across release tags. Custom projects use
manual Game validation and populate original-media cache when used.

Original AVIF/Ogg bodies are cached together per project by exact Git path/mode/blob
identity. Small JSON, sidecars and Notes always come from the selected checkout.
JSON/title/version changes reuse the same binary snapshot. Media changes create a
new whole snapshot; no per-resource transport cache or stale-source fallback exists.

The shared dependency action uses OS/architecture, toolchain, normalized lock and
manifest including install policy. Only root application versions are ignored.
Dependency warmers seed all four native platforms on `main`; test shards and release
jobs restore without duplicate uploads.

Release restores Artwork derivatives before fresh preparation and saves additions.
Transport snapshots use the project and authored AVIF identities; a changed source
set may restore a prior snapshot for that project. Each derivative uses only the
input image's SHA-256, with a marker for an unchanged small source. Hits skip
metadata decoding and encoding. The cache is best effort; discard it when conversion
rules change. Config compilation, directory preparation and verification still run
on every release. Each release project builds its game on one prepare runner;
native packaging reuses exact handoffs.

## Website

`game/serakki-web` is the website's authored project. Edit it in the Editor.

The Linux App gate and Website delivery restore this project through the shared
original-media action. A miss fetches the selected project bodies without removing
the caller's other sparse sources; native checks and test shards retain no game tree.
The App gate restores and saves ordinary
`game/serakki-web/.serakki-cache/artwork` through the shared Artwork cache action.
Every run still validates current config and builds its browser outputs.

Web preparation builds the private project through the ordinary game builder and
publishes that exact pack.json and flat media under `.out/website-playground`.
Desktop, hosted Mini and the landing use the same compiled configuration schema
and media filenames. Publication performs no image conversion or config
serialization. Artwork keeps the Build 512px ceiling; Images and audio keep source
bytes. Document-specific social images and favicons remain separate website assets.
Game resource preparation and website media publication run at most four
resource operations concurrently, retaining source order. Accepted native writes
settle before a failed or interrupted batch returns. Game Build prepares
`build/` as one compiled pack.json plus flat UID-named media and preserves unchanged output files. Editor projects remain private authoring inputs; Game only accepts Build output.
It removes obsolete output files after preparing the current source set.
Keep project sources unchanged and do not overlap builds or authoring writes
until Build settles; it uses no project lock. A failed build may leave partial
output, which is never admitted for bundled publication.

- `argc website-prepare` validates the project and generates web input/media.
- `argc website-dev` builds current source and serves all three Start builds on
  http://127.0.0.1:4173/. Restart it after source changes; there is no HMR.
- `argc website-format` formats only website source and build tooling.
- `argc website-build` prepares input, prerenders the four public documents and
  Board frame, builds the independent Start Editor frame and typechecks their sources.
- `argc website-check` runs Biome, build/typecheck, Dependency Cruiser and jscpd.
- `argc website-preview --port 4175` builds and serves `.out/website/client` with a
  static host with the same document fallback policy as hosted delivery. Native
  public links and documents work without JavaScript.

After editing the source project during a running dev session, restart
`argc website-dev`. Each Start build captures the generated data when it loads its configuration. The Introduction JSON and named Template/Item/Line contracts are documented in [web/site/README.md](web/site/README.md).
Invalid Introduction JSON or missing Image resources stop the build. Missing Board or production placements appear as diagnostics at their page slots and build warnings. Normal game
builds and the application do not depend on website content.

Publish the current checkout locally with `argc deploy dev` or `argc deploy prod`.
Each command builds `game/serakki-web` and all hosted targets, then shows
Terraform's interactive plan and applies its infrastructure/publication graph.
Assets precede receipt, channel metadata and HTML; native Bunny purge acceptance
precedes filtered project cleanup. CDN propagation is eventual after accepted
purge requests. Keep one deployment running at a time across both environments.
Run `argc web-smoke <environment>` and `argc api-smoke <environment>` afterward.
Local website builds reuse the project's ordinary `.serakki-cache/artwork`;
there is no separate game-media rendition cache. Source pushes and game releases do not
publish web targets. The site assumes origin-root hosting at
https://serakki.dev/; subpath hosting requires coordinated URL/base/SEO changes.
