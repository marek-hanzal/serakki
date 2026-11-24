# Serakki development

Each `@` module owns its tools and tasks in `mise.toml`. See `mise -C <module> tasks ls` and the module README for entry points. Desktop builds run on macOS arm64 and Windows x64. macOS can also cross-build for Windows x64.

## Install

```bash
mise -C <module> trust
mise -C <module> install        # pinned tools
mise -C <module> run install    # npm dependencies, where provided
```

- Desktop tasks use mise 2026.11.7 or newer for shared output locks.
- Modules that import Game or Studio source (Studio, Web, CLI, benchmark) also need those modules' `install`.
- macOS needs Xcode Command Line Tools and produces builds for macOS 14 or later. Windows needs Visual Studio C++ Build Tools with MSVC x64 and the Windows SDK. Mise provides Xmake and the Windows LLVM toolchain.

## Local validation

There is no hosted CI. [Testing](testing.md) owns scope, evidence and closing gates.

- Each module pins its own Biome, TypeScript, Dependency Cruiser, jscpd and Knip in mise and keeps their configuration locally.
- Exceptions stay exact and documented beside their declaration; no baselines or success overrides.
- Knip findings mean delete or move to the real owner; never add a downstream consumer to keep an owner alive.

## Application builds

Game and Studio use explicit builds followed by Electron preview; neither has a Vite dev server. Build current source before preview.

`mise build` at the repository root builds the C++ core, both Game editions, and Studio for the host. The desktop builds include the native addons and the CLI. On macOS arm64 it also builds Web and its WASM reactor. It builds Mini first so the shared Game staging directory is ready for the standard edition at the end.

For a single desktop package, run the module's build with the required `--target`.

```sh
mise -C @game run build -- --target macos-arm64 --project ../project/serakki
mise -C @studio run build -- --target windows-x64
```

- Game builds the renderer, packs the projects and the shared [`project/serakki-tutorial`](../../project/serakki-tutorial/README.md) with the host CLI and stages the target's Electron resources. Studio builds the renderer and bundles a CLI for the selected target.
- `macos-arm64` requires a Mac. `windows-x64` uses the installed MSVC and Windows SDK on Windows and the `xwin` SDK on Mac. Packaging uses the target's Electron distribution and addons.
- Game selects the edition with `--mode game|mini` (default `game`) and content with repeated `--project`; the first project is the default and Mini accepts exactly one. The tutorial pack is the only implicit bundled project and is never a catalog entry; [game-catalog](../domains/game-catalog.md) owns the staged layout. An unpackaged preview reads the same staged `.out/desktop/game/`, so run `pack` before previewing the tutorial.
- Low-level phases operate on shared prepared output; finish a matching sequence before switching source, platform or edition.
- `package-*` only packages and `preview-macos` only opens prepared output; neither rebuilds. `package-win -- --dir` emits only the unpacked app.
- All desktop writers share the native `serakki-desktop` mise lock; close a preview before replacing its files.
- Outputs are unsigned: a macOS `.app`, or an NSIS installer plus `win-unpacked/`, under `<app>/.out/desktop/release/` (`release/mini/` for Mini). Package success does not prove installation, launch, Steam overlay, Cloud or Proton execution.
- The CLI `run` task executes the prepared `@cli/.out/build/serakki.mjs` and fails if it is missing; compile first. Artwork and Image import go through the CLI; Music/SFX import is manual in Studio.

## Launch flags

Pass application arguments after both separators: `mise -C @game run preview-macos -- -- <flags>`.

| Flag | App | Effect |
| --- | --- | --- |
| `--data <dir>` | Game, Studio, CLI | Use this exact user-data root. |
| `--port <n>` | Game, Studio | Loopback server port (defaults: Game 32311, Studio 32310). |
| `--control <port>` | Game, Studio | Loopback Chromium control for automation. |
| `--dev` | Game, Studio | Show Dev Settings; never saved, no cheats, no debugging port. |
| `--steam` | Game | Enable the Steam provider. |
| `--studio <dir>` | Studio | Open a portable project on its Board. |
| `--space <uid>` | Studio | Start a fresh session in this Space definition; requires `--studio`. |
| `--paused` | Studio | Start without automatic simulation; requires `--studio`. |
| `--launch <uuid>` | Studio | Identify one automation invocation. |

- `--data` is the root itself; relative paths resolve against the working directory, so share an absolute path between desktop and CLI. Empty or repeated `--data` fails; there is no environment override and existing data is never moved.
- Parallel previews need distinct `--port`/`--control` values and isolated `--data` roots.
- Close a running copy before changing launch mode; focusing an existing process keeps its mode.
- Launch options never edit Project Start; unknown projects or Spaces fail explicitly.

## Local MCP

Studio serves Local MCP on its listener whenever it runs. Open a project and connect the client to `http://127.0.0.1:<port>/api/mcp`. For an external client, run a tunnel yourself (for example `ngrok http http://127.0.0.1:32310`) and append `/api/mcp` to its HTTPS address. Transport, authentication and cancellation: [authoring-mcp](../domains/authoring-mcp.md).

## Steam identity and overlay

1. Download **Steamworks SDK 1.65** from the [Valve download page](https://partner.steamgames.com/downloads/list) and extract it to ignored `.steam/sdk/`, or set `STEAM_SDK_PATH`.
2. Build the native addon with `mise -C @steam run build`. Game's Electron tasks stage it with the target's SDK library.
3. Launch with `--steam` (Steam launch options must include it); add `--dev` only for development launches.

Identity, overlay, storage root and Auto-Cloud rules: [Steam integration](../domains/steam.md).

## Platform and delivery evidence

- A test run proves behavior on its executing OS. Run the Windows packages on Windows to verify the cross-built runtime.
- Linux has no native build. Linux gameplay validation runs the Windows build through Proton, recording the BuildID, distribution, Proton version and graphics environment, and exercises launch, interaction, overlay, audio, save/reload and Cloud where advertised.
- Game and Studio `build --target` compile and package. `package-*` assembles prepared files. Packaging, upload, installation, launch and gameplay are separate evidence.
- For an authorized implementation or validation task, the agent may deploy the version under test to the development website after verifying the target. See the [infra deployment commands](../../infra/README.md). Production deployment, release publication, and provider, DNS or state-backend changes need separate authorization. A read-only review never deploys.

## Release preparation

- Signing, notarization, version/tag preparation and Steam upload or branch activation have no tasks.
- A published macOS release needs Developer ID signing (`Marek Hanzal (4PC33M37YA)`), hardened runtime and notarization; [entitlements](../../@game/resources/entitlements.mac.plist) and [inherited entitlements](../../@game/resources/entitlements.mac.inherit.plist) allow JIT and Valve's Steam client.
- Credentials stay outside application inputs.
- Keep source and prepared bytes unchanged throughout a delivery; each delivery step (upload, branch readback, install, launch, overlay, Cloud) is separate evidence.
- [Version](version.md) owns compatibility and tags; [changelog](../../changelog/README.md) owns release notes.

## Prototype in a scratch project

Experiments never edit `project/*`. Copy a small project and open it in an isolated data root:

```bash
mkdir -p .out/scratch && cp -R project/serakki-web .out/scratch/proto
mise -C @studio run build -- --target macos-arm64
mise -C @studio run preview-macos -- -- --data "$PWD/.out/scratch/data" --studio "$PWD/.out/scratch/proto" --paused
```

Author through Studio or Local MCP, then drive the Board with MCP `board_command` or `serakki-cli studio play --file <jsonl>` ([studio-command](../domains/studio-command.md)). Delete `.out/scratch/` when done.

## Engine benchmark

The [benchmark task](../../tool/benchmark/mise.toml) measures tick wall time through the native binding on macOS arm64. Run the default matrix or pass scenario names. Scenario versions identify the authored workload and timing method.

```sh
mise -C tool/benchmark run bench
mise -C tool/benchmark run bench -- gameplay-30 scale-008
mise -C tool/benchmark run bench -- nested-inventories
```

Tick scenarios validate gameplay activity in each measured half by replaying its starting checkpoint after timing. Consecutive Tick observations capture activity from short-lived Items.

The opt-in `nested-inventories` scenario records three series. `create` measures one Tick per depth as Open recipes settle. `steady` measures Ticks in the fully populated World with active Intervals and Jobs. `destroy` measures one Tick per global Board as Discard recipes remove its roots and cascade through their descendants. The run verifies the complete cascade immediately after each destruction Tick and the return home when the viewed Inventory is destroyed. Recipe starts, checkpoint checks and restore validation run outside the timing windows. The [scenario definition](../../tool/benchmark/src/constant/NestedInventoryBenchmarkScenario.ts) owns the workload bounds.

Each successful invocation appends its rows to [`benchmark/results.tsv`](../../benchmark/results.tsv). Console deltas use the last row with the same versioned scenario, host and tick count. The first measurement of a series is its baseline.

The `query` task imports the TSV into an in-memory SQLite table called `runs` and prints tab-separated results. Cast numeric columns for arithmetic and numeric sorting.

```sh
mise -C tool/benchmark run query -- "SELECT at_utc, host, CAST(p95_ms AS REAL) AS p95_ms FROM runs WHERE scenario = 'gameplay-30@1' ORDER BY rowid"
```

## Content projects

- PR footage and press media: [`project/serakki-press`](../../project/serakki-press/README.md); record the real window so application cursors are captured.
- Website demo project and landing media: [`project/serakki-web`](../../project/serakki-web/README.md), [Web](../domains/web.md).
- Tutorial practice content: [`project/serakki-tutorial`](../../project/serakki-tutorial/README.md), [player entry](../domains/game-onboarding.md).
- Engine gameplay parity: [`tool/parity`](../../tool/parity/README.md).
- Raw recordings stay outside Git; generated exports and diagnostics go under `.out/`.
