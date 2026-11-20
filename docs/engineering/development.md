# Serakki development

Each `@` module owns its tools and tasks in `mise.toml`; `mise -C <module> tasks ls` and the module README are authoritative, and the CLI documents itself through `--help`. All builds run on macOS arm64; Windows x64 is a cross-build target and Linux runs it through Proton.

## Install

```bash
mise -C <module> trust
mise -C <module> install        # pinned tools
mise -C <module> run install    # npm dependencies, where provided
```

- There is no repository install hook, root tool set or automatic dotenv/Terraform operation. The root [`mise.toml`](../../mise.toml) only forwards shortcuts to module tasks.
- Modules that import Game or Studio source (Studio, Web, CLI, benchmark) also need those modules' `install`.
- Native modules need Xcode Command Line Tools; distributions require macOS 14 or later.

## Local validation

There is no hosted CI. [Testing](testing.md) owns scope, evidence and closing gates.

- Each module pins its own Biome, TypeScript, Dependency Cruiser, jscpd and Knip in mise and keeps their configuration locally.
- Exceptions stay exact and documented beside their declaration; no baselines or success overrides.
- Knip findings mean delete or move to the real owner; never add a downstream consumer to keep an owner alive.

## Application builds

Game and Studio use explicit builds followed by Electron preview; neither has a Vite dev server. Build current source before preview.

- Game `build-*` runs `renderer → pack → electron-<platform> → package-<platform>`; Studio runs `renderer → CLI build-<platform> → electron-<platform> → package-<platform>`.
- Game selects the edition with `--mode game|mini` (default `game`) and content with repeated `--project`; the first project is the default and Mini accepts exactly one. There are no implicit bundled projects; [game-catalog](../domains/game-catalog.md) owns the staged layout.
- Low-level phases operate on shared prepared output; finish a matching sequence before switching source, platform or edition.
- `package-*` only packages and `preview-macos` only opens prepared output; neither rebuilds. `package-win -- --dir` emits only the unpacked app.
- All desktop writers share the native `serakki-desktop` mise lock; close a preview before replacing its files.
- Outputs are unsigned: a macOS `.app`, or an NSIS installer plus `win-unpacked/`, under `<app>/.out/desktop/release/`. Package success does not prove installation, launch, Steam overlay, Cloud or Proton execution.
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
| `--mcp` | Studio | Start Local MCP on the launch port; requires `--studio`. |
| `--launch <uuid>` | Studio | Identify one automation invocation. |

- `--data` is the root itself; relative paths resolve against the working directory, so share an absolute path between desktop and CLI. Empty or repeated `--data` fails; there is no environment override and existing data is never moved.
- Parallel previews need distinct `--port`/`--control` values and isolated `--data` roots.
- Close a running copy before changing launch mode; focusing an existing process keeps its mode.
- Launch options never edit Project Start; unknown projects or Spaces fail explicitly.

## Local MCP

Open a Studio project, enable **Local MCP** (or launch with `--studio <dir> --mcp`) and connect the client to `http://127.0.0.1:<port>/api/mcp`. For an external client, run a tunnel yourself (for example `ngrok http http://127.0.0.1:32310`) and append `/api/mcp` to its HTTPS address. Transport, authentication and cancellation: [authoring-mcp](../domains/authoring-mcp.md).

## Steam identity and overlay

1. Download **Steamworks SDK 1.65** from the [Valve download page](https://partner.steamgames.com/downloads/list) and extract it to ignored `.steam/sdk/`, or set `STEAM_SDK_PATH`.
2. Build the addon: `mise -C @steam run build-macos`. Game's `electron-*` tasks stage it with the SDK library.
3. Launch with `--steam` (Steam launch options must include it); add `--dev` only for development launches.

Identity, overlay, storage root and Auto-Cloud rules: [Steam integration](../domains/steam.md).

## Platform and delivery evidence

- Build tasks run on a macOS arm64 host and cross-compile Windows x64. A test run proves behavior only on the executing OS; Windows runtime and packaged-app evidence comes from Windows.
- Linux has no native build. Linux gameplay validation runs the Windows build through Proton, recording the BuildID, distribution, Proton version and graphics environment, and exercises launch, interaction, overlay, audio, save/reload and Cloud where advertised.
- `build-macos` / `build-win` compile and package; `package-*` only assembles prepared files without verifying them. Signing, version/tag automation and Steam upload have no tasks. Packaging, upload, installation, launch and gameplay are separate evidence.
- For an authorized implementation or validation task, the agent may deploy the version under test to the development website with `mise run web:deploy-dev` ([infra](../../infra/README.md)) after verifying the target. Production deployment, release publication, and provider, DNS or state-backend changes need separate authorization. A read-only review never deploys.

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
mise -C @studio run build-macos
mise -C @studio run preview-macos -- -- --data "$PWD/.out/scratch/data" --studio "$PWD/.out/scratch/proto" --mcp --paused
```

Author through Studio or Local MCP, then drive the Board with MCP `board_command` or `serakki-cli studio play --file <jsonl>` ([studio-command](../domains/studio-command.md)). Delete `.out/scratch/` when done.

## Content projects

- PR footage and press media: [`project/serakki-press`](../../project/serakki-press/README.md); record the real window so application cursors are captured.
- Website demo project and landing media: [`project/serakki-web`](../../project/serakki-web/README.md), [Web](../domains/web.md).
- Engine benchmark: [`tool/benchmark`](../../tool/benchmark/README.md).
- Engine gameplay parity: [`tool/parity`](../../tool/parity/README.md).
- Raw recordings stay outside Git; generated exports and diagnostics go under `.out/`.
