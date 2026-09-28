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
| Cross-cutting process, Runtime, UI, persistence and security invariants | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Find a domain, public entrypoint or dense local map | [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) |
| Implemented gameplay semantics | [`GAME.MD`](GAME.MD) |
| Project layout, authoring, compiler, validation | [`CONFIG.md`](CONFIG.md) |
| Compatibility, external formats, Serapack provenance | [`VERSION.md`](VERSION.md) |

## Repository map

| Zone | Owns | Navigate from |
| --- | --- | --- |
| Gameplay state and execution | Runtime, Item/space commands, Tick, save and live Game lifecycle | [`src/game-runtime/README.md`](src/game-runtime/README.md) |
| Production | Conditions, inputs, lines, jobs, delivery and outcomes | [`src/production-line/README.md`](src/production-line/README.md) |
| Retained gameplay presentation | Tile projection/rendering/motion/interaction and concrete scenes | [`src/game-scene/README.md`](src/game-scene/README.md) |
| Authored source | Foundational values, completed Config, source files, resources, diagnostics, validation and compiler | [`src/game-config/README.md`](src/game-config/README.md) |
| Artifacts and compatibility | Serapack admission/artifact/catalog, saves and release provenance | [`VERSION.md`](VERSION.md) |
| Editor persistence | Portable repository, renderer project session, IPC, Notes and Build | [`electron/main/editor-project/README.md`](electron/main/editor-project/README.md) |
| Authored relationships | Shared DataScript graph, bounded queries, Connections and Chain | [`src/graph/README.md`](src/graph/README.md) |
| Application and platform | Launcher, renderer runtime/shell/settings, routes and Electron | [`ARCHITECTURE.md`](ARCHITECTURE.md) |

For an exact domain role and first public entrypoint, search [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md). Directory grammar identifies the code layer; source imports and Dependency Cruiser identify the concrete graph; the owning contract identifies meaning.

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


MCP output names identify their representation. Tools without a format suffix return designed, concise text; `_json` tools return one valid JSON document. Plural JSON readers keep shared revision, snapshot and issue metadata in that one document. Mutations return text describing changed identities and the resulting revision or note timestamp. There are no JSONL readers or compatibility aliases.

Every MCP tool publishes explicit behavior annotations: reads are non-destructive and read-only; creates are additive; edits, replacements, reordering and deletion may overwrite existing information. All tools operate in a closed project/schema domain. Required revision or note-timestamp guards make repeated identical requests idempotent by rejecting stale replays; unguarded writes do not promise replay safety. Output schemas remain unadvertised, and response content is unchanged.

| Purpose | Tools |
| --- | --- |
| Gameplay and authoring handbook | `knowledge` |
| Text discovery and inspection | `project`, `item_collection`, `item_detail`, `item_lines`, `template_collection`, `template_detail`, `note_collection`, `note_detail`, `artwork_collection` |
| Text relationship discovery | `graph_search`, `graph_connections`, `graph_operations`, `graph_path`, `graph_flow`, `graph_traverse`, `graph_audit`, `graph_batch` |
| Structured documents | `project_json`, `item_json`, `items_json`, `item_line_json`, `item_lines_json`, `template_json`, `graph_operations_json` |
| Structured schema discovery | `schema_json`, `graph_schema_json` |


MCP `graph_schema_json` documents the focused graph tools and selective hydration. `graph_search` finds titled nodes by name or identity; `graph_connections` reads direct relationships; `graph_operations` lists, counts or groups authored operations with participant, search and scalar filters. `graph_path` finds structural paths, while `graph_flow` lists directed paths through authored operations with explicit rules and stochastic facts, without evaluating gameplay feasibility. `graph_traverse` explores broader structural neighborhoods and requires explicit edge kinds beyond one hop. `graph_batch` runs up to eight named queries on one snapshot, with independent statuses and presentation. Discovery returns compact text with short operation references, exact node IDs and snapshot pins. `graph_audit` answers factual questions about disconnected content, authored producers, usage and configured behavior, with independent template/reference facts, exact operation references and count mode. It does not evaluate gameplay rules or label design errors. Connections, operations and audits support compact continuation. `graph_operations_json` hydrates selected operation references; `items_json` and `item_lines_json` provide complete item/line documents. See the [graph contract](src/graph/README.md).

MCP Board Templates have focused collection/detail reads. `template_detail` shows occupied/free cell counts and a zero-based ASCII board (X right, Y down) with separate symbols and exact item identities for every placement. Maps over 10,000 cells are explicitly omitted, with the complete placement legend retained. Templates have canonical JSON through `template_json`, creation, patching, deletion and ordered cell edits. All mutations use the project revision; descriptions point to exact input schemas. See [Template authoring](CONFIG.md#mcp-board-template-authoring) for the workflow and cell-operation contract.

MCP `schema_json({ id, resolveDepth })` optionally inlines registered schema references. `resolveDepth` defaults to `0` (the original response) and accepts integers from `0` through `2`; each followed `$ref` consumes one level, independently per branch. Cycles, unknown references, and references at the limit remain visible as `$ref`. Embedded local fragment references retain their original resource identity. The shallow limit avoids enormous expanded authoring schemas; request remaining `$ref` IDs separately. It bounds reference depth, not a fixed response byte size.

Enable Local or Remote MCP from the Editor's MCP screen for the open project. Both use `/api/mcp` on the application's launch port. Remote MCP opens the configured ngrok tunnel and requires OAuth on that route, including for localhost clients while Remote is enabled. The CLI can still list and edit saved Editor projects, but it does not start MCP.

## Distribution

The application ships as **Serakki** (`dev.marekhanzal.serakki`) with the `serakki-cli` command. Current data uses `~/.serakki`, the `serakki://` protocol, `serakki` writer provenance, and the official `game/serakki` project with package ID `serakki`. Packages use the `SERAPACK` envelope and `.serapack` extension; saves use `.serasave`. Readers accept only the current format; no previous-brand readers, aliases, or automatic data migration are provided.

`argc preview-macos --build` rebuilds and launches an unpacked local arm64 app. Always pass `--build` to platform preview commands so the opened application reflects the current source. A failed Serapack rebuild is reported but does not block this interactive preview: it keeps the last successful bundled Serapack when available, or starts without one. `argc build`, repository checks, and native package commands remain strict. Native package commands create unsigned macOS arm64, Windows x64, Linux x64, and Linux arm64 applications. GitHub exposes the SHA-256 digest of every published release asset.

The macOS application requires macOS 13 (Ventura) or newer, matching Electron 44.

Working branches run the complete repository gate on hosted Linux and the focused platform gate on macOS and Windows; every platform builds and verifies a Community Serapack. `main` deliberately runs nothing. Prerelease tags repeat those gates before packaging, while stable tags package without rerunning them; both publish a GitHub Release. The release workflow can also be dispatched from `main` with an existing `release_tag` to recover delivery without moving that tag; source checkout, version stamping, and artifact names all use the selected tag.

Every tag build creates the official Serapack once, embeds a keyless Sigstore proof for the configured distribution channel, and reuses the exact self-contained bytes in every native package and standalone release artifact. Local and Editor packs are Community. Both states are playable; [`VERSION.md`](VERSION.md) owns soft provenance.
