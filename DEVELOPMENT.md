# Serakki development

[`Argcfile.sh`](Argcfile.sh) owns every repository command; use `argc --help`
and `argc <command> --help` for current arguments. [`mise.toml`](mise.toml)
pins the toolchain. There are no repository npm scripts.

## Local development and CLI

Start with the setup in [`README.md`](README.md). `argc dev` and
`argc dev-control` prepare the selected game before starting Electron;
`dev-control` also exposes the loopback Chromium control endpoint.

```bash
argc preview-cli --build -- --help
argc utils -- --help
```

The first command builds the current product CLI. After that build, drill into
its commands with `argc preview-cli -- <command> --help`. The CLI defaults to
the current directory; authoring and resource import are documented in
[`CONFIG.md`](CONFIG.md). Repository utilities run from source and are excluded
from shipped applications.

## Project selection and previews

Repository commands default to `game/serakki`; `--project <path>` selects another
portable project. `--mini <name>` selects `game/<name>` and Mini mode for build
or macOS preview:

```bash
argc preview-macos --build
argc preview-macos --build --mini serakki-mini
SERAKKI_MODE=mini argc build --project game/serakki-mini
```

Always pass `--build` to preview the current source. Mini launches a fresh
process and shares regular preview output and user data paths. Use a distinct
`--port` for concurrent previews; return to the regular application with
`argc preview-macos --build`. macOS preview accepts `--skip-serapack` when no
bundled game is needed.

## Checks and packaging

Run `argc test <paths...>` for focused regression feedback, `argc typecheck`
for types, and `argc check` for the complete repository gate.

`argc build` compiles the desktop and verifies the selected game's Serapack.
The project artifact lives in its `build/` directory; packaging stages the
verified bundle at `.out/desktop/game/game.serapack` and embeds it in the
application's `game/` resources. Default full Serakki builds also include
`game/serakki-mini` as `serakki-mini.serapack`; Mini and custom-project builds
retain their selected default. Only `game.serapack` designates the default;
other bundled `*.serapack` files are available through Your games. Build and
preview stop when packing or admission fails.

Native packaging commands are `argc package-macos`, `argc package-windows`,
`argc package-linux`, and `argc package-linux-arm64`. They normally clean and
compile the desktop. `--reuse-desktop` packages the current compiled output
without recompilation. Release jobs use `argc desktop:archive <file>` and
`argc desktop:restore <file>` to transport compiled output, preserving file
modes and verifying entrypoints and the exact CLI version.

## Release

Start from clean `main` containing `origin/main`. Existing `changelog/<ref>.md`
files must be committed, using the full tag in the filename:

```bash
argc release v0.5.3
argc release v0.5.3 --wait
```

When the changelog is missing, the command copies `changelog/TEMPLATE.md`,
opens `$EDITOR` (include any flag needed to wait), and asks `Y/n` after editing.
Cancelling keeps the draft without starting the release or changing the version.

With either a new or existing changelog, the command writes the ref's version
(without `v`) to `package.json` and `package-lock.json`, then commits those files
and any new changelog using the changelog's exact text as the commit message.
It skips an empty commit when retrying an unchanged release. `package.json` owns
the application version; GHA stamps the selected game projects during build.
The command creates or verifies the immutable tag, atomically pushes `main`
and the tag, dispatches GHA, and prints its exact run URL. `--wait` waits through
builds and both publications and returns the hosted result. GHA owns building,
signing, packaging, and publication; the local command transfers no artifacts.
Tag pushes alone do not start Release.

Both repositories use the unchanged tagged changelog as their release body and
the tag alone as the title. [`changelog/README.md`](changelog/README.md) owns
release-note conventions. [`.github/workflows/release.yml`](.github/workflows/release.yml)
owns the game/platform matrix; add a game there as one project/mode pair.
The full application embeds the same signed Mini Serapack as the standalone
Mini application. The source repository publishes every game, while `marek-hanzal/serakki-game`
receives only Mini. Configure `SERAKKI_GAME_RELEASE_TOKEN` in the source
repository with Contents write access only to that public repository.

[`ARCHITECTURE.md`](ARCHITECTURE.md#hosted-validation-and-delivery) owns staging,
hosted validation, caches, and distribution boundaries.
[`VERSION.md`](VERSION.md) owns compatibility and release provenance; local
builds remain unsigned Community without release configuration.
