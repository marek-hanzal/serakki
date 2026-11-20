# Serakki development

Module-owned mise tasks are the executable workflow. Release signing, notarization and Steam delivery have no tasks; this document does not prescribe commands for them.

Each module owns its commands and tools in `mise.toml`. Use
`mise -C <module> run <task>` from the repository root or `mise run <task>` inside
the module. The [Game setup](../../../@game/README.md), [Studio setup](../../../@studio/README.md) and [Web setup](../../../@web/README.md) own their local workflows. Game, Studio, Web,
CLI and the benchmark own their own npm manifests, lockfiles and TypeScript configurations. npm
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

The root [`mise.toml`](../../../mise.toml) exposes common Game, Studio and Web
builds and previews, Web development and deployment, plus one complete `check`.
It declares no tools or environment. For example,
`mise run game:build -- --project ../project/serakki` forwards to Game's own
cross-platform build. `mise run game:preview`, `mise run studio:preview` and
`mise run web:build` delegate the same way. Desktop `preview` shortcuts select `preview-macos`.
Arguments retain the module task's meaning: Game project paths resolve from
`@game/`, and preview's Electron arguments still need its additional `--`.
Platform builds, editor setup, individual module checks and other specialized
commands stay in their owning modules; use `mise -C <module> run <task>`.

The Board renderer uses pinned Three.js WebGPU through its public node-material and render-pipeline
APIs. It requires a WebGPU adapter and verifies the selected backend. On upgrade, exercise real
Electron Board close/reopen, sibling canvases, cold map retirement, drag capture, native mask
blending and output composition. Cache leases own shared textures; each scene owns its private
materials, geometries and targets. There is no renderer-internals patch or backend fallback.

Install each module's pinned tools with `mise -C <module> install`, then its
JavaScript dependencies with `mise -C <module> run install` where provided.
There is no repository install hook or automatic Terraform operation.

## Local validation

Validation runs locally; there is no hosted CI. Use the affected module's `test`, `typecheck`, `lint`,
`deps`, `jscpd`, `knip` and aggregate `check` tasks where provided. Engine owns
`test` and `test-sanitize`.

For the complete existing local validation, run `mise run check` at the repository
root. It runs Engine release tests and sanitizers, then the Game, Studio, Web,
CLI and benchmark `check` tasks sequentially, preserving their full gates.
Binding integration and WASM tests run through their existing consuming suites.

Each JavaScript module owns its pinned Knip and `knip.jsonc`. The `knip` task first
checks source, tests, build configuration and package dependencies, then checks
shipped files and exports without tests keeping them alive. Package usage stays
with the full scan: Vite configuration also binds runtime packages consumed
through imported Game and Studio source. Web's task depends on `pack` to prepare
the demo manifest read by its Vite config. The task belongs to `check` and stops
on the first failed pass; findings and stale configuration/tag exceptions fail
it. Framework plugins discover Start, Vite, Vitest and Electron entries; explicit
entries cover actual standalone commands and dynamically launched processes.
No downstream module is added as a consumer to rescue an unused owner. Review
such findings for deletion or a move
to their real owner; do not automatically delete externally consumed code.

The tools have separate jobs: TypeScript checks types and unused locals/parameters,
Biome and Grit check code grammar, dependency-cruiser checks dependency boundaries
and cycles, jscpd checks duplication, and Knip checks unused files, exports and
packages. Keep exceptions exact and explain dynamic runtime assets or host tools
beside their local declaration; do not add a baseline or a success override.

```bash
mise -C @game run test -- test/engine-worker
mise -C @game run test -- --project platform
mise -C @game run check
mise -C @studio run check
mise -C @web run check
```

Select affected modules according to the change. Authored project validation
belongs to the [CLI](../../../@cli/README.md). The root `check` delegates to the
existing module gates; release orchestration remains separate. A Mac result establishes Mac behavior; Windows and
Proton execution require their own evidence. [Testing](testing.md) owns scope and
closing gates.

## Native C++ engine

The [Engine](../../../@engine/README.md), [Node-API binding](../../../@napi/README.md)
and [WASM reactor](../../../@wasm/README.md) own their xmake configuration and mise
tasks. Game and Studio own their desktop staging and packaging.

The [C++ engine](../../../@engine/README.md) owns the pinned native core and its
strict SKB2 byte boundary. macOS arm64 distributions require macOS 14 or later;
both Serakki and Mini declare that same minimum. Core and addon compilation/linking
use Xcode's compiler, SDK and libc++ with target 14.0. Use
`mise -C @engine run build-macos`, `mise -C @engine run test` and
`mise -C @engine run test-sanitize`. `mise -C tool/benchmark run run`
measures the current Node-API build on the synthetic matrix. Benchmark tooling
and setup belong to [`tool/benchmark`](../../../tool/benchmark/README.md).
Native profiler restoration remains a separate step.

Engine, Node-API, WASM and Steam each own a local `.clangd`. Run
`mise -C <module> run clangd` to generate that module's
`.out/clangd/compile_commands.json` with xmake's built-in exporter. Native modules
index the Mac target; WASM indexes its WASI target. Regenerate after changing
sources, dependencies or compiler flags. No root compilation database is shared.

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

`mise -C @napi run build-macos` builds the Mac binding. `mise -C @game run test -- test/engine-worker` exercises
explicit native byte admission, response ownership, and Worker save and close
settlement. Electron utility-process execution has its own platform verification.

Cross-compile on Apple Silicon with `mise -C @engine run build-win` for the
static core or `mise -C @napi run build-win` for the complete binding. Each
task owns its pinned LLVM 23.1.5; Engine's `sdk-win` task prepares Windows SDK
10.0.22621 and MSVC CRT 14.44.17.14 through pinned xwin 0.6.5. SDK and download
cache stay under `@engine/.out/`; each module owns its Windows configuration and
artifacts. Boost supplies portable host-installed headers. The core and addon use
the static Windows CRT. Node-API's macros export the entrypoints. NAPI's mise task
downloads Electron 45.2.3's `node.lib` and node-gyp 12.4.0's unchanged
`win_delay_load_hook.cc`; xmake links the hook directly into the addon with
`delayimp` and delayed `node.exe` imports. The hook resolves the running host's API.

The addon targets `x86_64-pc-windows-msvc`; its output is
`@napi/.out/release/windows/x64/release/serakki-engine.node`. A successful cross-build
establishes a Windows x64 image; execution in Windows Electron or Proton requires
its own runtime check. Desktop staging and packaging belong to the applications.
In both native modules, `build` runs `build-macos` and then `build-win`.

## Application builds and infrastructure

Game, Studio and Web own separate Start entries, route trees and builds. Studio may import Game production domains. Web may import both. Game production source and tests are independent of Studio, Web and WASM; its build may invoke the Studio CLI to compile portable packs. `wiki/` holds public and internal Markdown source. Web
compiles the public corpus and its search index. Desktop MCP embeds its internal
Studio guides directly from the same source.

Use a complete desktop build when preparing an application or distribution:

```bash
mise -C @game run build-macos -- --project ../project/serakki --project ../project/serakki-mini
mise -C @game run preview-macos
mise -C @game run build-win -- --project ../project/serakki --project ../project/serakki-mini
```

`build-macos` runs `renderer → pack → electron-macos → package-macos` in order.
`build-win` uses the same flow with `electron-win → package-win`. Both accept
`--mode game|mini` (default Game) and repeated `--project`; the first project is the
default. Project paths resolve from `@game/`, including when invoked from the root.

For Mini, select the same edition and its one project in a single command:

```bash
mise -C @game run build-win -- --mode mini --project ../project/serakki-mini
```

`mise -C @game run build -- --project ../project/serakki --project ../project/serakki-mini`
finishes the complete macOS build and package before starting Windows. Each
platform prepares current source and the selected packs; it never relies on the
previous platform's remaining output.

The lower-level tasks remain available for deliberate incremental work:

- `renderer` stages brand PNGs, `assets/icon-512.png` and authored licenses, then
  runs `vite build --app`. It accepts Vite's `--mode game|mini`. TanStack Start
  owns `src/routeTree.gen.ts`; Nitro emits the self-contained standard Fetch entry
  at `.out/desktop/start/server/index.mjs` and client assets under `public/`.
- `pack` builds the CLI and selected projects, then replaces `.out/desktop/game/`.
  It stages the first project's build at `default/` and further games at
  `pack/<encoded packageId>/`. Mini accepts one project. All project and output
  paths passed to the CLI are absolute. Game uses CLI's own mise entrypoints.
- `electron-macos` / `electron-win` build the matching native modules, compile
  main/preload through electron-vite and stage the engine and Steam binaries.
  Main and utility entries are adjacent `.mjs` files under
  `.out/desktop/build/main/`; preload is `build/preload/index.cjs`.
- `package-macos` / `package-win` only consume prepared outputs. The former
  assembles an unsigned `.app`; the latter emits an unsigned NSIS installer and
  `win-unpacked/`. Outputs live under `.out/desktop/release/`. They neither
  recompile nor establish that separately prepared renderer, main and packs match.
- `preview-macos` opens prepared output with `electron-vite preview --skipBuild`.

Game and Studio use explicit builds followed by Electron preview. Neither has a
standalone Vite development task; Web owns its browser development server.

The renderer, main/preload and bundled packs are shared working slots across
platforms and editions. Main/preload JavaScript is platform-neutral for identical
source and edition. Native binaries are separate: `engine/darwin_arm64` versus
`engine/win32_x64`, and Steam `osx` versus `win64`. Builder selects the matching
native files and keeps them outside ASAR. Game's package config reads the edition
from the prepared main build.

All desktop-output writers and complete builds use mise's native
`serakki-desktop` lock. A complete build holds it through compilation, pack
preparation and packaging; nested tasks inherit the lock. Other Game or Studio
builds and standalone writer tasks wait. Low-level commands still operate on the
latest prepared selection: when using them separately, finish all matching steps
and packaging before switching source, platform or edition. Prefer a complete
`build-*` for deliverable output. Keep source unchanged while it runs, and close a
preview before replacing its files.

Both platform recipes run on macOS arm64 only. macOS uses Xcode; Windows native
modules use LLVM with Windows SDK/CRT, and Electron Builder creates the installer.
No custom NSIS include or packaging hook is used. Package success, installation,
application launch, Steam overlay and Proton execution are separate evidence.
CLI distribution belongs to Studio; DMG and signed release automation remain separate work.

To forward application arguments, preserve electron-vite's separator after
mise's separator. For an isolated smoke run:

```bash
mise -C @game run preview-macos -- -- --data /absolute/path/to/.out/electron-smoke --control 9341 --port 4248 --dev
```

`--data` isolates preferences, catalogs and Chromium state. The optional loopback
control port permits inspecting that renderer. Closing the application retires
its local server and native processes.

Game's `check` runs tests, TypeScript, Biome/Grit, Dependency Cruiser and jscpd. The test
task builds the Mac Node-API binding and supplies its exact `SERAKKI_ENGINE` path;
Vitest includes unit and platform suites. Native Electron worker tests retain
their runtime requirement. Tests and renderer compilation do not package an app.

Studio has the same complete platform tasks, without an edition, Steam or bundled
Game projects:

```bash
mise -C @studio run install
mise -C @studio run build-macos
mise -C @studio run preview-macos
mise -C @studio run build-win
```

Its sequence is `renderer → CLI build-<platform> → electron-<platform> → package-<platform>`;
`mise -C @studio run build` completes macOS then Windows sequentially. The shared
lock also covers these flows. Studio emits `Serakki Studio.app` under
`.out/desktop/release/mac-arm64/`, or `serakki-studio-x64.exe` and `win-unpacked/`.
It stages the engine and its own image worker. Its low-level `renderer`,
`electron-*`, `package-*`, `preview-macos` and checks retain the same phase
boundaries as Game.

Studio's `test` task prepares `electron-macos` first and retains the desktop
output lock through Vitest. Node image tests use the emitted `.mjs`
worker; no TypeScript runtime loader participates. This compiles main/preload
and workers but does not package the application.

Studio defaults to `~/.serakki-studio` and port 32310; Game uses `~/.serakki` and
port 32311. Both apps may run together. Controlled parallel previews need distinct
`--control` ports and isolated `--data` directories.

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

`mise run web:deploy-dev` and `mise run web:deploy-prod` select the workspace's SOPS
credentials and origin, build Web, then apply its static publication without a
prompt. Terraform reads
`@web/.out/build/client/` through native `fileset` and `filesha256`; it never invokes
the compiler. Deployment holds the shared output lock through publication.
Rebuild without the deployment origin to regenerate local preview URLs. Game writes its Start
server and renderer to `@game/.out/desktop/start/` alongside its Electron build,
installer and preview outputs under `@game/.out/`.

[Infrastructure operations](../../../infra/README.md) owns the native Terraform publication flow, site domain and support mail. Its [`infra/mise.toml`](../../../infra/mise.toml) pins Terraform, SOPS, age and the custom provider downloads. Select credentials with `mise -C infra -E dev exec -- <command>` or `-E prod`. Root mise declares only task shortcuts; tools and environment remain module-owned, with no automatic repository-wide dotenv loading. Desktop builds and Steam delivery use the separate release flow.

## Local development and CLI

Start with [`README.md`](../../../README.md) and the complete platform build above. `preview-macos -- -- --control 9222` enables loopback Chromium control for that prepared application. Use current source builds for UI verification; HMR is not required.

Native **Dev / Development** Settings are opt-in through `--dev`, including in
packaged apps. A normal launch hides the tab and redirects direct
`/settings/dev` entry to Common Settings. Both apps can open diagnostic
logs and their own data folder. Game additionally owns hard reset; Studio owns
CLI installation and shell completion controls and has no hard reset. These
controls do not change ordinary Settings, authoring/MCP or player Cheat tools.
The standalone CLI remains usable independently of its installation shortcut.

`--dev` is read once in Electron main and carried through the trusted bridge into
the renderer host. It is never saved, does not enable save-scoped cheats, and is
independent of application edition, deployment environment and `--steam`.
Restart without it to hide the section again. It does not open a debugging port:
the separate `--control` option works in development and packaged applications.
The public website does not expose this native Settings section.

```bash
mise -C @game run preview-macos -- -- --dev --control 9222
mise -C @game run preview-macos -- -- --steam --dev
```

Preview still requires a fresh explicit build first. Close the running copy
before switching launch mode; bringing an existing process to the foreground
does not change its mode. Steam launch options may likewise combine `--steam
--dev`; leave `--dev` out of default player launch options.

Game, Studio, Web and CLI each own their Biome, Dependency Cruiser and TypeScript
configuration. Run `mise -C <module> run lint`, `typecheck` or `deps`, or their
aggregate `check`. The root `check` invokes each complete module gate. Module-owned Grit rules stay with
their Biome configuration.

Game, Studio, Web, CLI and `tool/benchmark` each pin `npm:@biomejs/biome`
in their own mise tools. `lint` invokes that executable with the module's local
configuration and Grit rules.

The same five owners pin `npm:typescript` 7.1.0-beta and `npm:dependency-cruiser`
18.7.2 in mise. Their npm backend installs Cruiser with its own TypeScript 6.0.3
through `npm_args`; neither package belongs to application npm dependencies.
`typecheck` explicitly selects mise's native TS7 tool, because Cruiser's private
installation also exposes a TS6 `tsc`. `deps` keeps the module's existing rules.

Game, Studio, Web, CLI and `tool/benchmark` each own `jscpd.json` and pin
`npm:jscpd` in their mise tools. Run `mise -C <module> run jscpd` to inspect
duplication within that module's production sources; `check` includes this task.
It fails on any clone of at least eight lines and 80 tokens, excluding imports,
`.d.ts`, test files and TanStack's generated route tree. Independent applications
are not compared.

The native benchmark has its own [module](../../../tool/benchmark/README.md).

```bash
mise -C @cli run compile
mise -C @cli run run -- --help
```

The standalone [CLI module](../../../@cli/README.md) compiles into `@cli/.out/build/serakki.mjs`,
independently of Start, Electron and bundled game preparation. Its `run` task
executes that exact prepared output and fails if it is missing. `build-macos` and
`build-win` instead produce standalone executables; `build` completes both
sequentially. Their pinned pkg SEA configuration includes the CLI worker, its
own codecs/WASM, matching NAPI image and exact Node runtime. The resulting
`.out/release/macos/serakki-cli` and `.out/release/win/serakki-cli.exe` need no
installed Node. Studio copies the matching executable to `resources/cli/` outside
ASAR. Game/Web invoke `compile` plus `run` as build tooling, without shipping CLI.
After an explicit compile, drill into its commands with `mise -C @cli run run -- <command> --help`. The CLI defaults to
the current directory; [CLI game and diagnostics commands](#cli-game-and-diagnostics-commands)
lists the product commands. Repository utilities run from source and are excluded
from shipped applications.
`serakki-cli project stamp --root <directory> --serakki <release>` validates and
updates writer stamps in that directory and its immediate project children,
skipping invalid projects. The [CLI contract](../../../@cli/README.md) owns scope
and publication; no repository-only version command remains.
### CLI game and diagnostics commands

```bash
serakki-cli game schema [--output path]
serakki-cli game validate [--project <directory>] [--silent]
serakki-cli game build [--project <directory>] [--silent] [--skip-validation]
serakki-cli game replay --incident <latest-directory> --until-fatal [--timeout-ms 10000]
serakki-cli game replay --game <directory> --save <file> --until-fatal [--timeout-ms 10000]
serakki-cli diagnostics slice --input <incident-or-jsonl-path> [--session-id <jsonl-session-id>] [--section all|summary|failure|history|runtime]
serakki-cli studio import artwork --project-id <projectId> --file <path> [--file <path> ...]
serakki-cli studio import image --project-id <projectId> --file <path> [--file <path> ...]
serakki-cli studio replace artwork --project-id <projectId> --artwork-id <artworkId> --file <path> --token <token>
```

- `game validate` checks config, source structure, original/pack presence, inventory metadata and typed references without decoding media.
- `game build` validates by default; `--skip-validation` skips semantic/reference checks but keeps source parsing and required body checks. The caller owns using already validated source.
- `--silent` hides warnings and keeps errors and ordinary output.
- `studio import` requires the saved project ID (`serakki-cli project list`) and an explicit `--file` per source; each import creates a fresh resource UID titled from its filename.
- Replay opens a game directory and save, or an incident's captured `game.json` and `save.serasave`, and runs the shared native execution owner without touching installed saves or reading media.
- Incident `game.json` is a diagnostic snapshot of the loaded config, gameplay version, writer and content hash; it is not a project or distribution format.
- The replay report distinguishes fatal reproduction from timeout and compares initial/final checkpoint diagnostics with bounded semantic history.
- `diagnostics slice` reads the fixed incident or `support.jsonl` and defaults to the latest failed session; `--session-id` applies to JSONL only; `--section runtime` reads the incident's runtime projection.
- Incident publication: native admission serializes incident writers. A complete capture (`incident.md`, `failure.md`, `history.md`, `runtime-state.md`, captured configuration and save) is prepared in a scoped sibling directory before `latest` changes. Publication removes `.complete` before replacing any file and renames a fresh unique completion token into place last. CLI readers copy the full bundle and require the same nonempty token before and after reading; unmarked captures are not admitted.
- Preparation failure keeps the previous capture; failed or interrupted publication leaves no incident until the next success. This is not a rollback or power-loss durability guarantee.
- Item references in incidents keep runtime ID and definition UID where resolvable; truncation and malformed input stay explicit without physical source paths.
- Slicing a live log rejects a capture whose file set, identity, size or modification time changed during the read; rerun or use an exported snapshot.
- Bundled staging layout: [game-catalog](../../../@game/src/game-catalog/README.md). Native catalog registration accepts only Build output roots, never a Studio project.

For directing an already open Studio project, run
`serakki-cli studio play --file /absolute/path/to/scene.jsonl`. There is no
`--project` selection or application launch. Optional global `--data` chooses the
running Studio instance. [Studio commands](../../../@studio/src/studio-command/README.md)
own JSONL playback, cancellation and the shared MCP command contract.

CLI distribution belongs to Studio, not either Game edition. On macOS, Settings
copies its bundled executable to `~/.local/bin/serakki-cli`. An exact current copy
is owned; another build or foreign file requires explicit Replace. Removal only
accepts exact current bytes. The installed copy works independently of Studio's
location and is refreshed explicitly after a Studio update. No shell launcher or
symlink is installed. Windows includes `.exe` without PATH/registry automation.
The packager manages native-addon extraction in its own cache.

`studio import` works standalone. A running desktop application takes
over the import through its local API so an open Studio sees the new resources
automatically. No MCP connection or manual Refresh is needed. The private
`~/.serakki-studio/runtime.json` advertises the process, port and authentication
token; it is removed on normal shutdown. A failed dispatched import is reported
without retrying, since it may already have committed.

Use `--data <directory>` on desktop or CLI to select the exact user-data root,
including the invoked app's data, preferences and diagnostics:

```bash
mise -C @game run build-macos -- --project ../project/serakki --project ../project/serakki-mini
mise -C @game run preview-macos -- -- --data /absolute/path/to/serakki-sandbox --port 32342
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
dynamic in-session sync stays disabled. Each save slot is independently atomic; the collection is not a distributed transaction. Steam owns launch/exit sync and conflict resolution; there is no Cloud API writer or local mirror. Cloud sync does
not install the game content required to load a save. Use two Steam clients to
verify upload/download, slot timestamps, deletion/reset, offline conflicts and
account isolation before declaring a release's Cloud support verified.
Both AppIDs expose Cloud to all entitled Steam accounts (`developerOnly: false`).
Cloud availability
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
mise -C @steam run build-macos
```

The macOS arm64 build uses SDK headers and writes
`@steam/.out/release/macosx/arm64/release/serakki-steam.node`. The host supplies the
exact redistributable path at runtime. Game's `electron-macos` task stages this addon
and the selected SDK library together in `.out/desktop/steam/osx/`. The native
loader always opens the binding beside that library. Preview reads this staged
directory; `package-macos` copies it outside ASAR to `Contents/Resources/steam/osx/`.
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
Initialization failure does not block Game; Studio has no Steam integration. Callback processing belongs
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
mise -C @cli run run -- game build --project ../project/serakki-press
```

Keep raw recordings in a durable archive outside Git. Generated exports and
diagnostics belong under `.out/`; neither replaces the authored Studio source.
Editorial logo PNGs remain in [`.pr/brand`](../../../.pr/brand/README.md); portable AVIF
Images are derivatives. Trailer production is paused pending the revised workflow.

Prepare static channel graphics as one-off work under `.out/`. The
[Press project](../../../project/serakki-press/README.md) owns source resources
and JSONL scenes; `serakki-cli studio play --file <scene.jsonl>` directs the
currently open Studio project.

Native launch parameters also work independently of Press:

```sh
mise -C @studio run preview-macos -- -- --studio ../project/serakki-press --mcp --space 3184766948 --paused --control 9222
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
and Notes. Frozen approved media is a reference, not an executable workflow.

## Application modes

Game's complete `build`, `build-macos` and `build-win` tasks select the edition
with `--mode game|mini` and the content with explicit repeated `--project`.
The selection is forwarded to renderer, main and pack preparation in one locked
flow. Mini takes one default project. There are no implicit bundled projects.
The product CLI retains its current-directory build default.

```bash
mise -C @game run build-macos -- --mode mini --project ../project/serakki-mini
mise -C @game run preview-macos
```

Preview opens the latest prepared edition without rebuilding or changing it.
For lower-level work, pass the same mode to `renderer`, `electron-*` and `pack`.
These tasks replace shared working output. No preview-install or `--app` task flag
is provided; installation and launching a packaged application are separate.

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

### Local validation and packaging

[Local validation](#local-validation) names the module-owned checks.
Complete `build-macos` / `build-win` sequences and their low-level phases are
specified [above](#application-builds-and-infrastructure). Run focused checks
while implementing, then affected module checks and actual build/package or
runtime validation where the changed boundary requires them.

After an explicit CLI compile, `mise -C @cli run run -- game build --project <directory>`
writes `pack.json` and flat media to `<directory>/build/`. The authoring
`project.json` is unchanged. Build copies required visual `.pack.avif` siblings
and audio without conversion. Both visual files must exist; no compatibility
fallback is provided. Fresh config, snapshot metadata and references are
validated on every build. Desktop Studio Save as streams each selected body once,
computes SHA-256 during that stream and writes `pack.json` last.

Windows packaging produces both NSIS and an unpacked app by default;
`package-win -- --dir` selects only the unpacked app from already prepared
output. Linux uses the Windows artifact through Proton. A package build does not
establish installation, Windows/Proton runtime, overlay or Cloud behavior.

## Release preparation

Signed release, notarization, version/tag preparation and Steam upload/branch
activation have no tasks. Ordinary `build-*` outputs are
unsigned; they do not contact Apple, upload to Steam or create release tags.
Do not use removed release commands or infer delivery from packaging success.

A published macOS release needs Developer ID signing, hardened runtime and
notarization. The Game signing identity is `Marek Hanzal (4PC33M37YA)`;
[main entitlements](../../../@game/resources/entitlements.mac.plist) allow JIT and
Valve's differently signed Steam client, and
[inherited entitlements](../../../@game/resources/entitlements.mac.inherit.plist)
allow JIT in nested processes. Credentials remain outside application inputs.
Signing/notarization and Steam export need tasks and validation before
claiming release readiness.

Version tags remain immutable and identify a concrete `main` commit. Keep source
and prepared bytes unchanged throughout a delivery. Steam upload, branch
activation/readback, installation, launch, gameplay, overlay and Cloud are
separate evidence. The website has its independent Terraform publication flow.
[Changelog](../../../changelog/README.md) owns release notes;
[Version](version.md) owns compatibility and immutable tags.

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
