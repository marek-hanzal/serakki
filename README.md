# Serakki

<p align="center">
  <img src="game/serakki/image/t7gotajnzi1aokgvtn405yng.png" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline Electron economy game built around merge, production, and a deterministic data-driven engine. Its Editor authors portable game projects, validates and packs them into Serapacks, runs the real gameplay surface, and exposes authoring tools including MCP, Connections, Chain, Notes, and Artwork. **Item → Connections** inspects typed direct relationships. **Item → Chain** follows authored consequences across items, spaces, and templates. Both use the revision-scoped [Graph Engine](src/graph/README.md), also exposed through MCP.

See [`LICENSE`](LICENSE) for repository terms and [`CREDITS.md`](CREDITS.md) for the people, tools, and third-party resources behind Serakki.

The main menu offers **New Game** for the bundled game and **Continue** when its current save exists. Starting over with existing saves requires confirmation and clears that game’s current, manual, and checkpoint saves through the existing reset lifecycle.

## Start here

Read the smallest entry point needed for the task:

| Task | Start at |
| --- | --- |
| Agent behavior, tests, review | [`AGENTS.md`](AGENTS.md) |
| Source and UI implementation grammar | [`CODE_GRAMMAR.md`](CODE_GRAMMAR.md) |
| Cross-cutting process, Runtime, UI, persistence and security invariants | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Find a domain, public entrypoint or dense local map | [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) |
| Implemented gameplay semantics | [`GAME.MD`](GAME.MD) |
| Project layout, authoring, compiler, validation | [`CONFIG.md`](CONFIG.md) |
| Compatibility, external formats, Serapack provenance | [`VERSION.md`](VERSION.md) |

## Repository map

Search [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) for the owning domain and first public entrypoint; follow its local map only for a dense island. Directory grammar identifies the code layer, source imports the concrete graph, and the owning contract the meaning.

## Setup and commands

[`mise.toml`](mise.toml) pins Node, npm, and [`argc`](https://github.com/sigoden/argc). [`Argcfile.sh`](Argcfile.sh) is the only repository command surface; `package.json` is dependency metadata, not a second task runner.

```bash
mise install
argc install
argc dev
argc check
```

Use `argc --help` for the current command list. Common focused commands are:

```bash
argc typecheck
argc dc
argc test [path ...]
argc build
argc platform-check
argc game:schema
argc translations:sync
argc translations:check
argc dev-control
argc mcp-inspect
```

The repository also builds a local `serakki-cli`. To discover its current commands from source, run `argc preview-cli --build -- --help` once, then use `argc preview-cli -- <subcommand> --help` to walk the command tree. For example, `argc preview-cli -- editor import --help` lists resource types, and `argc preview-cli -- editor import artwork --help` shows the project ID and `--file` arguments. The `--` passes CLI flags to `serakki-cli`; omit `--build` on later calls only when reusing the build you just made. Use `argc preview-cli -- <command> ...` to run a discovered command. This CLI can import Artwork, Music and SFX directly into a saved Editor project; see [`CONFIG.md`](CONFIG.md) for the resource rules.

`argc translations:sync` reconciles every `src/translation/*.yaml` catalog. It extracts configured literal keys, adds missing entries, removes dead static entries, preserves explicit dynamic entries, and sorts the result. `argc translations:check` performs the same work without writing and fails on drift. The renderer bundles those catalogs, negotiates against Electron's preferred languages, and falls back to `en`; there is no generated copy or runtime download.

`argc dc` checks dependency topology across every active module root and standalone TypeScript config. `argc check` runs formatting and translation drift, all TypeScript configurations, a production Electron build, Community Serapack packing and verification, dependency checks, copy/paste detection, and the permanent Vitest suite.

`argc check --skip-serapack` skips bundled game Serapack packing and verification entirely, including the cache lookup. The Electron build and all other checks still run; use plain `argc check` for the complete gate. `argc preview-macos --build --skip-serapack` also skips this step while rebuilding the app, bundling the existing Serapack if available or starting without one.

`argc check --silent` still packs and verifies the bundled game, but suppresses its warning diagnostics. Validation errors and the normal pack summary remain visible.

`argc platform-check` is the narrower hosted macOS/Windows portability gate. It runs the production build plus real filesystem, Electron, pack, source, and schema-writer suites. Use focused tests during implementation; this does not replace the complete closing gate.

Serakki is Electron-only and requires WebGL or WebGPU for its Board. If neither renderer is available, startup shows a standalone graphics alert instead of the game menu. There is no standalone browser distribution or browser-storage fallback. Development uses the Vite renderer and builds the embedded Start server before launch; packaged builds serve the history-routed application through TanStack Start on a local loopback port (default `32310`, selectable with `--port` at launch). Electron main embeds the Nitro middleware and owns the listener lifecycle. Start routes `/api` and OAuth's standard `/.well-known` metadata endpoints for ordinary loopback HTTP clients; UI routes and assets require the Electron session. Native Editor and Game resources still use `serakki://app/`. Disposable build output lives below `.out/` and `.output/`; the official project owns its ignored `game/serakki/build/` artifacts.

Settings → Dev includes a two-click **Hard reset**. It permanently deletes the entire `~/.serakki` data root (including managed Editor projects, installed games, saves, preferences, and logs) and restarts the app. Projects stored outside that root are not deleted.

The Editor's project-scoped MCP tools, output formats, graph queries, and connection modes are documented in [`src/authoring-mcp/README.md`](src/authoring-mcp/README.md).

## Distribution

The application ships as **Serakki** (`dev.marekhanzal.serakki`) with the `serakki-cli` command. Current data uses `~/.serakki`, the `serakki://` protocol, `serakki` writer provenance, and the official `game/serakki` project with package ID `serakki`. Packages use the `SERAPACK` envelope and `.serapack` extension; saves use `.serasave`. Readers accept only the current format; no previous-brand readers, aliases, or automatic data migration are provided.

`argc preview-macos --build` rebuilds and launches an unpacked local arm64 app. Always pass `--build` to platform preview commands so the opened application reflects the current source. A failed Serapack rebuild is reported but does not block this interactive preview: it keeps the last successful bundled Serapack when available, or starts without one. `argc build`, repository checks, and native package commands remain strict. Native package commands create unsigned macOS arm64, Windows x64, Linux x64, and Linux arm64 applications. GitHub exposes the SHA-256 digest of every published release asset.

The macOS application requires macOS 13 (Ventura) or newer, matching Electron 44.

Working branches run the complete repository gate on hosted Linux and the focused platform gate on macOS and Windows; every platform builds and verifies a Community Serapack. `main` deliberately runs nothing. Prerelease tags repeat those gates before packaging, while stable tags package without rerunning them; both publish a GitHub Release. The release workflow can also be dispatched from `main` with an existing `release_tag` to recover delivery without moving that tag; source checkout, version stamping, and artifact names all use the selected tag.

Every tag build creates the official Serapack once, embeds a keyless Sigstore proof for the configured distribution channel, and reuses the exact self-contained bytes in every native package and standalone release artifact. Local and Editor packs are Community. Both states are playable; [`VERSION.md`](VERSION.md) owns soft provenance.
