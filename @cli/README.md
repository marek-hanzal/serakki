# Serakki CLI

Standalone Node application for game build/validation, bundling, project stamping, pack optimization and Studio resource commands. Command behavior: [docs/domains/cli.md](../docs/domains/cli.md).

## Setup

Use the [Node-API build tools](../@napi/README.md) and install Game's and Studio's npm dependencies. [`mise.toml`](mise.toml) owns tools and tasks.

```bash
mise trust
mise install
mise -C ../@game run install
mise -C ../@studio run install
mise run install
mise run compile                 # .out/build/serakki.mjs
mise run run -- --help
mise run run -- game build --project ../project/serakki-web
mise run check
mise run build                   # standalone CLI for the host under .out/release/
mise run build-win               # standalone .out/release/win/serakki-cli.exe
```

From the repository root use `mise -C @cli run <task>`. `run` executes the prepared `compile` output and resolves relative paths from `@cli/`. `SERAKKI_ENGINE` selects the Node-API addon.
