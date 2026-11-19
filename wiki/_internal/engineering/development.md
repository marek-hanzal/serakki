# Serakki development

Module-owned mise tasks below are current. Sections still mentioning Argc, Koffi, Docker hooks or release orchestration describe retired workflows and are not runnable during the module-by-module tooling reset.

Each module owns its commands and tools in `mise.toml`. Use
`mise -C <module> run <task>` from the repository root or `mise run <task>` inside
the module. The [Game setup](../../../@game/README.md), [Studio setup](../../../@studio/README.md) and [Web setup](../../../@web/README.md) own their local workflows. Game, Studio, Web and
Tools own their own npm manifests, lockfiles and TypeScript configurations. npm
applies Studio's pinned History and Router navigation fix during installation.
Game and Web use unmodified upstream packages. Game's package postinstall prepares Electron.

Studio's pinned History/Router patches settle a rejected push or replace navigation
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
argc check --project project/serakki --project project/serakki-mini
```

The `release` and `deploy` commands do not invoke this complete gate automatically.

For authored configuration and resource-reference validation without a Build, use
`argc game validate --project <path>`. `argc game test --project platform` runs the
selected native filesystem, subprocess and portable-I/O regressions on the current
host. Run that subset on other supported operating systems when available and
record unavailable platforms; a local Mac result does not establish Windows or
Linux behavior. [`TESTING.md`](testing.md) owns test scope and evidence.

## Native C++ engine

[`@engine/Argcfile.sh`](../../../@engine/Argcfile.sh),
[`@napi/Argcfile.sh`](../../../@napi/Argcfile.sh) and
[`@wasm/Argcfile.sh`](../../../@wasm/Argcfile.sh) own their setup and build commands.
Use `argc <module> <command>` from the root, or `argc <command>` in the module.
Build receipts bind the actual recipes and source inputs. Game owns desktop staging and release. The root Argcfile owns repository-wide workflows.

The [C++ engine](../../../@engine/README.md) owns the pinned native core and its
strict SKB2 byte boundary. macOS arm64 distributions require macOS 14 or later;
both Serakki and Mini declare that same minimum. Core and addon compilation/linking
explicitly target 14.0 against SDK libc++; the dependency inventory, native debug
receipt and staged artifact record the floor. Native build and packaging inspect
actual `LC_BUILD_VERSION`, and package verification checks the app Info.plist.
Prepare it with `argc engine setup`, then use
`argc engine test` and `argc engine lint`. `mise -C tool/benchmark run run`
measures the current Node-API build on the synthetic matrix. Benchmark tooling
and setup belong to [`tool/benchmark`](../../../tool/benchmark/README.md).
Native profiler restoration remains a separate step.

Desktop Game, Studio, the product CLI and product tests use Node-API on macOS
arm64 or Windows x64. Electron runs live Worlds in its utility process. The CLI
and validation use the same binding in the executing Node process. Each session
owns an independent World and exchanges SKB2 with the binding.

Web is the sole consumer of the WASM engine. Its build delegates demo project
compilation and validation to the CLI's native engine. In a browser, each playable
demo runs the reactor in a dedicated Worker. `mise -C @wasm run build` compiles it
on macOS arm64 using the pinned WASI SDK. Web's `build` and `test` tasks build
that dependency before use; the latter includes the standalone memory-growth
check. Both Web WASM readers consume
the image from `@wasm/.out/release/wasm/wasm32/release/serakki-engine.wasm`.
Native desktop validation needs only the Node-API addon.

`mise -C @napi run build` builds the current host binding. `mise -C @game run test -- test/engine-worker` exercises
explicit native byte admission, response ownership, and Worker save and close
settlement. Electron utility-process execution has its own platform verification.

Prepare the Windows cross toolchain on Apple Silicon with
`argc napi setup --target windows`, then build with `argc napi build --target windows`.
The desktop release uses that cross-build. On a Windows x64 host, use
`argc napi setup` and `argc napi build` to compile the addon
locally with the Windows LLVM distribution. Both commands request the same
Windows x64 compile and link settings and record the compiler host.
Preparation pins xwin 0.6.5, the exact Microsoft product manifest, Windows
SDK 10.0.22621, MSVC CRT 14.44.17.14 (package 14.44.35220) and Electron 45.2.3
headers/import library by SHA-256. It uses the same LLVM 23.1.5 host tools as macOS
and derives a separate Boost 1.92.0 header closure for the Windows target. The
Node-gyp archive supplying the delay-load hook is pinned separately by SHA-512. Setup
checks the selected MSVC Standard Library's C++23 support before publishing the
prepared dependency inventory. `--archive <path>` can reuse the official Boost
archive after checksum verification. Preparation accepts the Microsoft SDK/CRT
license through xwin; keep those terms available on the build host.

Run `argc compile-commands` after preparing the relevant host toolchain
and `argc wasm setup`. On Windows x64, WASI setup prepares the editor SDK
and headers; `argc wasm build` still verifies the imported WASM artifact.
The command writes `.out/engine/clangd/compile_commands.json` from the same
compiler arguments as the builds. macOS and Windows use their desktop recipe
for shared sources and the WASI recipe for the bridge. Linux x64 uses the WASI
recipe for the shared core and bridge. Launch Neovim from the checkout root.
Regenerate the database after adding C++ files or changing toolchain inputs.

The Windows addon is compiled for `x86_64-pc-windows-msvc` with one static CRT
selection across the core, addon and node-gyp delay-load hook. The final link
contains the hook object directly, Electron's x64 `node.lib`, `delayimp.lib` and
`/DELAYLOAD:node.exe`. The build records compiler dependency inputs, PE imports,
exports and debug symbols. A successful cross-build establishes a Windows x64
image, not successful execution in Windows Electron or Proton; record those
runtime checks on their actual target separately.

## Application builds and infrastructure

Game, Studio and Web own separate Start entries, route trees and builds. Studio may import Game production domains. Web may import both. Game production source and tests are independent of Studio, Web and WASM; its build may invoke the Studio CLI to compile portable packs. `wiki/` holds public and internal Markdown source. Web
compiles the public corpus and its search index. Desktop MCP embeds its internal
Studio guides directly from the same source.

`mise -C @game run build` stages the two canonical `.pr/brand/` hero PNGs,
`assets/icon-512.png` and authored `resources/licenses/` through pinned cpy-cli,
then runs `vite build --app`. Pinned rimraf clears only the generated public
staging directory first. Vite emits bundle license notices. TanStack Start owns
`@game/src/routeTree.gen.ts`; the router imports that output directly.

Use `mise -C @game run build -- --mode mini` for Mini; the ordinary build selects
Game. Vite validates the edition through the existing mode schema and bakes it
into the renderer and server. The resulting self-contained Fetch entry lives at
`@game/.out/desktop/start/server/index.mjs`, with its static files and SPA shell
under `public/`. Nitro serves the indexed client assets through the same Fetch
entry. Start writes the physical SPA shell after that asset index is built.
No authored game, CLI, native engine, Web or WASM build is needed to compile
these sources.

`mise -C @game run dev` stages the same assets and starts native Vite with HMR.
The product document still needs its Electron host; a browser cannot supply the
native desktop API.

Build the desktop processes and launch the prepared application on macOS arm64:

```bash
mise -C @game run build
mise -C @game run electron
mise -C @game run preview
```

`electron` builds Node-API and Steam, runs electron-vite for main and preload,
then stages the engine and Steam binding/library through cpy-cli. Main, utility
and Node worker inputs emit adjacent `.mjs` entries/chunks under
`@game/.out/desktop/build/main/`; preload emits sandbox-compatible `index.cjs`
under `preload/`. Node codecs retain their package-owned runtime dependencies; SQLite belongs only to Studio.

For Mini, pass `-- --mode mini` to both `build` and `electron`. Select the same
edition for both outputs. `preview` runs `electron-vite preview --skipBuild`;
it neither recompiles Game nor stages authored games. After `build`, `electron`
and `pack`, run `mise -C @game run package` to assemble an unsigned macOS arm64
`.app` under `@game/.out/desktop/release/mac-arm64/`. It consumes the prepared
edition and game bundle without rebuilding them. Engine and Steam native files
are outside ASAR in `Contents/Resources/engine/` and `steam/osx/`. CLI distribution,
DMG, Windows packaging and signed release remain separate steps.

`mise -C @game run pack -- --project ../project/serakki --project ../project/serakki-mini`
builds the CLI and compiles each selected project in argument order into its own
`build/`. It then clears only `.out/desktop/game/` with rimraf and uses
`game bundle` to stage the first project at `default/` and the others at
`pack/<encoded packageId>/`. No project is selected implicitly. Paths are relative
to `@game/`, including when invoked from the repository root with `-C @game`.
Game converts project and output paths to absolute paths, then delegates through
CLI's own mise `build` and `run` tasks. CLI owns its executable path and engine
environment; Game does not reach into CLI output. The native mise lock serializes
the complete preparation flow sharing that disposable output.

For Mini, use `pack -- --mode mini --project ../project/serakki-mini`; its bundle
accepts one project. `--mode` selects application capabilities independently of
the authored package ID. Pass the same mode to `build`, `electron` and `pack`.
Both editions use the same prepared output directories; the latest build replaces
the previous one. Pack compilation failure stops before the old bundle is cleared;
a staging failure leaves no partially prepared bundle. Preparation always builds
current sources, with no reuse based on existing output files.

To forward application arguments, preserve electron-vite's own separator after
mise's separator. For example, an isolated smoke run from the repository root:

```bash
mise -C @game run preview -- -- --data /absolute/path/to/.out/electron-smoke --control 9341 --port 4248 --dev
```

`--data` isolates the invoked app's preferences, catalogs and Chromium state. The optional
loopback control port permits inspecting that exact native renderer. Closing
the application retires its local server and native processes.

`mise -C @game run check` runs tests, TypeScript, Biome/Grit and Dependency Cruiser.
Individual `test`, `typecheck`, `lint` and `deps` tasks remain available. The test
task builds Node-API and points `SERAKKI_ENGINE` at its current macOS arm64 output;
the default Vitest run includes both unit and filesystem/platform suites. Native
Electron worker tests retain their separate runtime requirement. Windows
Node-API build support is pending.

Studio follows the same three explicit preparation/launch steps, without an edition or Steam:

```bash
mise -C @studio run install
mise -C @studio run build
mise -C @studio run electron
mise -C @studio run preview
```

`mise -C @studio run package` consumes its prepared Start/native outputs and writes
`@studio/.out/desktop/release/mac-arm64/Serakki Studio.app`. It stages the native
engine plus its own image and SQL workers. `check`, `test`, `typecheck`, `lint`
and `deps` belong to Studio. Game owns the same named checks for its player.
Studio defaults to `~/.serakki-studio` and port 32310; Game uses `~/.serakki`
and port 32311. Both can run together. For controlled previews pass different
explicit `--control` ports and isolated `--data` directories.

Studio owns My Projects and all authoring/MCP. Game owns My Games and playback.
Build / Save as exports a portable pack for Import in Game; there is no direct
Install across apps. Studio's splash, menu, Settings and UI/styles are its own.
CLI source imports Studio and Game domains; Game's pack task invokes its mise
entrypoints as a build tool and never imports Studio production source.

`mise -C @web run build` prepares the authored examples and writes the static site
to `@web/.out/build/client/`. `mise -C @web run preview` serves it at
http://127.0.0.1:4173. Use `mise -C @web run dev` for HMR. After changing authored
resources, rerun preparation. TanStack Start generates its native
`@web/src/routeTree.gen.ts`; the Web router imports that file directly.

Build with the selected `SERAKKI_APP_ORIGIN` before Terraform plans publication.
Terraform reads `@web/.out/build/client/` through native `fileset` and `filesha256`;
it never invokes the compiler. Keep those planned bytes unchanged through apply.
Rebuild without that origin override to regenerate local preview URLs. Game writes its Start
server and renderer to `@game/.out/desktop/start/` alongside its Electron build,
installer and preview outputs under `@game/.out/`.

[Infrastructure operations](../../../infra/README.md) owns the native Terraform publication flow, site domain and support mail. Desktop builds and Steam delivery use the separate release flow.

## Local development and CLI

Start with the setup in [`README.md`](../../../README.md). `argc game dev --control --project project/serakki --project project/serakki-mini` enables the loopback Chromium control endpoint for Electron development. Make changes, run focused checks, and use a real application build for UI verification. HMR is not required.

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
the unpackaged `--control` flow remains separate. The public website does not expose
this native Settings section and have no new mode or launch option.

```bash
argc game dev --dev --control --project project/serakki --project project/serakki-mini
argc game preview-macos --dev
argc game preview-macos --app "@game/.out/preview/macos/mini/mac-arm64/Serakki Mini Preview.app" --steam --dev
```

Preview still requires a fresh explicit build first. Close the running copy
before switching launch mode; bringing an existing process to the foreground
does not change its mode. Steam launch options may likewise combine `--steam
--dev`; leave `--dev` out of default player launch options.

Game, Web and Tools each install their own Biome and Dependency Cruiser. Each
owns its `biome.json`, `.dependency-cruiser.cjs` and TypeScript config. Game and
Web each own their Grit rules under `grit/`. Tools uses the built-in Biome rules.
Run `argc format`, `argc lint` or `argc dc` inside a module, or prefix the module
name at the root, for example `argc game dc`. The corresponding root commands
dispatch to all three modules. Root `format` also handles Terraform. File filters
select paths in the owning module. Game configures its native switch allowances
for engine hot paths locally. [Game Biome config](../../../@game/biome.json)

`argc game test --project platform` selects native-boundary TS tests owned by
`@game/vitest.config.ts`. The default test run includes all projects once.
`argc tools jscpd` checks duplicate code across Game and Web with the same rules
used by `argc check`.
Static `import … from` declarations are excluded from clone detection: repeated dependency
syntax is not shared behavior, and does not justify forwarding modules or import reshuffling.

`argc tools dead-code` writes the review overview to `.out/dead-code/report.md`.
Pass a repository-relative file or directory, for example
`argc tools dead-code @game/src/game-worker`, to write all matching candidates to
`.out/dead-code/scoped.md`. `argc tools dead-code .` writes the full detail. All runs
inspect references across the TypeScript application, including Electron, CLI, Worker and tooling
entrypoints. Tests appear as separate evidence and do not make a production
symbol live. TypeScript benchmark entrypoints participate in the analysis.

`argc check` generates the repository-wide overview before its existing checks. Findings
are advisory. If analysis fails, the report records the failure, `argc check`
continues with a warning, and the standalone command returns an error.
Confirm dynamic and data-driven uses at the owning boundary before deleting a
candidate. The scan covers top-level declarations, local callables and explicitly
typed members. A reference inside a reachable module can still come from a
function that never runs.

```bash
mise -C @cli run build
mise -C @cli run run -- --help
argc tools utils -- --help
```

The standalone [CLI module](../../../@cli/README.md) compiles into `@cli/.out/serakki.mjs`,
independently of Start, Electron and bundled game preparation. Its `run` task
executes that exact prepared output and fails if it is missing. After an explicit
build, drill into its commands with `mise -C @cli run run -- <command> --help`. The CLI defaults to
the current directory; authoring and resource import are documented in
[`CONFIG.md`](../engine/config.md). Repository utilities run from source and are excluded
from shipped applications.
Mini retains the functional bundled CLI. Its Settings hide command installation
and shell completion controls.

`studio import` works standalone. A running desktop application takes
over the import through its local API so an open Studio sees the new resources
automatically. No MCP connection or manual Refresh is needed. The private
`~/.serakki-studio/runtime.json` advertises the process, port and authentication
token; it is removed on normal shutdown. A failed dispatched import is reported
without retrying, since it may already have committed.

Use `--data <directory>` on desktop or CLI to select the exact user-data root,
including the invoked app's data, preferences and diagnostics:

```bash
argc game build-macos --project project/serakki --project project/serakki-mini
argc game preview-macos --data "$HOME/serakki-sandbox" --port 32342
mise -C @cli run run -- --data "$HOME/serakki-sandbox" project list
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

`mise -C @studio run test -- test/electron/startLocalStartServerFx.mcpCancellation.test.ts` covers
the native listener, packaged Fetch capability and scoped MCP callbacks. Its
small test entry delegates directly to the public MCP handler; verify compiled
Start/Nitro separately in the current macOS Preview when changing that boundary.

## Project selection and previews

## Steam identity and overlay

Desktop Steam integration is optional and enabled only by the process argument
`--steam`. Steam launch options must include that argument. Application mode
selects Mini App ID **5475010** or Game App ID **5475020**. Ordinary standalone
launches do not load Steam; website examples have no provider.
There is no Steam login button or Serakki-account binding. Shift+Tab opens Steam's own overlay. The trusted native bridge also exposes exact overlay, Store and Community commands; the Game Menu contains no Steam buttons or availability polling. Activation pauses through the existing Game Menu, which stays open after the overlay closes.

Without `--data`, both Steam editions select the same `.serakki-steam-<SteamID>`
root below the system user's home on macOS/Linux and roaming AppData on Windows.
Steam accounts remain isolated. Mini and full Serakki share this complete tree,
including Game settings and diagnostics; Studio remains separate. Saves remain keyed by `packageId`:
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
[Valve download page](https://partner.steamgames.com/downloads/list) and extract
it to ignored `.steam/sdk/`, or select an existing SDK root with `STEAM_SDK_PATH`.
Build the standalone [Steam addon](../../../@steam/README.md) from the repository root:

```bash
mise -C @steam install github:xmake-io/xmake
mise -C @steam run build
```

The macOS arm64 build uses SDK headers and writes
`@steam/.out/release/macosx/arm64/release/serakki-steam.node`. The host supplies the
exact redistributable path at runtime. Game's `electron` task stages this addon
and the selected SDK library together in `.out/desktop/steam/osx/`. The native
loader always opens the binding beside that library. Preview reads this staged
directory; `package` copies it outside ASAR to `Contents/Resources/steam/osx/`.
`STEAM_SDK_PATH` also selects the staged library, with relative paths resolved
from `@steam/` consistently with its build.
The SDK interface names in the native owner target this SDK version.
No `steam_appid.txt` is generated or shipped:
the host supplies `SteamAppId` for its SDK lifetime and restores it on closure.
A contradictory inherited App ID is rejected without changing it.

[`PlatformIdentity`](../../../@game/src/platform-identity/service/PlatformIdentity.ts) provides
`readFx`; the trusted native bridge exposes `window.serakki.platform.readFn()`.
`ready` carries the provider and exact decimal user ID/name; `absent` means no
provider selected; `unavailable` records unsupported platform, initialization,
disconnection or closure. Operation failures reject the read as
`PlatformIdentityError` in the renderer. Offline Steam may still supply a local
identity; availability is not online authentication or proof of ownership.
Initialization failure does not block Game/Studio. Callback processing belongs
to one scoped manual-dispatch fiber, stopped before `SteamAPI_Shutdown` and library unload;
normal Electron persistence settlement closes that same process Scope.

The Steam module builds one Node-API 8 addon with xmake and the native Xcode
toolchain. Its C++ owner retains SDK pointers and frees borrowed callbacks before
entering JavaScript; its
Objective-C owner presents the narrow Cocoa/Metal surface. JavaScript owns the
process scope and receives copied values. Node and Electron load the same addon.
Supported distribution targets remain macOS arm64 and Windows x64; Linux uses Windows through Proton.
Windows x64 under ARM Windows emulation is still an x64 runtime. Packaged bytes and actual
execution on each OS are separate validation evidence. Overlay availability is
read from `IsOverlayEnabled`, which can remain false for several seconds or when
the user's Steam setting/launch context does not attach the renderer. An SDK
identity alone does not establish overlay support. Steam launch configuration
must target the `.app` bundle on macOS; signed/hardened distributions additionally
need Valve's documented overlay entitlements. Do not ship or hardcode a developer's
Steam-client library path.

## PR scenes and recording

[`project/serakki-press`](../../../project/serakki-press/README.md) is the standalone Studio source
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
sync runs. Ordinary Studio Build prepares the playable `project/serakki-press/build/`.
The existing command offers the same flow without preparing the application:

```sh
argc game build-project --project project/serakki-press
```

Keep raw recordings in a durable archive outside Git. Generated exports and
diagnostics belong under `.out/`; neither replaces the authored Studio source.
Editorial logo PNGs remain in [`.pr/brand`](../../../.pr/brand/README.md); portable AVIF
Images are derivatives. Trailer production is paused pending the revised workflow.

Static channel composition lives with the Press project, outside the root command
file. The root `tool` entrypoint only forwards a tool path and arguments:

```sh
argc tools tool tools/press/graphics.ts
```

Scene playback has a dedicated `press` entrypoint. It lists authored timelines
and selects them by name:

```sh
argc tools press start
argc tools press list
argc tools press play garden
```

`play` opens the prepared native application's Studio Board directly, prepares a
fresh paused scene, expands the retained Board, counts down, plays and pauses at
the end. It requires no per-take Build or menu setup. `start` remains an optional
development launch. `--app` selects another prepared application; `--port` selects
the Chromium control port. Use `--data <directory> --app-port <port>` with a separate
control port for an isolated parallel instance. The Press project owns scene
discovery, timelines and playback; see its
[playback contract](../../../project/serakki-press/README.md#external-scene-playback).

Native launch parameters also work independently of Press:

```sh
mise -C @studio run preview -- -- --studio ../project/serakki-press --mcp --space 3184766948 --paused --control 9222
```

`--studio` opens a portable project directory on its Board; `--space` takes a positive-u32 definition UID and selects a
fresh session's initial Space while retaining supporting startup Spaces; `--paused`
prevents automatic simulation from the beginning. `--mcp` starts Local MCP on the
application launch port using the same owner as **Studio > MCP**. Space, pause and
MCP require `--studio`. MCP activation applies to this running process and is also
accepted by a compatible second launch.
These options never edit Project Start. Unknown projects/Spaces fail explicitly.
`--control <port>` enables loopback-only Chromium control in development or packaged
applications. The optional `--launch <UUID>` identifies one automation invocation;
omitting it generates a fresh identity. A compatible second launch from the main
menu or a plain Studio Board prepares the new session; editing forms reject it to
preserve drafts. Existing control ports cannot change without restarting.

Screenshot subjects, Item gestures and framing guidance belong in named Press Space definitions
and Notes. Old recorder/replay/gallery-save/retouch/trailer scripts and their
specific root commands were removed. Frozen approved media remains a reference,
not an executable legacy workflow.

## Application modes

Vite `build`/`dev` and `electron` select the immutable edition with
`--mode game|mini`; their default is Game. Native content is selected separately
by `pack --project`, first default and then the other bundled games. Mini accepts
one default package, independently of its identity. There are no implicit
bundled projects. The product CLI retains its current-directory build default.

Prepare full Serakki from the repository root:

```bash
mise -C @game run build
mise -C @game run electron
mise -C @game run pack -- --project ../project/serakki --project ../project/serakki-mini
mise -C @game run preview
```

For standalone Mini:

```bash
mise -C @game run build -- --mode mini
mise -C @game run electron -- --mode mini
mise -C @game run pack -- --mode mini --project ../project/serakki-mini
mise -C @game run preview
```

These builds replace the same prepared directories. Preview opens that prepared
edition without compiling or changing its bundle. Installer/export workflows are
pending their own tooling rebuild; old installer command examples below are not
restored commands.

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

`mise -C tool/benchmark run run` builds the macOS arm64 Node-API engine and measures
it on the synthetic matrix. Install its dependencies with
`mise -C tool/benchmark run install`; checks use `mise -C tool/benchmark run check`.
Pass a scenario after `--`, for example `mise -C tool/benchmark run run -- scale-008`.
Use `--prepare-only` to freeze the selected inputs without measuring them.
Running the complete matrix updates the single tracked
[`benchmark/engine.md`](../../../benchmark/engine.md); Git retains previous results.
Raw inputs, timing samples, source/image hashes and logs stay under
`tool/benchmark/.out/`. Benchmarks are explicit diagnostics, outside application
builds and source checks.

Preparation executes finite C++ commands, then freezes one complete checkpoint
per scenario. Each fresh process restores it and executes 350 warmup and
700 measured native simulation steps. Command and explicit-snapshot timings
use separate runs. Addon loading and instance creation are reported apart from
steady state.

Named dense, sparse, hub/away, homogeneous Space-scaling and high-work worlds
retain fixed seeds, occupancy and real activity checks. Hub/away pairs change only
the current Space. Every initialized Space participates in simulation. Reports use
milliseconds with actual Item/Job/Space counts, percentile tails and startup
costs; fingerprints bind the source, exact native image and executing runtime.
Each timing boundary runs twice in fresh processes on the same machine. Final
checkpoint and committed work checks establish that repeated timings cover the
same workload. Stop other CPU work before measuring.
A failed workload check, timeout or interruption preserves the previous
tracked report and joins the owned child process before returning.

### Local validation

Run `argc game test <paths...>` or `mise -C @web run test -- <paths...>` for focused regression feedback, `argc typecheck`
for source, test, Electron and repository-entrypoint types, and
`argc check --project project/serakki --project project/serakki-mini` for
the complete repository gate. `check --skip-game --skip-tests` retains both public site
and native application builds while explicitly skipping native game preparation
and tests.

The public build commands name their output:

| Command | Output and responsibility |
| --- | --- |
| `mise -C @game run build` | Renderer and local Start server; application-only compilation. |
| `mise -C @game run electron` | Native main, preload, utility and workers, plus current engine and Steam staging. |
| `mise -C @game run package` | Unsigned macOS arm64 `.app` from prepared Start, Electron and game bundle outputs. |
| `mise -C @game run pack -- --project PATH [--project PATH ...]` | Compile selected projects and replace the disposable default/pack bundle. |
| `mise -C @game run preview` | Open the prepared application without compilation or staging. |
| `mise -C @cli run build` | Standalone `@cli/.out/serakki.mjs`, independent of desktop and bundled games. |
| `mise -C @cli run run -- game build --project PATH [--project PATH ...]` | Only each selected `<PATH>/build/`; no desktop compilation or installers. |
| `mise -C @web run build` | Static public site, including its declared preparation steps. |

Installer/export orchestration remains pending its tooling rebuild.
After `mise -C @cli run build`, `mise -C @cli run run -- game build --project <directory>` builds a
playable pack.json plus flat media at `<directory>/build/`; the authoring
project.json remains unchanged. Build copies required visual `.pack.avif` siblings
and audio without conversion. Import/replacement initializes pack siblings from
originals and attempts optimization; Studio **Optimize** can overwrite a pack from
its original independently. Both visual files must exist before Build; there is
no compatibility fallback. Fresh config, snapshot metadata and references are
validated on every build. Desktop Studio Save as streams each selected body once,
computes SHA-256 during that stream and writes pack.json last. The website demo
provides temporary authoring and Board testing.

The `pack` task stages the first explicit project at
`@game/.out/desktop/game/default/`; further projects use
`pack/<encoded-package-id>/`. Only `default/` designates the default. The other
bundled packs appear in My Games. Preparation stops on compilation or admission
failure. Preview never builds or stages content.

`argc game build --project project/serakki --project project/serakki-mini` produces
macOS arm64 DMG and Windows x64 EXE. These are the only
supported desktop targets for both Serakki and Mini.
`--mode mini --project project/serakki-mini` builds the standalone Mini edition.
Use `--platform macos|windows` to select one platform. Architecture is fixed:
macOS requires Apple Silicon; Windows targets x64. Linux runs the Windows build
through Proton; native Linux packaging and distribution are retired for both editions. The full matrix needs an
Apple Silicon Mac with Docker running. Compilation, staging and packaging are
one command; there are no standalone packaging commands.

Private packaging operations reuse the prepared application and staged games
without compilation. They read the runtime from its compiled `SerakkiBuild`
export at `@game/.out/desktop/build/main/build.mjs`, independently of ambient mode or
Vite's development/production mode. Missing or invalid compiled metadata requires
a new build. Release prepares desktop assets once, compiles each application mode once and shares the current Serakki/Mini
Builds between editions, building each game once. Standalone
`argc game build` prepares its own inputs. Keep sources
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
Development, macOS preview and desktop packaging explicitly rebuild and stage the
selected C++ addon under `@game/.out/desktop/engine/<platform>_<arch>/`. Each stage owns
`serakki-engine.node` and `artifact.json`, binding the bytes, exact build inputs,
source inputs, Electron version, platform and architecture. A combined desktop
build rejects differing source inputs between macOS and Windows. The packager
requires the matching stage and copies it outside ASAR to
`resources/engine/serakki-engine.node`; it does not compile native code in Docker.
Before signing, the packaging hooks check Mach-O arm64 or PE x64 headers and
compare both packaged files with that exact stage. Missing, stale, wrong-target
or changed bytes fail packaging.
Packaging verifies entrypoints, the exact CLI version, bundle layout, package
identities, distribution layout for that compiled mode and media integrity once
on the host and once in the immutable Docker snapshot. Windows runs
in one container per edition. Every target still byte-compares the packaged games and legal documents.
Windows scopes 7z compression level 1 to its packager. Its per-user NSIS installer
omits the unused updater elevation helper. Distributions use full
downloads: DMG and NSIS blockmaps are disabled.
The build also copies
the canonical `EULA.md` and `PRIVACY.md` unchanged into `@game/.out/desktop/legal/`.
Each native package includes both files in its `licenses/` resources and verifies their bytes alongside the staged
game directories. The website pre-renders these same Markdown documents as native HTML.
Game uses Vite's native `build.license` to generate
`licenses/THIRD-PARTY-NOTICES.txt` from each UI, Electron main and preload bundle's
dependencies. Reports stay with their own production build output. Game's asset
preparation also copies the canonical `@game/resources/licenses/` static notices
into desktop public resources. Web does not publish third-party notices or link
to them. Its mise `legal` task uses pinned cpy-cli to publish the root EULA/Privacy
files at `/legal/EULA.md` and `/legal/PRIVACY.md`.
Native packaging verifies the prepared `@game/.out/desktop/start/public/licenses/`
tree alongside EULA and Privacy.
Mini has no first-run EULA dialog: the official website presents the notice before
download.

For local cross-platform artifacts on an Apple Silicon Mac, install Docker with a running Linux
engine and support for `linux/amd64` containers. macOS packages remain native;
Windows uses the pinned Docker/Wine image:

```bash
argc game build --project project/serakki --project project/serakki-mini
argc game build --mode mini --project project/serakki-mini
```

The supported native targets are macOS arm64 (Apple Silicon, macOS 14 or later) and Windows x64.
Linux uses the Windows build through Proton. Intel macOS, Windows ARM64 and
32-bit builds are unsupported; no native Linux artifacts are produced.
The verified installers use fixed
`serakki-<arch>.<ext>` or `serakki-mini-<arch>.<ext>` names in
`@game/.out/release/`. A selected build replaces only its own edition/platform files;
Release clears the directory before building the complete four-file set.
Internal unpacked applications and packager diagnostics stay in
`@game/.out/desktop/release/{macos,windows}/`.

[`@game/builder/Dockerfile`](../../../@game/builder/Dockerfile) pins the base and mise
images by digest. Its Wine 10.0 base avoids the Wine 11.0 NSIS uninstaller crash
under QEMU on Apple Silicon ([Wine bug 58084](https://list.winehq.org/hyperkitty/list/wine-gitlab%40list.winehq.org/thread/7B6VXZ5IUIGUOSORLUIYQT2FT6MAEWWJ/)).
Its build stages install Node, npm and argc from `mise.toml` and narrow only the
Game dependency edges to electron-builder and the explicit application externals.
The native host admits the staged games before packaging. Docker verifies the
admitted file inventory and hashes before producing the Windows installer. `npm ci --ignore-scripts`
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
build context. Each invocation snapshots the prepared application, Windows x64 C++
addon with its byte receipt, games, legal documents and packaging sources into the image; no checkout mount or
Windows installation is needed. Docker caches dependency layers and the two named
Electron/toolset download volumes. `docker run --rm` bind-mounts only the host
`@game/.out/release/` and `@game/.out/steam/` as writable distribution outputs. After packaging and verification,
the same export operation used by native packaging writes the final files there;
each file replaces its predecessor through a temporary sibling and rename. Docker
removes the container on exit. Within one edition, native macOS packaging runs
alongside the Windows Docker packager. Each platform has a separate internal
output directory. All accepted
packagers settle, including after failure or interruption, before the next mode
can replace their shared prepared inputs. Separate builds still run sequentially.
Ordinary `build-desktop` creates unsigned installers without contacting Apple.
`release` explicitly selects signed and notarized macOS DMGs; Windows artifacts remain unsigned. Packaging does not launch or publish applications. The
[`afterPack` hook](../../../@game/builder/afterPack.mjs) invokes the canonical
`verify_packaged_native` operation before signing can change C++, Koffi or Steam native
bytes. Game and legal payload checks still run against the completed application.

### macOS signing and notarization

`argc game release` and deployments with binaries require a valid `Developer ID Application:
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
hardened runtime. The explicit [main-process entitlements](../../../@game/resources/entitlements.mac.plist)
grant V8 JIT execution and allow the installed Valve-signed `steamclient.dylib`
to load despite its different Team ID. [Nested-process entitlements](../../../@game/resources/entitlements.mac.inherit.plist)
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
before the atomic export to `@game/.out/release/`. Results and Apple's diagnostic log
remain under `@game/.out/notarization/game/` and `@game/.out/notarization/mini/`, together with
the final stapled DMG's SHA-256. They survive packaging the next edition and are
not distribution files.
Any failure rejects the new artifact instead of exporting an unsigned fallback.

The same accepted DMG submission also supplies a ticket for its nested application.
Release packaging copies the complete signed `.app` into its separate Steam payload,
then staples and validates the ticket on that copy and repeats code-signature and
Gatekeeper verification. The DMG and its source application stay unchanged;
Steam does not require another build, signature or notarization submission.
See [Apple's custom notarization workflow](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow).

Use `argc game build --platform macos --project project/serakki --project
project/serakki-mini` and `argc game build --platform macos --mode mini --project
project/serakki-mini` for unsigned local macOS installers. `argc game release <version>`
selects mandatory signing and notarization for both
editions. Prepared artifact verification does not replace downloading the final
published DMG through a browser and testing a normal Finder installation and
Game/Studio/CLI launch on a clean macOS account, including offline Gatekeeper
behavior. Record that final download's checksum, version, publisher and results.

## Release

Run from clean, committed `main` on an Apple Silicon Mac with Docker running:

```bash
argc game release 0.6.1          # Steam test
argc game release 0.6.1 --live   # Steam default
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
argc game steam-sdk "$HOME/Downloads/steamworks_sdk_165.zip"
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
activation receipt remains at `@game/.out/steam/steampipe/mini/default-activation.json`.
An unchanged retry retains its source commit/tag but performs a fresh packaging
and upload. Neither mode starts Coming Soon, Store review or the initial game
release.

Release clears `@game/.out/release/` and prepares desktop assets once. It
compiles full Serakki, builds both selected games once and packages that edition;
then it compiles Mini and stages its existing current Build without rebuilding
the game. Each application mode compiles once and packages its prepared bytes
natively for macOS arm64 and through one Docker run for Windows x64. The successful command leaves exactly four
distribution files:

```text
@game/.out/release/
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
@game/.out/steam/
  mini/
    windows/Serakki Mini.exe
    macos/Serakki Mini.app/
  @game/
    windows/Serakki.exe
    macos/Serakki.app/
```

These are launch targets inside complete application trees, not a list of files to
copy alone. Windows roots contain all unpacked dependencies and resources;
macOS roots contain the entire signed, notarized and stapled bundle. All Steam
launch options pass `--steam`. The compiled application mode selects the export
edition and App ID; installed environment values do not select them.

Release clears only `@game/.out/steam/game/` and `@game/.out/steam/mini/`, preserving unrelated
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
`@game/.out/steam/steampipe/mini/`.

An already tested Steam Build ID can still be promoted to `default` separately
after owner approval without rebuilding. `release --live` instead packages and
uploads a fresh BuildID. Release does not publish the Store page, enable
Coming Soon, submit a Valve review, perform the initial game release or publish web
installers through Bunny. Website publication is a separate static-site operation.

Actual installation, application launch and gameplay smoke are separate validation
of the produced bytes; packaging success does not claim runtime proof. macOS
release packaging requires signing and notarization. Steam delivery uses the artifacts prepared by the release command.

[`changelog/README.md`](../../../changelog/README.md) owns release notes;
[`VERSION.md`](version.md) owns compatibility and immutable tags.

## Landing inputs and demos

`mise -C @web run wiki` copies the source wiki Markdown and authored `wiki/llms.txt`
into generated public output using cpy-cli, preserving directory structure and
authored links. The `!_internal/**` glob excludes the internal corpus. Maintain
the index when article titles, paths or the document inventory change. The task
runs after `clean` resets staging through rimraf, and both `build` and `dev` depend on it.

`@web/public/llms.txt` and `@web/public/llms-full.txt` are manually maintained agent
references. Vite publishes them directly; update their facts and links alongside
homepage or product changes.

`project/serakki-web` is the website's portable authored project. `mise -C @web run pack` builds the CLI and uses its native engine to compile and validate the project into `project/serakki-web/build/`. Vite reads that exact pack and `@web/site.json`; its pure `@web/build/site.ts` projection supplies the injected metadata consumed through `site-home/constant/siteContent`; Nitro publishes its unchanged manifest and flat resources under `/__packs/site/<pack SHA-256>/`. Media, wiki and legal staging emits `@web/.out/site/public` inputs after the shared `clean` task. No separate metadata preparation process or `data.json` remains. `mise -C @web run build` runs these prerequisites before building the site; `mise -C @web run preview` serves the prepared output without repeating content preparation. Restart `dev` after recompiling an authored pack. Maintain `site.json` when replacing referenced resource or definition UIDs; changing titles needs no rebinding.

`mise -C @web run media` follows `pack` and `clean` and invokes pinned `sharp-cli` directly for the social PNG (1200 × 630, cover), Unicorn JPEG (1200 × 630, contain, `#181221`, quality 86) and PNG favicon (32 × 32, cover). Mise reads the visual-role UIDs from `@web/site.json` and the icon UID from the compiled pack. These are the three commands in `@web/mise.toml`; outputs stay under `@web/.out/site/public/media/` for Vite publication. Web build and dev both depend on this task.

The public build prerenders landing, legal, wiki and demo entry documents. The Electron build emits its own local SPA shell. Board, production and memory-router Studio frames are routes in the Web build with independent physical document lifetimes. `@web/src/site-home/README.md` owns exact slot/Image bindings. Nitro copies admitted opaque pack bodies; remaining website media preparation creates the favicon and social formats without changing authored sources or the game resource contract. `@web/public/` holds authored static site inputs for Vite's default public-directory handling; Nitro mounts generated `@web/.out/site/public/` separately. Native preparation stages the canonical `.pr/brand/serakki-logo.png` and `.pr/brand/serakki-mini-logo.png` directly as `/hero.png` and `/mini-hero.png`, alongside `@game/assets/icon-512.png` as `/icon-512.png`. The immutable application mode selects its launcher fallback; public site preparation never stages these native assets. [Brand artwork ownership](../../../.pr/brand/README.md) distinguishes editorial masters from required portable project bodies and channel exports.
