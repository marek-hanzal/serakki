# Serakki CLI

The standalone Node application owns game build/validation, schema generation,
diagnostic replay and Studio resource commands. Its commands and tests live here;
Studio owns authoring/compiler operations; Game owns player/runtime contracts. CLI owns its test fixtures. CLI, Studio and Game
run in separate processes with their own engine instances and workers.

## Setup and use

On macOS arm64, prepare the [Node-API build tools](../@napi/README.md) and both Studio's and Game's
npm dependencies. Their desktop builds are not required.

```bash
mise trust
mise install node npm
mise exec -- npm --prefix ../@game ci
mise exec -- npm --prefix ../@studio ci
mise run install
mise run build
mise run run -- --help
mise run run -- game build --help
mise run run -- game build --project ../project/serakki-web
```

Commands above run inside `@cli/`; from the repository root use
`mise -C @cli run <task>`. `run` executes the prepared `.out/serakki.mjs` with Node.
`SERAKKI_ENGINE` selects the engine built by `@napi/`. Each command resolves its
relative file arguments from `@cli/` when invoked through mise.

Repeat `game build --project <path>` to compile several projects sequentially;
each writes its own `build/`. With no project flag, build uses the current
directory. `game bundle --project <path> [--project <path> ...] --output <new-dir>`
copies those prepared builds into `default/` and `pack/<encoded packageId>/`,
without recompilation. The destination must be new. `--mode mini` accepts only
one default project; the default `game` mode permits other bundled packs.
The Game catalog owns the distribution layout and copy lifetime. CLI owns only
argument admission; no `application-build` helper or standalone bootstrap runs.

`mise run check` runs the existing CLI scenarios, TypeScript, local Biome/Grit
and Dependency Cruiser. npm, the lockfile and tooling configs belong to this module.

[`vite.config.ts`](vite.config.ts) declares the CLI and image worker as ordinary
Vite Node entries, with a flat `.mjs` output layout. Both process entries belong
to CLI. Codec JavaScript and WASM remain runtime dependencies in this module's
`node_modules/`; its vendored WebP archive is local under `vendor/`. No custom build
plugin or application-build helper participates. Web and Game's pack task invoke
this CLI directly; Electron installer packaging remains separate work.
