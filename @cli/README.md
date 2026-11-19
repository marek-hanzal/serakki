# Serakki CLI

The standalone Node application owns game build/validation, schema generation,
diagnostic replay and Studio resource commands. Its commands and tests live here;
Studio owns authoring/compiler operations; Game owns player/runtime contracts. CLI owns its test fixtures. CLI, Studio and Game
run in separate processes with their own engine instances and workers.

`serakki-cli studio play --file scene.jsonl` sends a complete Board command batch
to the currently open project in a running Studio. It requires neither a project
flag nor Local MCP activation and never starts another application. Use global
`--data` to select that instance's data root. Each nonblank JSONL row uses the
[shared Studio command contract](../@studio/src/studio-command/README.md), with
optional `atMs` for local timeline playback. Reset and mode changes are explicit
commands. Cancellation retires directing and cancels a held pointer gesture.

## Setup and use

On macOS arm64, prepare the [Node-API build tools](../@napi/README.md) and both Studio's and Game's
npm dependencies. Their desktop builds are not required.

```bash
mise trust
mise install
mise exec -- npm --prefix ../@game ci
mise exec -- npm --prefix ../@studio ci
mise run install
mise run compile
mise run run -- --help
mise run run -- game build --help
mise run run -- game build --project ../project/serakki-web
```

Commands above run inside `@cli/`; from the repository root use
`mise -C @cli run <task>`. `run` executes the prepared `.out/build/serakki.mjs` with Node.
`compile` emits platform-neutral JavaScript only. `run` and `test` prepare the
Mac host binding; each distribution build prepares only its target binding.
`SERAKKI_ENGINE` selects the engine built by `@napi/`. Each command resolves its
relative file arguments from `@cli/` when invoked through mise.

Repeat `game build --project <path>` to compile several projects sequentially;
each writes its own `build/`. With no project flag, build uses the current
directory. `game bundle --project <path> [--project <path> ...] --output <new-dir>`
copies those prepared builds into `default/` and `pack/<encoded packageId>/`,
without recompilation. The destination must be new. `--mode mini` accepts only
one default project; the default `game` mode permits other bundled packs.
The CLI owns bundle publication, copy lifetime and artifact verification; the Game
catalog owns slot admission. No `application-build` helper or standalone bootstrap runs.

`serakki-cli project stamp --root <directory> --serakki <release>` validates
`project.json` in the given directory and its immediate children against Studio's
current [ProjectSchema](../@studio/src/game-config-source/schema/ProjectSchema.ts).
Invalid JSON or schema failures are reported and skipped. Writer compatibility,
compilation and media files are irrelevant to stamping; any valid release version
can replace any previous writer major. There is no recursive search.
Only `project.json.serakki` changes; gameplay `version`, `revision`, authored
content and media stay intact. Projects already at the requested version are
validated and left untouched. Each validation/write holds the existing Studio
project lock and publishes the file atomically. Write or lock failures fail the
command; earlier successful stamps remain. Only the current schema is accepted;
no migration runs. Normal project loading and builds keep their compatibility gates.

`mise run check` runs the existing CLI scenarios, TypeScript, local Biome/Grit
and Dependency Cruiser, jscpd and Knip. npm, the lockfile and tooling configs belong to this module.

[`vite.config.ts`](vite.config.ts) declares the CLI and image worker as ordinary
Vite Node entries, with a flat `.mjs` output layout. Both process entries belong
to CLI. Source execution resolves codec JavaScript/WASM from this module's
`node_modules/`; its vendored WebP archive is local under `vendor/`. Web and Game's
pack task invoke `compile` and `run`, without producing a distribution.

## Distribution with Studio

```bash
mise install
mise run build-macos
mise run build-win
```

`build` completes both sequentially. Pinned `@yao-pkg/pkg` 6.25.0 uses enhanced
SEA with exact Node 26.13.0 runtimes. `.pkgrc.json` declares emitted ESM chunks,
the CLI's image worker, its own codec JS/WASM and the staged NAPI image.
Each platform first compiles current source, stages its matching binding and
packages before the shared `serakki-desktop` lock is released. Source build
output stays in `.out/build/`; final executables stay in `.out/release/macos/`
and `.out/release/win/`, so another compile does not erase distributions.
All builds run on macOS arm64; Windows x64 is a runtime target.

The result is `serakki-cli` or `serakki-cli.exe`, usable without Node or the
checkout. The packager owns its VFS, worker startup and native-addon extraction
cache. No Serakki bootstrap, shell launcher or extraction helper participates.
Studio's complete platform build produces and includes the matching executable
under its `resources/cli/`, outside ASAR. Game never ships CLI.

Studio's macOS Settings can copy that executable to `~/.local/bin/serakki-cli`.
An exact current copy is owned; different bytes (including another CLI build)
require explicit Replace. Permission repair only restores executability;
removal only admits the exact current bytes and retains the existing filesystem
claim protection. The installed copy is independent of Studio's location and
changes only through explicit replacement after an update. No symlink, receipt
or updater exists. Windows ships the executable without automatic PATH or
registry installation. Shell completion remains generated by Effect CLI.
