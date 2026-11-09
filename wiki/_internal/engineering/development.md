# Serakki development

[`Argcfile.sh`](../../../Argcfile.sh) owns every repository command; use `argc --help`
and `argc <command> --help` for current arguments. [`mise.toml`](../../../mise.toml)
pins the toolchain. npm applies `patchedDependencies` during installation, including
`--ignore-scripts`, and aborts when a pinned patch cannot apply. `postinstall` only
prepares Electron; repository tasks use argc.

The pinned History/Router patches settle a rejected push or replace navigation
without settling an older accepted load. History reports its existing blocker
decision to that exact Router commit; blockers and later requests retain their
own admission. Keep the source, ESM/CJS outputs and History types together when
upgrading these packages.

Electron Builder 26.x uses scoped npm overrides for current ASAR/Universal and
proxy dependencies, keeping obsolete glob and logging packages out of the tree.
ASAR 4 and Universal 3 move together because Universal 2 expects ASAR's removed
default export. The Squirrel peer is optional through `packageExtensions`: our
Windows target is NSIS, so its unused installer and temporary-file dependencies
are not installed. These repairs stay local to the packager's dependency tree.
`global-agent` 4.1.7 preserves native Node HTTPS TLS options upstream, so it needs
no local patch.

Koffi 3 ships native binaries in platform packages. Before packaging, the existing
`beforeBuild` hook downloads the exact target archive pinned in `package-lock.json`,
verifies its SHA-512 integrity and extracts only its native binary. This supports
macOS arm64 and Windows x64 independently of the builder host. Packaging therefore
requires access to that locked archive; game execution remains offline. The
package includes Koffi’s JS/CJS loader and the selected binary at its documented
fallback path. Post-pack verification compares those bytes before signing.

The Board renderer uses pinned Three.js WebGPU through its public node-material and render-pipeline
APIs. It requires a WebGPU adapter and verifies the selected backend. On upgrade, exercise real
Electron Board close/reopen, sibling canvases, cold map retirement, drag capture, native mask
blending and output composition. Cache leases own shared textures; each scene owns its private
materials, geometries and targets. There is no renderer-internals patch or backend fallback.

`mise install` runs `argc install` through its postinstall hook. That command
installs the exact JavaScript dependencies and the pinned Terraform provider
binaries on macOS arm64/amd64 and Linux amd64. Other hosts install JavaScript
dependencies and report the unavailable provider distribution. No cloud
credentials or infrastructure operations are involved. To repeat project
installation directly, run `argc install`; mise reports failed hooks as warnings,
while the direct command returns a failure.

## Local validation

Validation, release and deployment run locally. GitHub Actions are retired; no
repository workflow, Actions cache or uploaded artifact supplies product inputs.
Run focused tests during implementation and the complete repository gate as an
explicit local workflow step before release or deployment:

```bash
argc check --project game/serakki --project game/serakki-mini
```

The `release` and `deploy` commands do not invoke this complete gate automatically.

For authored configuration and resource-reference validation without a Build, use
`argc game-validate --project <path>`. `argc test --project platform` runs the
selected native filesystem, subprocess and portable-I/O regressions on the current
host. Run that subset on other supported operating systems when available and
record unavailable platforms; a local Mac result does not establish Windows or
Linux behavior. [`TESTING.md`](testing.md) owns test scope and evidence.

## Experimental Rust engine

The standalone [`engine-rust`](../../../engine-rust/README.md) backend is opt-in. Its
own `mise.toml` pins Rust independently of the application toolchain. Run:

```bash
argc rust-setup
argc rust-check
argc rust-shadow
```

Setup installs the WASM target, rustfmt/Clippy and a `wasm-bindgen` CLI matching the
crate's exact dependency. Cargo's lockfile is tracked. Tool binaries, native/WASM
builds, browser and Node bindings and comparison results stay under
`.out/engine-rust/`. Initial CLI installation compiles Rust dependencies.

`argc rust-format` formats this experiment. `argc rust-build` emits scalar and SIMD
WASM variants for Node and browsers. `argc rust-shadow` builds them and typechecks the
replay entrypoints. It uses the scalar Node artifact to compare current TS controls,
paid Production starts, Job completion, Intervals,
Atmosphere and all Outcome variants through fixed-step replay, including State and ordered events
with Rust/WASM over shared synthetic content. It does not launch or alter
the active Game. Standalone replay does not establish browser/Electron Worker execution
or performance. The ordinary application check does not require Rust yet.

`argc rust-benchmark` compares the current TS reference and release WASM on the fixed
synthetic engine matrix. It builds a dedicated Node runner, verifies every preflight
State/event step, then times both kernels sequentially in fresh processes with reversed
backend order. The complete matrix atomically replaces `benchmark/engine.md`; optional
case names (for example `argc rust-benchmark eight-hubs`) keep a focused report only under
`.out/engine-rust/benchmark/`. It measures continuation from one shared post-setup
checkpoint, separately recording core apply and full snapshot JSON costs. See the
[experiment contract](../../../engine-rust/README.md#paired-performance-experiment)
for initialization, validation and timing limits. Stop other CPU work before measuring.

`argc rust-profile <run-directory> <scenario>` samples the release WASM from an existing
frozen paired run without rebuilding it. Raw V8 CPU profiles, result JSON and pre/post
artifact hashes stay under `.out/engine-rust/profile/`. Separate engine, serialization,
JS validation and setup stacks; use a fresh unprofiled paired run for latency comparisons.

To load the Rust shadow beside the authoritative TS engine in the application's actual Worker:

```bash
argc dev --rust-shadow --project game/serakki
argc dev-web --rust-shadow
```

These flags run `argc rust-build` and enable `SERAKKI_RUST_SHADOW=1` for that launch.
Other application builds can use the same environment variable after preparing artifacts
with `argc rust-build`. The opted-in Vite pipeline emits both browser WASM variants with
URLs relative to the Worker chunk. The Worker selects SIMD by capability and keeps scalar
WASM as an initialization fallback. Disabled builds do not read generated Rust artifacts.
Relaunch with the flag after Rust source changes to replace the Worker's loaded WASM.

## Application builds and infrastructure

One root Start app owns public, `/my` and `/desktop` routes. `argc build-web`
prepares authored landing inputs and compiles the cloud client plus standard Node
Fetch server into `.out/web-build/{client,server}` for local HTTPS preview. It
accepts no environment argument and needs no cloud credentials or DATABASE_URL.
The local application uses https://serakki.localhost:1355 and the configured dev
pack/CDN origins. `build-desktop` instead builds Start with the native filesystem
backend under `.output/` for Electron; Start compilation is an internal step.

Local and Terraform builds share the same disposable `.out/web-build/` directory.
Each build removes the preceding application before preparing its replacement.
The last build owns the bytes: do not build/deploy concurrently, and after a
Terraform build run `argc build-web` again before local preview. Preview does not
identify or repair a deployment-configured build.

`argc deploy <workspace>` is the complete deployment entrypoint, including first setup. By default it first rebuilds and verifies all four desktop installers from current source, then prepares that workspace's private age identity, requests missing/rejected account keys, saves them in `infra/secrets.<workspace>.enc.json`, prepares the shared state backend/providers and requested workspace, then runs Terraform mail registration followed by the complete application apply. No credentials fall back to dev, prod or a shared secret file. `argc infra-init <workspace>` performs only the preparation. The supplied `STRIPE_API_KEY` determines the Stripe account/mode independently of the Terraform workspace; setup also preserves and requests `STRIPE_PUBLIC_KEY` for the planned integrated checkout. The complete Terraform graph runs one credential-free compiler during plan, using explicit origins, mode and source projects. It builds unprepared official games or admits the current Builds handed off by this deploy, projects the authored website for cloud delivery, builds the root Start application and the standalone migration, then admits the exact output files. HCL maps original compiler paths to Site/CDN/Public/Premium/Community, creates the API ZIP and owns migration, upload, Function deployment, purge and cleanup. There is no intermediate deployment manifest to reuse and no separate web packaging command.

`argc deploy dev --skip-binaries` deploys current hosted sources without building, uploading or purging desktop installers. Existing installer objects and Terraform identities remain untouched. The command selects the hosted publication dependency graph and does not reuse a desktop `prepared` map; the compiler builds current sources. Its explicit `publish_binaries=false` guard rejects any accidental installer reconciliation.

Build may repeat on every plan. With deterministic output bytes, unchanged configuration and no remote drift, Terraform plans no deployment writes or purges. Content hashes drive uploads and API deployment; failed purges remain retryable. `argc infra-plan <workspace>` performs the same compilation on an initialized workspace with registered mail and saves a private plan/graph for inspection; it makes no cloud writes. Applying a saved plan needs its local artifacts to remain unchanged; `argc deploy` builds the complete desktop matrix before its own current interactive Terraform plan.

[`infra/README.md`](../../../infra/README.md) owns Terraform, SOPS, pinned providers and workspace configuration. To add `beta`, first provide its complete `infra/workspace.json` entry with explicit origins, DNS, Neon organization and other deployment settings; `argc deploy beta` then requests its own keys and initializes the workspace. An unknown workspace fails before secret or cloud access and lists available configured names. Setup never clones another workspace's configuration or credentials. The dev deployment is the hosted verification environment. Cloud Game reads current admitted packs from trusted S3 sources; Hub reads public static catalogue snapshots. PostgreSQL has no game catalog, publication candidate or storage index. Game content changes require no compiled API catalog or SQL activation.

Terraform publishes active Stripe offers after applying Stripe Products and generates
each `catalog/games.json` from all current packs in its actual storage channel,
including Community. Changed managed manifests settle before generation; all three
channels must admit before any card upload. S3 Sync owns exact artifact hashes and
native retryable URL purges complete before application HTML publication. A failed
read, upload or purge fails deployment; stable bytes and no remote drift request no
writes or purges. No separate post-deploy command is required.
`argc game-catalog-refresh <workspace>` remains an explicit maintenance operation
for out-of-band pack changes, without building or calling Neon. Personal licenses remain live
through the authenticated API. Open `POST /api/catalog/refresh` also publishes
the same JSONs without purge. It admits one global attempt per five minutes,
returns429 with `Retry-After: 300` for excess attempts and uses current CDN freshness. See [catalogue publication](../../../infra/README.md#public-catalogue-publication).

For ongoing web work, run the current source with HMR:

```bash
argc dev-web
```

Select another portable project for the local Studio demo and playground:

```bash
argc dev-web --project path/to/portable-playground
```

The default remains `game/serakki-web`. The selected project must include the
website's named Artwork/Image roles. Mini's gameplay project does not include that
library: use a prepared preview copy with Mini's unchanged config and the existing
website role resources. Selecting a project does not modify or migrate it.

This prepares the selected project's authored assets once, then runs the root Start app's
Vite development server at https://serakki.localhost:1355. Source and stylesheet
edits update through HMR without compiling the production application. Auth and
protected pages use the same deployed dev runtime configuration as `preview-web`.
The dev server uses same-origin module URLs and its own `.out/web-dev` output,
so prepared application documents cannot shadow source routes. Its isolated
`.out/cache/vite-start` dependency cache keeps concurrent Vite tools from replacing
the application's optimized dependencies. Generated `.out`
and `.output` files do not trigger source-page reloads.
Website preparation and the HTTPS proxy receive no runtime credentials; only the
application child loads them. Restart this command after changing authored
Serakki Web resources. Dev and preview share one local route; stop the current
run before starting the other.

For production-output verification, build and preview remain separate operations:

```bash
argc build-web
argc preview-web
```

`argc preview-web` runs the existing `.out/web-build/` application against cloud
dev at https://serakki.localhost:1355. Missing server, landing document or SPA
shell fails with a build instruction before secrets/state access or proxy startup.
Preview neither builds nor runs migrations. Portless owns the loopback port,
process lifetime and HTTPS route; only its application child decrypts
`infra/secrets.dev.enc.json` and reads the configured dev Terraform state.
That child receives the deployed dev
runtime configuration and opens the prepared Start listener. Portless and
configured Auth trusted origins are required on macOS; Docker is not used.
Project/save edits affect dev; the local landing pack stays under `/__packs`.
Ctrl+C retires this run's server/route and retains the shared proxy/cache. Server
output streams directly to the terminal. After source or authored input changes,
repeat build then preview; HMR is not required.

Run `argc deploy dev` after schema or hosted runtime-configuration changes.
Terraform alone executes the production migration runner during apply. Preview
requires complete deployed configuration and reports missing settings before
opening its listener; it never repairs dev database schema or infrastructure.
Do not overwrite artifacts between a saved Terraform plan and its apply.

Use `argc --help` for exact current arguments.

## Local development and CLI

Start with the setup in [`README.md`](../../../README.md). `argc dev --control --project game/serakki --project game/serakki-mini` enables the loopback Chromium control endpoint for Electron development. Make changes, run focused checks, and use a real application build for UI verification. HMR is not required.

Native **Dev / Development** Settings are opt-in through `--dev`, including in
ordinary packaged Full and Mini builds. A normal launch hides the entire tab and
redirects direct `/desktop/settings/dev` entry to Common Settings. Its inventory
is CLI installation, shell completion, opening diagnostic logs, opening the data
folder and resetting all application data. These controls stay in that section;
Studio authoring and its MCP, ordinary Settings, player Cheat tools and existing
incident/recovery screens retain their current behavior. The standalone CLI also
remains usable independently of its Settings installation shortcut.

`--dev` is read once in Electron main and carried through the trusted bridge into
the renderer host. It is never saved, does not enable save-scoped cheats, and is
independent of application edition, deployment environment and `--steam`.
Restart without it to hide the section again. It does not open a debugging port:
the unpackaged `--control` flow remains separate. Hosted web routes do not expose
this native Settings section and have no new mode or launch option.

```bash
argc dev --dev --control --project game/serakki --project game/serakki-mini
argc preview-macos --dev
argc preview-macos --app ".out/preview/macos/mini/mac-arm64/Serakki Mini Preview.app" --steam --dev
```

Preview still requires a fresh explicit build first. Close the running copy
before switching launch mode; bringing an existing process to the foreground
does not change its mode. Steam launch options may likewise combine `--steam
--dev`; leave `--dev` out of default player launch options.

`argc format` formats source and Terraform; path filters apply to the selected files or directories. `argc test --project platform` selects the explicit native-boundary TS tests owned by `vitest.config.ts`. The default test run includes all projects once.

`argc dc` checks the dependency graph; `argc jscpd` checks duplicate
code across `src/`, `electron/` and `shared/` with the same rules used by `argc check`.

`argc dead-code` writes the review overview to `.out/dead-code/report.md`.
Pass a repository-relative file or directory, for example
`argc dead-code src/game-worker`, to write all matching candidates to
`.out/dead-code/scoped.md`. `argc dead-code .` writes the full detail. All runs
inspect references across the TypeScript application, including Electron, CLI, Worker and tooling
entrypoints. Tests appear as separate evidence and do not make a production
symbol live. Rust and its experiment tooling are outside this analysis.

`argc check` generates the repository-wide overview before its existing checks. Findings
are advisory. If analysis fails, the report records the failure, `argc check`
continues with a warning, and the standalone command returns an error.
Confirm dynamic and data-driven uses at the owning boundary before deleting a
candidate. The scan covers top-level declarations, local callables and explicitly
typed members. A reference inside a reachable module can still come from a
function that never runs.

```bash
argc build-cli
argc preview-cli -- --help
argc utils -- --help
```

`build-cli` compiles only the product CLI into `.out/cli/serakki.mjs`, independently
of Start, Electron and bundled game preparation. `preview-cli` runs that exact
prepared output and fails if it is missing. After an explicit build, drill into
its commands with `argc preview-cli -- <command> --help`. The CLI defaults to
the current directory; authoring and resource import are documented in
[`CONFIG.md`](../engine/config.md). Repository utilities run from source and are excluded
from shipped applications.
Mini retains the functional bundled CLI. Its Settings hide command installation
and shell completion controls.

`studio import` works standalone. A running desktop application takes
over the import through its local API so an open Studio sees the new resources
automatically. No MCP connection or manual Refresh is needed. The private
`~/.serakki/studio/runtime.json` advertises the process, port and authentication
token; it is removed on normal shutdown. A failed dispatched import is reported
without retrying, since it may already have committed.

Use `--data <directory>` on desktop or CLI to select the exact user-data root,
including Game data, Studio catalog and runtime metadata, preferences, and diagnostics:

```bash
argc build-macos --project game/serakki --project game/serakki-mini
argc preview-macos --data "$HOME/serakki-sandbox" --port 32342
argc preview-cli -- --data "$HOME/serakki-sandbox" project list
```

The path is the root itself; no suffix is appended. Relative paths resolve against
the process working directory; use an absolute path when sharing desktop and CLI
storage. Empty or repeated `--data` values fail. There is no environment override.
Existing data is not moved. Hard reset clears only the selected root and refuses
a different root after relaunch. External Studio projects and private Chromium
storage retain their own locations.

For local MCP, open a Studio project, enable **Local MCP**, and connect Codex
to `http://127.0.0.1:32310/api/mcp` (or the selected launch port). MCP has no
authentication or Host/Origin restrictions. The application manages no tunnel
or remote credentials. For an external client, run ngrok separately:

```bash
ngrok http http://127.0.0.1:32310
```

Connect the external client to the printed HTTPS address followed by `/api/mcp`.
MCP download links use the forwarded host/protocol supplied by that request;
direct local connections retain local URLs. The SDK supports MCP `2026-07-28`
and older Streamable HTTP clients without a protocol session store. Keeping the
older stateless entry lets Codex connect without an experimental protocol flag.

For native MCP cancellation checks, use the pinned SDK client and pass an
`AbortSignal` to `callTool`, or abort the active HTTP Fetch exchange. A separate
legacy `notifications/cancelled` POST cannot cancel another stateless exchange.
In `diagnostics/support.jsonl`, correlate the same `requestId`: cancellation
requested by the backend is distinct from a later renderer response confirming
settlement. A retained draft dialog alone does not prove that execution is still
admitted; resolve it afterward and verify that the cancelled command never runs.

`argc test test/electron/startLocalStartServerFx.mcpCancellation.test.ts` covers
the native listener, packaged Fetch capability and scoped MCP callbacks. Its
small test entry delegates directly to the public MCP handler; verify compiled
Start/Nitro separately in the current macOS Preview when changing that boundary.

## Project selection and previews

## Steam identity and overlay

Desktop Steam integration is optional and enabled only by the process argument
`--steam`. Steam launch options must include that argument. Application mode
selects Mini App ID **5475010** or Game App ID **5475020**. Ordinary standalone
launches do not load Koffi or Steam; cloud and demo compositions have no provider.
There is no Steam login button or Serakki-account binding. Shift+Tab opens Steam's own overlay. The trusted native bridge also exposes exact overlay, Store and Community commands; the Game Menu contains no Steam buttons or availability polling. Activation pauses through the existing Game Menu, which stays open after the overlay closes.

Without `--data`, both Steam editions select the same `.serakki-steam-<SteamID>`
root below the system user's home on macOS/Linux and roaming AppData on Windows.
Steam accounts remain isolated. Mini and full Serakki share this complete tree,
including settings, Studio and diagnostics. Saves remain keyed by `packageId`:
the `serakki-mini` serapack continues the same slots in either edition, while
`serakki` has its own slots. AppID still selects the actual SDK application.
The desktop host gets the account from the initialized SDK before opening data.
An unavailable Steam account refuses automatic storage selection; explicitly
select `--data` for an isolated diagnostic run, or launch without `--steam` for
ordinary local data. Previous roots are neither read nor migrated automatically.
A second instance may focus an existing window only when provider mode and the
resolved root match; otherwise close the running application first.

Steam Auto-Cloud has independent per-app namespaces with no redirect. The target
in [`.steam/auto-cloud.json`](../../../.steam/auto-cloud.json) assigns recursive
`game/saves/serakki-mini/*.serasave` to Mini **5475010** and
`game/saves/serakki/*.serasave` to full Serakki **5475020**, below the shared local
SteamID root. Only one Cloud namespace owns each package's files; local
cross-edition access to Mini saves is unchanged. Full Cloud does not yet include
custom Serapacks. Settings, Studio projects, other package namespaces, runtime
metadata, diagnostics and pending/lock files stay local. Custom `--data` paths
are not automatically registered with Steam.
Cross-platform rules use WinAppDataRoaming with MacHome/LinuxHome overrides;
dynamic in-session sync stays disabled. Cloud sync does
not install the game content required to load a save. Use two Steam clients to
verify upload/download, slot timestamps, deletion/reset, offline conflicts and
account isolation before declaring a release's Cloud support verified.
Both AppIDs expose Cloud to all entitled Steam accounts (`developerOnly: false`),
as approved by the owner ahead of the remaining release QA. Cloud availability
does not mark that QA complete. Keep provider settings and the checked-in
configuration aligned. Before publishing the target, verify the exact Steam
BuildID writes the shared SteamID root. An older AppID-root build needs a new
candidate; do not add legacy roots or move players' saves to make the test pass.
Save provider drafts first, activate the matching Cloud metadata with that
candidate, and verify an isolated save upload/download between real clients.
Future shared Cloud after full Serakki's public release remains [#910](https://github.com/marek-hanzal/serakki/issues/910).

Download **Steamworks SDK 1.65** from the authenticated
[Valve download page](https://partner.steamgames.com/downloads/list), then run:

```sh
argc steam-sdk /absolute/path/steamworks_sdk_165.zip
argc build-macos --mode mini --project game/serakki-mini
argc preview-macos --app '.out/preview/macos/mini/mac-arm64/Serakki Mini Preview.app' --steam
```

For an isolated preview, add `--data /absolute/test/data --port 32342`;
the explicit port also selects a separate process and bypasses the normal
single-instance handoff.

The setup command checks the pinned archive hash and extracts redistributables
into ignored `.steam/sdk/`. Builds copy prepared SDK bytes into
`.out/desktop/steam/`, then package them outside ASAR under `resources/steam/`.
SDK files are optional for ordinary builds; missing files yield an unavailable
Steam integration when requested. Release and deploy with binaries require
nonempty SDK libraries for macOS and Windows x64 before changing
release metadata or clearing previous release outputs. Packaging rechecks those
staged libraries and the compiled macOS overlay binding before starting any
release packager; the existing byte comparison verifies their bundled copies.
The SDK ABI/interface names in the native owner are pinned to this version.
No `steam_appid.txt` is generated or shipped:
the host supplies `SteamAppId` for its SDK lifetime and restores it on closure.
A contradictory inherited App ID is rejected without changing it.

[`PlatformIdentity`](../../../src/platform-identity/service/PlatformIdentity.ts) provides
`readFx`; the trusted native bridge exposes `window.serakki.platform.readFn()`.
`ready` carries the provider and exact decimal user ID/name; `absent` means no
provider selected; `unavailable` records unsupported platform, initialization,
disconnection or closure. Operation failures reject the read as
`PlatformIdentityError` in the renderer. Offline Steam may still supply a local
identity; availability is not online authentication or proof of ownership.
Initialization failure does not block Game/Studio. Callback processing belongs
to one scoped manual-dispatch fiber, stopped before `SteamAPI_Shutdown` and library unload;
normal Electron persistence settlement closes that same process Scope.

Koffi **3.3.7** uses optional per-target npm packages for its N-API prebuilds.
Before packaging, the hook fetches the exact target archive from the repository
lock and verifies its SHA-512 integrity, including Windows targets on Linux.
The packager copies only that admitted target `.node` into Koffi's documented
fallback path outside ASAR, using the selected target platform rather than the
packaging host. No custom C/C++ addon or per-Electron compilation is needed for
the SDK. macOS additionally compiles the narrow Cocoa/Metal surface
from `electron/main/SteamOverlayView.m` using Xcode Command Line Tools; the
arm64 dylib is packaged alongside the macOS SDK outside ASAR.
It is a C ABI graphics binding, not a Node/Electron addon. Supported distribution targets: macOS arm64 and Windows x64; Linux uses Windows through Proton.
Windows x64 under ARM Windows emulation is still an x64 runtime. Packaged bytes and actual
execution on each OS are separate validation evidence. Overlay availability is
read from `IsOverlayEnabled`, which can remain false for several seconds or when
the user's Steam setting/launch context does not attach the renderer. An SDK
identity alone does not establish overlay support. Steam launch configuration
must target the `.app` bundle on macOS; signed/hardened distributions additionally
need Valve's documented overlay entitlements. Do not ship or hardcode a developer's
Steam-client library path.

## PR scenes and recording

[`game/serakki-press`](../../../game/serakki-press/README.md) is the standalone Studio source
for staged PR footage and media. Open its directory in Studio, use the curated
named Space definitions and directing Notes, and record the actual Game or Studio window with
QuickRecorder. This captures the application-owned cursors as well as gameplay;
recording only the Board canvas omits the cursor layer. A Space definition stores a layout,
not pointer gestures, camera movement or a recording.

In Studio Board, unmodified **F** expands the Board across
the editor window; **F** restores the surrounding tools. The same game session,
canvas, cursor and overlays stay mounted. Text editing, modified/repeated keys
and blocked Studio commands do not toggle this view. This is a Board-visit
presentation mode, independent of the native window fullscreen setting.

The project owns its copied Items and media independently; no Mini/full project
sync runs. Ordinary Studio Build prepares the playable `game/serakki-press/build/`.
The existing command offers the same flow without preparing the application:

```sh
argc build-game --project game/serakki-press
```

Keep raw recordings in a durable archive outside Git. Generated exports and
diagnostics belong under `.out/`; neither replaces the authored Studio source.
Editorial logo PNGs remain in [`.pr/brand`](../../../.pr/brand/README.md); portable AVIF
Images are derivatives. Trailer production is paused pending the revised workflow.

Static channel composition lives with the Press project, outside the root command
file. The root `tool` entrypoint only forwards a tool path and arguments:

```sh
argc tool game/serakki-press/production/graphics.ts
```

Scene playback has a dedicated `press` entrypoint. It lists authored timelines
and selects them by name:

```sh
argc press start
argc press list
argc press play garden
```

`start` launches ordinary development Serakki with the Press project and control
enabled. Playback requires its prepared Press Game Board open. The Press project
owns scene discovery, timelines and playback; see its
[playback contract](../../../game/serakki-press/README.md#external-scene-playback).

Screenshot subjects, Item gestures and framing guidance belong in named Press Space definitions
and Notes. Old recorder/replay/gallery-save/retouch/trailer scripts and their
specific root commands were removed. Frozen approved media remains a reference,
not an executable legacy workflow.

## Application modes

Application builds, `dev` and `check` select their immutable mode with
`--mode game|mini` (default `game`). Mode never selects a project. Native content
must be selected explicitly: repeat `--project <path>` in order, with the default
game first and additional games after it. Full builds accept compatible additional
games; Mini accepts exactly one Mini-compatible default. There are no implicit
bundled projects. `--skip-game` permits an application-only build/check without
`--project` and clears previous native staging.

`build-game`, `game-validate` and `game-schema` require one explicit `--project`.
The product CLI retains its current-directory default. Build and preview are separate operations:

```bash
argc build-macos --project game/serakki --project game/serakki-mini
argc preview-macos

argc build-macos --mode mini --project game/serakki-mini
argc preview-macos --app ".out/preview/macos/mini/mac-arm64/Serakki Mini Preview.app"

argc build-macos --project game/serakki --project game/serakki-mini --install
argc preview-macos --app "/Applications/Serakki Preview.app"

argc build-macos --mode mini --project game/serakki-mini --install "$HOME/Applications"
argc preview-macos --app "$HOME/Applications/Serakki Mini Preview.app"
```

`build-macos` always compiles the current source, prepares each bundled game once,
admits the prepared bundle and creates an unpacked macOS arm64 application.
Full and Mini output remain separate under `.out/preview/macos/game/` and
`.out/preview/macos/mini/`, named `Serakki Preview.app` and
`Serakki Mini Preview.app`. Building one mode preserves the other application's
complete bundle. Both retain the existing application identity and user data paths.

`preview-macos` only opens its selected application. Its default is
`.out/preview/macos/game/mac-arm64/Serakki Preview.app`; `--app` selects another
built or installed copy. Missing output fails with a build instruction.
`--port` passes a distinct local server port and launches a fresh process for a
parallel preview. To verify current source, explicitly build before previewing.

`build-macos --skip-game` creates an application without bundled games, while
retaining application, legal and packaged-byte checks. The root Start build still
prepares authored landing inputs from `game/serakki-web`; this flag skips only
native game preparation and admission.

Electron opens `/desktop` and installs the launch-scoped trusted cookie. Ordinary browser navigation grants no filesystem access. One local backend admits one active native application session; replacement discards unsaved state and leaves the terminal `/session-replaced` view. Continue opens a new `/desktop` document. Only one process should own a data root; isolated parallel native runs require distinct `--data` directories and ports. Packaged applications retain launch-time `--port` selection.

`build-macos --install [DIR]` copies the verified complete application to
`/Applications` by default, replacing only that mode's preview. The regular
`Serakki.app`, `Serakki Mini.app` and the other preview mode remain intact.
Relative installation directories resolve from the current checkout. Installation inside `.out` is
rejected. The command does not launch the installed copy; select it explicitly
with `preview-macos --app <path>`. Installed previews retain their server modules,
client assets and bundled games when later builds replace disposable output.

Close the selected installed preview before replacing it. The build does not
check running processes or ports. Preview names and output directories are
separate; application identity and data-directory ownership are unchanged.

## Checks and packaging

### Engine benchmark

Run `argc benchmark` without arguments for the TS reference series, or
`argc rust-benchmark` for the paired TS/Rust continuation experiment. Both own the single
tracked `benchmark/engine.md`; Git retains previous results. The TS-only utility builds its own
minified Node runner under `.out/engine-benchmark/`, runs the fixed named scenario
matrix sequentially in fresh processes, and atomically replaces
[`benchmark/engine.md`](../../../benchmark/engine.md) only after every case passes.
Commit that one report with relevant changes; Git is its history. Keep raw inputs,
results, per-rotation blocks, source hashes and logs in `.out/engine-benchmark/`.
The report is the explicit tracked-diagnostics exception requested for engine
regression comparisons; it is not added to application builds or `argc check`.

The matrix covers dense 64/192-room references, five/eight main hubs with sparse
dungeons/areas, and a few 17×15 rooms among 13×11, 11×9, 9×7 and 7×5 rooms. Paired hub/away
cases share the same world and seed, changing only the current Space. Occupancy,
active owners, dimensions and actual activity accompany timings. An adversarial
eight-hub case concentrates all heavy background hubs in one hash slot. Batch
histograms and timings grouped by hub count distinguish collisions from ordinary
room work; P99 accompanies P95. Its fixed colliding IDs are verified against the
real scheduler and must be refreshed if the cadence policy changes. Source content
is synthetic and independent of authored games or test fixtures.

Every measured call advances one real serialized engine quantum with commit,
validation and public event projection. Startup and whole-process times remain
visible; there is no overhead subtraction. Seven warmup and fourteen measured
complete background rotations cover two measured renewal cycles of the longest
periodic phase timer. The runner uses the
production MessageChannel scheduler, but executes in Node without Worker/client
transport, UI or the renderer: its absolute timings start a new comparison series.
Run on AC with other CPU work stopped. Compare matching workload hashes and
hardware/toolchain conditions, not numbers from different hosts or the older
browser probes. Per-block population and per-renewal-cycle activity checks reject
a fast run whose work has stopped. Engine input bytes and the actual admitted
workload bind the report to the measured state. An interruption or failed case
preserves the previous MD.

### Local validation

Run `argc test <paths...>` for focused regression feedback, `argc typecheck`
for source, test, Electron and repository-entrypoint types, and
`argc check --project game/serakki --project game/serakki-mini` for
the complete repository gate. `check --skip-game --skip-tests` retains both cloud
and native application builds while explicitly skipping native game preparation
and tests.

The public build commands name their output:

| Command | Output and responsibility |
| --- | --- |
| `build-desktop --project PATH [--project PATH ...]` | Compile Start/Electron and selected games, then verify and export unsigned local installers to `.out/release/`; optional `--platform`, with a fixed architecture for each platform. |
| `build-macos --project PATH [--project PATH ...]` | The same preparation plus the verified macOS Preview.app; optional `--install [DIR]`. |
| `build-cli` | Standalone `.out/cli/serakki.mjs`, independent of desktop and bundled games. |
| `build-game --project PATH` | Compile `<PATH>/build` from current source, independent of any compiled CLI or desktop staging. |
| `build-web` | Replace the shared web output with a local HTTPS client/server build, without credentials, migrations or publication. |

`build-desktop --skip-game` compiles only the application, without games or installers.
It does not reuse previous staged games. `build-game` does not stage a distribution.
After `argc build-cli`, `argc preview-cli -- game build --project <directory>` builds a
playable pack.json plus flat media at `<directory>/build/`; the authoring
project.json remains unchanged. Build copies required visual `.pack.avif` siblings
and audio without conversion. Import/replacement initializes pack siblings from
originals and attempts optimization; Studio **Optimize** can overwrite a pack from
its original independently. Both visual files must exist before Build; there is
no compatibility fallback. Fresh config, snapshot metadata and references are
validated on every build. Browser Studio also prepares a validated Build without
reading media; Save as streams each selected body once, computes SHA-256 during
that stream and writes pack.json last. Install/Update remains desktop-only.

Build stages the default at `.out/desktop/game/default/`; packaging embeds the
complete tree in the application's `game/` resources. Every further explicit
`--project` is staged under `additional/<encoded-package-id>/`; omit additional
projects to include only the selected default. Only `default/`
designates the default; additional directories are available through Your games.
Build stops when preparation or admission fails. Preview never builds or stages content.

`argc build-desktop --project game/serakki --project game/serakki-mini` produces
macOS arm64 DMG and Windows x64 EXE. These are the only
supported desktop targets for both Serakki and Mini.
`--mode mini --project game/serakki-mini` builds the standalone Mini edition.
Use `--platform macos|windows` to select one platform. Architecture is fixed:
macOS requires Apple Silicon; Windows targets x64. Linux runs the Windows build
through Proton; native Linux packaging and distribution are retired for both editions. The full matrix needs an
Apple Silicon Mac with Docker running. Compilation, staging and packaging are
one command; there are no standalone packaging commands.

Private packaging operations reuse the prepared application and staged games
without compilation. They read the runtime from its compiled `SerakkiBuild`
export at `.out/desktop/build/main/build.js`, independently of ambient mode or
Vite's development/production mode. Missing or invalid compiled metadata requires
a new build. Release and deploy share one private recipe. It prepares native website inputs
once, compiles each application mode once and shares the current Serakki/Mini
Builds between editions, building each game once. Standalone
`build-desktop` remains self-contained and prepares its own inputs. Keep sources
and prepared outputs stable throughout the complete operation.
Every installer and macOS preview derives its application ID from that compiled
mode: `dev.serakki.game` for Serakki and `dev.serakki.mini` for Mini. The NSIS include uses the application ID for its Windows
installation directory, with edition-specific shortcut and uninstall names
`Serakki` and `Serakki Mini`, while both editions retain the shared package name.
Product metadata uses `Serakki` and `Serakki Mini` on every platform. macOS bundles
are `Serakki.app` and `Serakki Mini.app`, with matching executable names; the bundled
CLI launcher reads the executable from `Info.plist`. Windows executables are
`Serakki.exe` and `Serakki Mini.exe`. Both editions keep the
canonical shared `~/.serakki` data root.
Packaging verifies entrypoints, the exact CLI version, bundle layout, package
identities, distribution layout for that compiled mode and media integrity once
on the host and once in the immutable Docker snapshot. Windows runs
in one container per edition. Every target still byte-compares the packaged games and legal documents.
Windows scopes 7z compression level 1 to its packager. Its per-user NSIS installer
omits the unused updater elevation helper. Distributions use full
downloads: DMG and NSIS blockmaps are disabled.
The build also copies
the canonical `EULA.md` and `PRIVACY.md` unchanged into `.out/desktop/legal/`.
Each native package includes both files in its `licenses/` resources and verifies their bytes alongside the staged
game directories. The website pre-renders these same Markdown documents as native HTML.
[`writeThirdPartyNoticesFx`](../../../src/application-build/fx/writeThirdPartyNoticesFx.ts)
also generates `licenses/THIRD-PARTY-NOTICES.txt` during website preparation from
installed production lockfile entries and direct dependencies. It includes exact
LICENSE, LICENCE, COPYING, NOTICE and PATENTS texts from package and codec subdirectories,
excluding nested `node_modules`. This deliberately broad inventory covers browser
workers, Nitro/server and desktop dependencies; some entries are build-only.
Missing root license texts fail preparation unless an exact-version supplement
exists at `public/licenses/dependency-supplements/<encodeURIComponent(name)>@<version>.txt`.
Present supplements are always included; AVIF, JPEG, WebP and resvg require their
versioned codec notices even when the npm wrapper has its own root license.
The audio resampler reuses its canonical static notice; platform
esbuild and rolldown bindings use the corresponding package's LICENSE only when
versions match. The website publishes the complete prepared `licenses/` tree;
native packaging copies that same `.output/public/licenses/` tree without regeneration
and verifies its bytes and inventory alongside EULA and Privacy.
Mini has no first-run EULA dialog: the official website presents the notice before
download.

For local cross-platform artifacts on an Apple Silicon Mac, install Docker with a running Linux
engine and support for `linux/amd64` containers. macOS packages remain native;
Windows uses the pinned Docker/Wine image:

```bash
argc build-desktop --project game/serakki --project game/serakki-mini
argc build-desktop --mode mini --project game/serakki-mini
```

The supported native targets are macOS arm64 (Apple Silicon) and Windows x64.
Linux uses the Windows build through Proton. Intel macOS, Windows ARM64 and
32-bit builds are unsupported; no native Linux artifacts are produced.
The verified installers use fixed
`serakki-<arch>.<ext>` or `serakki-mini-<arch>.<ext>` names in
`.out/release/`. A selected build replaces only its own edition/platform files;
release and deploy clear the directory before building the complete four-file set.
Internal unpacked applications and packager diagnostics stay in
`.out/desktop/release/{macos,windows}/`.

[`electron/builder/Dockerfile`](../../../electron/builder/Dockerfile) pins the base and mise
images by digest. Its Wine 10.0 base avoids the Wine 11.0 NSIS uninstaller crash
under QEMU on Apple Silicon ([Wine bug 58084](https://list.winehq.org/hyperkitty/list/wine-gitlab%40list.winehq.org/thread/7B6VXZ5IUIGUOSORLUIYQT2FT6MAEWWJ/)).
Its build stages install Node, npm and argc from `mise.toml` and narrow only the
root dependency edges to electron-builder, the source-only repository verifier's
imports/runner and the explicit JS/WASM application externals. `npm ci --ignore-scripts`
uses the original lock's exact transitive versions, overrides, repository patches
and vendored packages; no second dependency manifest or lock is maintained.
Normalized application name/version metadata keeps this install layer reusable
across releases. npm's download cache stays in a BuildKit cache mount. The final
stage copies only the selected installed dependencies and runnable tools, without
mise, its installation cache or the unused development Electron download. It restores
the original application manifest before packaging. A system stage removes upstream
compiler/Qt development packages, PowerShell, the old Node/Yarn installation and
the precreated Wine prefix. APT preserves Wine 10 and its 32-bit/runtime dependencies:
NSIS uses an x86 installer/helper even for the x64 Electron application.
Git/LFS stay because their removal hooks fail under QEMU. The final stage copies
that pruned filesystem into a fresh image so deleted files do not remain in inherited
layers, and explicitly restores its runtime environment and Bash default command.
Windows packaging creates a fresh disposable Wine prefix on first use. There is no custom Wine build, package repository or
per-library/DLL allowlist. The original pinned base remains in local build cache,
so the final image size does not describe total cache or active-container disk use.
Host `node_modules`, credentials and `.env` files are excluded from the Docker
build context. Each invocation snapshots the prepared application,
games, legal documents and packaging sources into the image; no checkout mount or
Windows installation is needed. Docker caches dependency layers and the two named
Electron/toolset download volumes. `docker run --rm` bind-mounts only the host
`.out/release/` and `.out/steam/` as writable distribution outputs. After packaging and verification,
the same export operation used by native packaging writes the final files there;
each file replaces its predecessor through a temporary sibling and rename. Docker
removes the container on exit. Within one edition, native macOS packaging runs
alongside the Windows Docker packager. Each platform has a separate internal
output directory. All accepted
packagers settle, including after failure or interruption, before the next mode
can replace their shared prepared inputs. Separate builds still run sequentially.
Ordinary `build-desktop` creates unsigned installers without contacting Apple.
`release` and deploy with binaries explicitly select signed and notarized macOS
DMGs; Windows artifacts remain unsigned. `deploy --skip-binaries` skips
desktop packaging entirely. Packaging does not launch or publish applications. The
[`afterPack` hook](../../../electron/builder/afterPack.mjs) invokes the canonical
`verify_packaged_steam` operation before signing can change Koffi or Steam native
bytes. Game and legal payload checks still run against the completed application.

### macOS signing and notarization

`argc release` and deployments with binaries require a valid `Developer ID Application:
Marek Hanzal (4PC33M37YA)` identity in the user's keychain and Xcode's `codesign`,
`notarytool` and `stapler` tools. The same identity signs Serakki and Mini; their
application IDs remain `dev.serakki.game` and `dev.serakki.mini`. Local
`build-desktop` installers and `build-macos` Preview applications retain the
unsigned path and do not require a signing identity or notarization credentials.

Create the Developer ID Application certificate through Apple Developer using a
CSR generated on the signing Mac, and import its `.cer` into the same login
keychain as the private key. Keep private keys, certificate backups and passwords
outside the repository. To prepare notarization credentials, create an
app-specific password for the Apple account and store it interactively:

```bash
xcrun notarytool store-credentials serakki-notary \
  --apple-id <apple-account-email> --team-id 4PC33M37YA
```

Enter the password only at the tool's hidden prompt. Packaging defaults to the
`serakki-notary` keychain profile; `APPLE_KEYCHAIN_PROFILE` selects another stored
profile. It verifies the signing identity and notarization authentication before
starting the macOS packager. No signing or notarization secret is read from the
application configuration or copied into the package.

The release-specific packager options require Developer ID signing and
hardened runtime. The explicit [main-process entitlements](../../../electron/resources/entitlements.mac.plist)
grant V8 JIT execution and allow the installed Valve-signed `steamclient.dylib`
to load despite its different Team ID. [Nested-process entitlements](../../../electron/resources/entitlements.mac.inherit.plist)
grant only V8 JIT execution. The signed app's nested Electron code, Koffi native
module and bundled macOS Steam libraries are verified with the expected Team ID
and secure timestamps. The packaged shell CLI is protected by the application's
signature and its version is executed during package verification. This script
lives at `Contents/Resources/serakki-cli`, outside macOS's native-code directories;
Settings installs a user command shim targeting that resource.
Game, Start and legal resource trees contain JS/WASM/media or documents; they are
sealed by the app signature rather than individually code-signed as native code.

The packager's app-only notarization is disabled. The completed DMG is signed
with the same Developer ID identity and a secure timestamp, then submitted once
as the outer container. Apple acceptance, notarization log retrieval, DMG stapling,
staple validation and Gatekeeper assessments of the DMG and app must all succeed
before the atomic export to `.out/release/`. Results and Apple's diagnostic log
remain under `.out/notarization/game/` and `.out/notarization/mini/`, together with
the final stapled DMG's SHA-256. They survive packaging the next edition and are
not distribution files.
Any failure rejects the new artifact instead of exporting an unsigned fallback.

The same accepted DMG submission also supplies a ticket for its nested application.
Release packaging copies the complete signed `.app` into its separate Steam payload,
then staples and validates the ticket on that copy and repeats code-signature and
Gatekeeper verification. The DMG and its source application stay unchanged;
Steam does not require another build, signature or notarization submission.
See [Apple's custom notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow).

Use `argc build-desktop --platform macos --project game/serakki --project
game/serakki-mini` and `argc build-desktop --platform macos --mode mini --project
game/serakki-mini` for unsigned local macOS installers. `argc release <version>`
and `argc deploy <workspace>` select mandatory signing and notarization for both
editions. Prepared artifact verification does not replace downloading the final
published DMG through a browser and testing a normal Finder installation and
Game/Studio/CLI launch on a clean macOS account, including offline Gatekeeper
behavior. Record that final download's checksum, version, publisher and results.

## Release

Run from clean, committed `main` on an Apple Silicon Mac with Docker running:

```bash
argc release 0.6.1          # Steam test
argc release 0.6.1 --live   # Steam default
```

Pass the version without `v`. The command prepares `changelog/v<version>.md`,
updates package/lock versions and every tracked project's Serakki writer stamp,
then creates the local release commit and immutable tag. A missing changelog opens
its template in `$EDITOR` and asks `Y/n`; cancellation keeps that draft. Version
preparation failure restores the original tracked checkout. An unchanged retry
reuses its commit/tag. Release never fetches, pushes or dispatches Actions. It
builds both editions' installers, then uploads **Mini only** to its Steam **test**
branch by default. `--live` selects `default` instead, delivering an update to
its owners; it leaves `test` unchanged. Both modes use the same packaging matrix
and exact Mini payloads. Full Serakki Steam delivery is not configured by this
flow. The Steam account name is remembered in `.steam/user.local`, which Git ignores. If absent,
release asks for it and saves it only after successful login. This file contains
only the username; no password or Steam Guard code is accepted as a flag.

Prepare the official SDK once before releasing:

```bash
argc steam-sdk "$HOME/Downloads/steamworks_sdk_165.zip"
```

Release lets SteamCMD request the password and Steam Guard challenge directly
in the terminal before changing versions or starting packaging. SteamCMD owns
its cached tokens under the ignored SDK/client directories; our local account
file never stores them. Failed authentication stops the release before metadata
mutations. Later Preview/upload calls require that cached login and disable
password prompts. Edit or remove `.steam/user.local` to select another account.

For `--live` only, prepare Git-ignored `.steam/publisher.local` with this shape
and restrict its file permissions to the owner (`chmod 600 .steam/publisher.local`):

```json
{ "key": "YOUR_PUBLISHER_WEB_API_KEY", "steamId": "YOUR_17_DIGIT_STEAM_ID64" }
```

Create a [Publisher Web API key](https://partner.steamgames.com/doc/webapi_overview/auth#publisher-keys)
with General permission in a Steamworks group limited to Mini (5475010). The
SteamID identifies the account with Edit App and Publish permissions that will
confirm default updates. This credential stays local and is never bundled,
passed in a process argument, or copied into receipts. The key reaches Valve
only through an HTTPS request header. Missing/invalid configuration or failed
branch access stops `--live` before version writes or packaging. Ordinary
`release` does not read or require this file.

SteamCMD cannot activate `default` through `SetLive`. Live release therefore
previews/uploads a derived input under `.out/` with `SetLive` empty, checks the
source again, then calls [SetAppBuildLive](https://partner.steamgames.com/doc/webapi/ISteamApps#SetAppBuildLive)
for exactly the newly uploaded BuildID and API branch `public` (Steam `default`).
For a released game Valve may require Steam Mobile confirmation: HTTP 201 means
pending, not active. Release sends the activation request once and polls the
branch up to 24 times, with five-second intervals and ten-second request limits.
It succeeds only after observing the exact BuildID on `public`; rejection, read
failure or timeout fails release and reports the uploaded BuildID. A sanitized
activation receipt remains at `.out/steam/steampipe/mini/default-activation.json`.
An unchanged retry retains its source commit/tag but performs a fresh packaging
and upload. Neither mode starts Coming Soon, Store review or the initial game
release.

Release clears `.out/release/` and prepares native website inputs once. It
compiles full Serakki, builds both selected games once and packages that edition;
then it compiles Mini and stages its existing current Build without rebuilding
the game. Each application mode compiles once and packages its prepared bytes
natively for macOS arm64 and through one Docker run for Windows x64. The successful command leaves exactly four
distribution files:

```text
.out/release/
  serakki-arm64.dmg
  serakki-x64.exe
  serakki-mini-arm64.dmg
  serakki-mini-x64.exe
```

These fixed filenames identify edition/architecture; the extension identifies the
platform and embedded metadata owns the release version. The command waits for all
packages, verifies bundled game/legal bytes and
rejects a changed checkout before reporting success. A failed run may leave a
partial directory; retry the same version from its clean release commit. Distribute
only a successful complete run. Keep source and prepared outputs unchanged while
release runs. Individual `build-desktop` runs replace only their selected edition and
platform files.

The same release and deploy-with-binaries run also exports complete verified Steam
payloads, before the disposable Windows packaging container exits:

```text
.out/steam/
  mini/
    windows/Serakki Mini.exe
    macos/Serakki Mini.app/
  game/
    windows/Serakki.exe
    macos/Serakki.app/
```

These are launch targets inside complete application trees, not a list of files to
copy alone. Windows roots contain all unpacked dependencies and resources;
macOS roots contain the entire signed, notarized and stapled bundle. All Steam
launch options pass `--steam`. The compiled application mode selects the export
edition and App ID; installed environment values do not select them.

Release clears only `.out/steam/game/` and `.out/steam/mini/`, preserving unrelated
diagnostics beside them. Each payload is copied into a pending directory before
publication. Windows compares the complete tree; macOS preserves the exact
signed resource seal and verifies the complete bundle after ticket attachment.
Failure removes that pending
copy and stops release. As with installers, a failed matrix may leave partial output:
use only a fully successful run. Ordinary unsigned builds and previews do not export
Steam payloads. Export alone does not upload or activate a build. After the
complete release matrix succeeds and the source checkout still matches the
release commit, `release` uses those exact Mini trees for SteamPipe Preview, then
upload and automatic activation on **test** by default. Explicit `--live` uses the
same trees and a derived upload input with SetLive empty, then activates and
verifies the new BuildID on **default** through Publisher API. The tracked
[Mini AppBuild](../../../.steam/serakki-mini/steampipe/app_build_5475010.vdf) fixes App ID
**5475010**, the two platform depots and `SetLive test`. Its description is
overridden with the release version and source SHA. This creates no second build
or notarization run. A failed preview/upload or a missing fresh success receipt
fails the release; the local commit/tag and artifacts remain available for
inspection. Logs, depot manifest IDs and the new Steam Build ID are under
`.out/steam/steampipe/mini/`.

An already tested Steam Build ID can still be promoted to `default` separately
after owner approval without rebuilding. `release --live` instead packages and
uploads a fresh BuildID. Release does not publish the Store page, enable
Coming Soon, submit a Valve review, perform the initial game release or publish web
installers through Bunny. Deploy-with-binaries continues to build/export only;
it does not trigger Steam delivery.

Actual installation, application launch and gameplay smoke are separate validation
of the produced bytes; packaging success does not claim runtime proof. macOS
release packaging requires signing and notarization. By default `argc deploy dev` runs the same complete signed desktop build
recipe before Terraform builds/publishes current hosted content and these fresh
installers for both editions. Existing local files never replace this fresh build.
Terraform compares their SHA-256 and acknowledged remote identity, replaces
changed files at the same URLs without requiring a version bump, repairs remote
drift and requests exact CDN purges. Any build/admission failure stops deployment.
Keep the local files unchanged through apply. Use `--skip-binaries` for a hosted-only deployment that retains existing installers.
See [`infra/README.md`](../../../infra/README.md#desktop-installers) for publication details.

[`changelog/README.md`](../../../changelog/README.md) owns release notes;
[`VERSION.md`](version.md) owns compatibility and immutable tags.

## Landing inputs and demos

`game/serakki-web` is the website's portable authored project. Application builds internally validate/build it and emit `.out/website-playground` metadata and prepared public inputs. `argc build-web` invokes this preparation before the root build; `argc preview-web` serves the prepared output without repeating any content preparation.

The root build prerenders landing, legal and public Auth entry/outcome documents and emits the product SPA shell. Login and registration use neutral static forms; their code forms hydrate only admitted email and return search values; OTP travels only in POST bodies. Board, production and memory-router Studio frames are routes in that same build with independent physical document lifetimes. `src/site-home/README.md` owns exact slot/Image bindings. Website media preparation copies admitted opaque pack bodies and creates only the site favicon, social formats and OTP mail decoration; it never changes authored sources or the game resource contract. `public/` contains only web inputs. Native preparation stages the canonical `.pr/brand/serakki-logo.png` and `.pr/brand/serakki-mini-logo.png` directly as `/hero.png` and `/mini-hero.png`, alongside `assets/icon-512.png` as `/icon-512.png`. The immutable application mode selects its launcher fallback; cloud preparation never stages these native assets. [Brand artwork ownership](../../../.pr/brand/README.md) distinguishes editorial masters from required portable project bodies and channel exports.
