# Serakki

<p align="center">
  <img src="game/serakki/image/t7gotajnzi1aokgvtn405yng.png" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Editor lets authors create portable games and test them on the same engine players use.

## Run locally

[`mise.toml`](mise.toml) pins the toolchain. Install it, then run:

```bash
mise install
argc install
argc dev
```

Run `argc --help` to discover commands and `argc check` for the complete repository gate. [`Argcfile.sh`](Argcfile.sh) owns their definitions; there are no repository npm scripts. The product CLI is exposed through `argc preview-cli --build -- --help`; its authoring commands and resource rules are covered in [`CONFIG.md`](CONFIG.md). Repository-only utilities are exposed through `argc utils -- --help`; they run from source and are not shipped with the application. Existing translation, route-generation, project-version and signing-maintenance wrappers use this same Effect CLI.

Use `argc preview-macos --build --mini demo` to test the project in `game/demo/` as Mini. The option sets `SERAKKI_MODE=mini` and `SERAKKI_GAME=demo`, requires that project directory, and always rebuilds the local application. Its game uses the same strict pack/cache/staging flow as the default project. Packing or admission failure stops preparation before packaging or launch. `--skip-serapack` skips packing and staging the game, including cached artifacts. Mini preview launches a fresh process; close the existing preview or choose a different `--port` to run both. The preview shares the regular macOS application output and data paths; close Mini and return to the standard game build with `argc preview-macos --build`.

Build inputs default to `SERAKKI_MODE=game` and `SERAKKI_GAME=serakki`. `SERAKKI_GAME` selects one project directory under `game/`, not a gameplay ID or an archive path. `argc build --mini demo` uses the same Mini selection as macOS preview and is equivalent to `SERAKKI_MODE=mini SERAKKI_GAME=demo argc build`. Build, development and macOS preview stop when packing or verification fails; they never launch an older artifact after failure. Only the explicit macOS preview flag `--skip-serapack` permits preparation without a bundled game. All `package-*` commands clean desktop output and run this canonical build before platform packaging; their inputs use the same environment variables. The archive's own metadata still determines its ID, title, version and filename. `game` exposes the full application. `mini` is the limited application mode, independent of the selected project. It hides Your games and its shortcut, and redirects direct catalog or Editor entry to the main menu. Multiple limited application builds use the same mode with different `SERAKKI_GAME` values, such as `serakki-mini` or `demo`; no mode registry or identity mapping is required. Repository commands only supply environment defaults; a missing selected project fails through normal filesystem loading.

The selected project writes its normal `build/` artifact. Packaging stages one verified copy in `.out/desktop/game/` and embeds it under the application's `game/` resources. `argc dev` and `argc dev-control` prepare the selected project in this same staging root before Electron starts. The Release workflow builds every project/mode pair in its `release_games` matrix: `serakki` in `game` mode and `serakki-mini` in `mini` mode. Add a game by adding one pair there; the same matrix signs one canonical Official Serapack per game and packages its exact bytes for macOS arm64, Windows x64, Linux x64 and Linux arm64. Both tag triggers and manual dispatch build the complete matrix; dispatch selects only the immutable source tag. Release assets use stable, version-free names: `<project>.serapack` and `<project>-<platform>.<extension>`. Publication waits for the complete matrix and keeps every game's artifacts in this repository's release. Stable tags then copy only Serakki Mini to `marek-hanzal/serakki-game`, preserving the exact artifact bytes. Prereleases stay only in the source repository. Public tags point to the public repository's own default branch, never to source commits. Set the source repository's `SERAKKI_GAME_RELEASE_TOKEN` Actions secret to a token with Contents write access only to `serakki-game`. Neither publication requires a changelog. The stable filenames support `/releases/latest/download/<filename>` links without rebuilding the website. Local builds without release configuration remain unsigned Community. GHA supplies `SERAKKI_RELEASE_ISSUER` and `SERAKKI_RELEASE_IDENTITY`; the build embeds that exact trust channel. Both values must be configured together, and signing or Official staging requires them. Without a configured channel, the application never classifies a signature as Official; release staging rejects content that does not verify as Official. Custom application branding and installation/data isolation remain separate work.

## Find your way

| Looking for | Read |
| --- | --- |
| Gameplay rules | [`GAME.MD`](GAME.MD) |
| Game projects, Editor authoring, validation, and CLI import/pack | [`CONFIG.md`](CONFIG.md) |
| Runtime, Electron, persistence, security, and delivery | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Versions, saves, Serapack format, and provenance | [`VERSION.md`](VERSION.md) |
| An owning domain or its local map | [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) |
| Editor MCP tools and graph queries | [`src/authoring-mcp/README.md`](src/authoring-mcp/README.md), [`src/graph/README.md`](src/graph/README.md) |
| Agent workflow and implementation rules | [`AGENTS.md`](AGENTS.md), [`CODE_GRAMMAR.md`](CODE_GRAMMAR.md) |

[`LICENSE`](LICENSE) explains repository terms; [`CREDITS.md`](CREDITS.md) credits the people, tools, and resources behind Serakki.
