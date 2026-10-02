# Serakki

<p align="center">
  <img src="game/serakki/image/t7gotajnzi1aokgvtn405yng.webp" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Editor lets authors create portable source projects and test them on the same engine players use. Build produces one-way playable Serapacks; source sharing uses portable project import/export.

## Run locally

[`mise.toml`](mise.toml) pins the toolchain. Install it, then run:

```bash
mise install
argc install
argc dev
```

Run `argc --help` to discover commands and `argc check` for the complete repository gate. [`Argcfile.sh`](Argcfile.sh) owns their definitions; there are no repository npm scripts. The product CLI is exposed through `argc preview-cli --build -- --help`; its authoring commands and resource rules are covered in [`CONFIG.md`](CONFIG.md). Repository-only utilities are exposed through `argc utils -- --help`; they run from source and are not shipped with the application. Existing translation, route-generation, project-version and signing-maintenance wrappers use this same Effect CLI.

Use `argc preview-macos --build --mini serakki-mini` to run `game/serakki-mini/` in Mini mode. The shorthand selects that project and sets `SERAKKI_MODE=mini`; it always rebuilds the preview. Other source directories use `--project <path>`, for example `SERAKKI_MODE=mini argc build --project game/serakki-mini`. Repository project selection defaults to `game/serakki` and is never compiled into the application. The product CLI defaults to the current directory; explicit paths work for every game. Mini hides Your games and redirects direct catalog or Editor entry to the main menu. Its mode remains immutable in an installed application.

Build, development and preview stop on packing or admission failure, without launching an older artifact. `--skip-serapack` explicitly permits macOS preview without a bundled game. Mini preview launches a fresh process; use a different `--port` to run beside another preview. It shares the regular output and data paths; return to the standard build with `argc preview-macos --build`. Native `package-*` commands normally clean and compile the desktop; `--reuse-desktop` instead admits the current compiled output and packages a selected Serapack without recompilation. `desktop:archive` and `desktop:restore` transport compiled output between jobs in the same release, preserving file modes and checking required entrypoints plus the exact CLI version.

The selected project writes its normal `build/` artifact. Packaging stages one verified copy as `.out/desktop/game/game.serapack` and embeds it in the application's `game/` resources. Package identity comes only from admitted `config.meta.id`; archive filenames are locators. User overrides, saves and installation paths follow that metadata identity. Duplicate IDs within one catalog source are rejected. `argc dev` and `argc dev-control` prepare the selected project in this same staging root before Electron starts. The Release workflow builds every project/mode pair in its single release matrix: `serakki` in `game` mode and `serakki-mini` in `mini` mode. Add a game by adding one pair there; the matrix deduplicates application modes, compiles once per mode without game data, signs one fresh canonical Official Serapack per game after restoring only that project by its `game-<Git tree hash>` cache key or checking it out on a miss, and packages its exact bytes for macOS arm64, Windows x64, Linux x64 and Linux arm64. Both tag triggers and manual dispatch build the complete matrix; dispatch selects only the immutable source tag. Release assets use stable, version-free names: `<project>.serapack` and `<project>-<platform>.<extension>`. Publication waits for the complete matrix and keeps every game's artifacts in this repository's release. Every release, including dev tags, then automatically copies only Serakki Mini to `marek-hanzal/serakki-game`, preserving the exact artifact bytes. Both repositories publish normal GitHub Releases. Public tags point to the public repository's own default branch, never to source commits. Set the source repository's `SERAKKI_GAME_RELEASE_TOKEN` Actions secret to a token with Contents write access only to `serakki-game`. The Game source cache workflow seeds original project trees on `main`, so source branches and release tags can reuse them. Validation still runs against the current CLI on every Game run; snapshots are saved before release version stamping. Neither publication requires a changelog. The stable filenames support `/releases/latest/download/<filename>` links without rebuilding the website. Local builds without release configuration remain unsigned Community. GHA supplies `SERAKKI_RELEASE_ISSUER` and `SERAKKI_RELEASE_IDENTITY`; the build embeds that exact trust channel. Both values must be configured together, and signing or Official staging requires them. Without a configured channel, the application never classifies a signature as Official; release staging rejects content that does not verify as Official. Custom application branding and installation/data isolation remain separate work.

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
