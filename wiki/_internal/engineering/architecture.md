# Serakki architecture

Cross-cutting invariants of the modules, processes and runtime. Domain detail lives with its owner: find it through [domain-atlas.md](domain-atlas.md). Gameplay meaning belongs to [game.md](../engine/game.md), authoring semantics to [Game Config](../../../@game/src/game-config/README.md), the project layout to the [Studio persistence map](../../../@studio/main/studio-project/README.md), compatibility to [version.md](version.md), builds and delivery to [development.md](development.md).

## Reading the architecture

Module-owned Dependency Cruiser rules enforce an acyclic runtime module graph. Authored type cycles are rejected except TanStack Start's generated route-tree registration through `getRouter`. The top-level domain graph is not a DAG: two domains may import different modules from each other without a module cycle.

| Edge | Meaning |
| --- | --- |
| behavior | Executes a function, Effect, service, Atom, component or other live operation. |
| contract | Composes a runtime schema, error, constant or other value-level contract. |
| type | TypeScript-erased capability or value shape. |

Name the exact layer and operation; directory names do not imply upstream or downstream. A schema back edge is not runtime behavior; a behavior back edge is real integration even when the module graph stays acyclic.

| Dense cluster | Local map |
| --- | --- |
| Engine and Production values | [`game-runtime`](../../../@game/src/game-runtime/README.md), [`production`](../../../@game/src/production/README.md), [`@engine`](../../../@engine/README.md) |
| Authored schemas | [`game-config`](../../../@game/src/game-config/README.md) |
| Retained scene | [`game-scene`](../../../@game/src/game-scene/README.md) |
| Game sessions and Worker protocol | [`game-worker`](../../../@game/src/game-worker/README.md), [`engine-worker`](../../../@game/src/engine-worker/README.md) |
| Studio persistence | [`@studio/main/studio-project`](../../../@studio/main/studio-project/README.md) |
| Studio form workspace | [`studio-control`](../../../@studio/src/studio-control/README.md) |
| Authored relationships | [`graph`](../../../@studio/src/graph/README.md) |

## Stable boundaries

Production code uses module-local `src/<domain>/<grammar>/<owner>`. Routes, Electron process structure, CLI/worker entrypoints and static assets are the deliberate exceptions. C++ scenarios live in `@engine/test/`; TypeScript tests live in each module's `test/`.

Import an exact well-designed owner directly when the dependency fits. Do not add barrels, forwarding APIs, adapters, registries, caches or umbrella roots to make the graph look cleaner.

- The website may reuse application owners but owns its responsive presentation in `site-*` and demo owners; it never changes native Game or Studio UI.
- Non-UI code never imports a `ui/` module.
- Platform-neutral domains do not import Electron transport or process code.
- Renderer code consumes the pure `@game/contract` seam; process privileges stay in main, preload and utility.
- Electron main may consume product contracts and platform-neutral behavior, never renderer presentation.
- `src/game-value` owns only immutable scalar schemas and imports no aggregate, runtime, authoring or platform owner.
- `src/filesystem-write` owns only mechanical lock, path and file-write capability and imports no product consumer.
- `src/runtime-identity` and `src/item-revision` own the numeric identity and revision contracts. The C++ World issues gameplay identities; host session identities are separate opaque values.
- Game production source and tests never import Studio. Studio may import exact Game owners; CLI and Web may consume both.
- Exact schemas stay upstream from operations inside a module path even when the domain graph has a return edge.

Each module owns its import rules: [Game](../../../@game/.dependency-cruiser.cjs) · [Studio](../../../@studio/.dependency-cruiser.cjs) · [Web](../../../@web/.dependency-cruiser.cjs) · [CLI](../../../@cli/.dependency-cruiser.cjs) · [Benchmark](../../../tool/benchmark/.dependency-cruiser.cjs).

## Process and runtime roots

Each physical process has one Effect execution root:

```text
Electron main → ElectronMainRuntime
renderer      → RendererRuntime
engine Worker → gameEngine.worker / scoped Game Worker server
product CLI   → NodeRuntime.runMain
```

- Mutable process or document state has one named capability owner, installed at an explicit bootstrap, framework/IPC or SDK boundary with a documented lifetime, writer and retirement. Operations receive it through arguments or Effect Context. Immutable build metadata is captured at composition. Wrapping hidden global mutation in an Effect does not establish ownership.
- Game, Studio and Web each own a TanStack Start application, its generated route tree, RootContext and client entry; no router registration, route tree or server context crosses applications. Game and Studio each own Electron main, preload, utility, packaging, UI and styles, with native admission and layout in a pathless `_app` route. Startup opens `/`; Studio routes use `/studio/$projectId`.
- Each Electron main opens its own loopback listener and native backend before the window: Game on port 32311 (game directories, saves, Steam), Studio on 32310 (projects, Build/import, MCP). Each has its own launch-scoped cookie and client generations; protected RPC rejects startup and retirement. Start owns same-origin CSRF and cache headers; unknown paths return 404, unsupported methods 405. Game preload exposes `window.serakki`, Studio `window.serakkiStudio`; renderers use only their own typed contract.
- Local client activation and admitted operations share a semaphore. Accepted work settles before takeover; stale operations fail with 410. Native destruction revokes the exact client binding; reconnect validates it and never reclaims a replaced owner. Replacement discards unsaved Game and Studio state and opens a fresh `/` document; reconnect never replays commands.
- Document discard unmounts React, joins route and command producers, retires Game/Board, then disposes host and registry. The native close handshake acknowledges only after accepted saves, imports and draft decisions settle.
- Interface language: Studio and website text is English at its call sites. Game player UI uses `game-language` (English, Czech, Simplified Chinese) through one `translate(key)` that returns the key on a miss. Authored content translations belong to `pack-translation` ([Game Config](../../../@game/src/game-config/README.md#serapack-translations)).
- Storefront identity is optional and selected with `--steam`; the Steam SDK, overlay and Cloud integration are described in [`@steam`](../../../@steam/README.md#game-host-integration).
- Preferences: each app's `createPreferencesFx` owns the canonical in-memory snapshot. A change is acknowledged when accepted in memory; one scoped writer coalesces the latest snapshot every second, retries isolated failures and makes one final best-effort write at retirement. Malformed content falls back to defaults without a repair write; read failures never seed memory, and an older acknowledgement never clears a newer change. Game writes `game/preferences.json`; Studio writes `preferences.json` (sound, graphics, cursor size only). `window.mode.json` is device-local with confirmed writes. Graphics settings (`shadows`, `advancedMaterials`) change only presentation, never authored data, engine facts or saves.
- `--dev` is read once into the launch-scoped `DeveloperMode`; it only admits development Settings and is not a security or engine boundary.
- Studio owns the Clipboard capability; Game has none. The [`studio-command`](../../../@studio/src/studio-command/README.md) domain owns the current-project command contract shared by MCP and `serakki-cli studio play`.

## Runtime

- The [C++ engine](../../../@engine/README.md) owns every playable World, simulation, queries, interaction holds and semantic projections. Desktop Game and Studio use its Node-API addon in an Electron utility process, the CLI uses it in Node, and Web runs the WASM build in a browser Worker. A host selects its binding explicitly; failure closes admission without falling back.
- The [Game Worker](../../../@game/src/game-worker/README.md) execution capability owns pacing, pause, listener delivery, checkpoint capture and save settlement; its server owns request admission, cancellation, publication credit and retirement. JavaScript binds immutable authored text and resources to C++ projections and holds no live gameplay mirror. All core calls use the single strict SKB2 codec ([engine-worker](../../../@game/src/engine-worker/README.md)).
- `GameConfigSchema` is the authored value. `prepareGameConfigFn` creates the static `GameConfig`; `readCoreGameConfigFn` projects its gameplay subset into SKB2; C++ lowers it once per World into an immutable Catalog. `State` is the serializable gameplay value; a Checkpoint adds sequence, RNG and the identity cursor. They cross only save, restore, inspection and diagnostic boundaries.
- Validation acquires the mandatory [`EngineImage`](../../../@game/src/engine-worker/service/EngineImage.ts) and runs ordinary start admission in a private World. A missing or invalid image is a host failure, never an invalid project.
- The World uses scoped read fences, closed semantic writers and page before-images. A failed command publishes no World, RNG or events; the identity issuer stays outside rollback. Events describe one commit and never become another gameplay store. Gameplay semantics (Production, holds, Spaces, Intervals) belong to [game.md](../engine/game.md).
- `simulation.advance` returns native elapsed milliseconds (`simulatedMs`); presentation counts committed steps as `simulationStep`. Scene time never runs ahead of its Board, and canonical Conditions, Outcomes and timers never read presentation interpolation.
- A listener callback failure cannot roll back the committed World; it freezes the session through the first-failure owner.

## Sessions

- The local backend admits one active application session. The Worker is the only gameplay authority: UI sends explicit intent and renders subscribed Board/Detail projections; the Worker protocol carries only plain commands, results and projections, never Effect or Runtime operations.
- Board gestures name the observed Item instance, definition and cell; the canonical operation rechecks identity and gameplay under its write lock. Studio tools use revision compare-and-set on pinned reads.
- The Worker paces simulation with its own clock in fixed steps and discards excess elapsed time; there is no catch-up or Tick request from UI or Electron. Host, Board, menu and route pause reasons combine into one revisioned playback state. Details: [game-worker](../../../@game/src/game-worker/README.md).
- `InstalledGameFactory` captures the selected directory and save storage, preference capabilities, host lifecycle and diagnostics Clock. New and restored worlds read the current Simple mode and cheat permission; saves keep neither. Each created Game owns its Worker and Scope, and no durable save or playback starts before its real Board is ready.
- Game directories are admitted by reading compiled `pack.json` ([`readGameDirectoryFx`](../../../@game/src/game-directory/fx/readGameDirectoryFx.ts), [`admitGamePackFx`](../../../@game/src/game-pack/fx/admitGamePackFx.ts)). Media stays in the admitted root behind `/api/media/game`; Studio media uses `/api/media/studio` with exact project, resource and version. No archive, extraction or copy exists, and session config does not hot-reload. Catalog layout: [game-catalog](../../../@game/src/game-catalog/README.md).
- Shutdown stops automatic simulation and new admission, cancels uncommitted commands, joins protected commits and accepted host writes, then saves or discards as requested; it never waits for a frame. A command whose commit cannot be established receives `outcome-unknown` without retry. A failed final save leaves the session frozen for retry or discard; installed finalization treats it as terminal. A successor never reuses a save slot before accepted writes finish.
- Native window close claims the active installed Game and finalizes it through its exit route before acknowledging. Navigation keeps the presented route until the destination is ready: no loading screens or fake progress; prepared views commit through View Transitions.
- Entry, tutorial and the authored letter: [game-onboarding](../../../@game/src/game-onboarding/README.md). Scene and presentation disposal: [game-scene](../../../@game/src/game-scene/README.md).
- [`PackageAudio`](../../../@game/src/game-audio/service/PackageAudio.ts) owns one document-scoped package mixer that survives Game disposal; generation-checked replacement prevents stale loads.
- The Studio Board uses its own revision-pinned `StudioBoardGameResource` without package identity or autosave. Installed and Studio Games never share lifecycle ownership.

## Renderer

- React owns routes, screen composition, forms, menus, modal state and disposable projections, never gameplay, catalog, persistence or Game lifecycle truth. Feature Atoms own renderer commands whose result must survive remounts. Route loaders and process services own installed Game acquisition and finalization.
- TanStack Router owns route recognition, parameter decoding and URL construction. Route params keep exact identities through [`encodeRouteIdFn`](../../../@game/src/application-shell/fn/encodeRouteIdFn.ts)/[`decodeRouteIdFn`](../../../@game/src/application-shell/fn/decodeRouteIdFn.ts); no application-owned URL parsing or pathname-prefix matching. Each application registers only its own route tree; no nested React root, RouterProvider, runtime or registry exists inside Start.
- Native controls keep native state; other visual state uses typed `data-ui-*` attributes.
- Retained rendering is downstream of committed state:

```text
Runtime + committed events
→ Tile Presentation visible actor values
→ Game Scene reconciliation and replaceable feedback requests
→ Tile Rendering actors and interpolation
```

- Each mounted scene owns its frame loop, animation, actors and one joined disposal Scope. Animation and audio may lag, redirect or skip without gating gameplay, Tick, publication or save. Tile Interaction submits exact Item Interaction commands.
- Studio editors follow the [Studio form workspace](../../../@studio/src/studio-control/README.md).
- The desktop product uses a local SPA shell; public landing, wiki and legal pages are prerendered, and each example document activates only its own renderer.

## Electron and security

- Electron main owns native windows, privileged IPC and backend composition. Native host domains receive narrow capabilities through their app's `contract/`; application data goes through HTTP and native objects never cross the bridge. The Electron contract may `import type` domain types but never imports application behavior at runtime. `SerakkiBuildSchema` owns the immutable application mode; configs carry no application target.
- The listener binds `127.0.0.1`. App data, SSE and media require the launch-scoped HttpOnly/SameSite cookie and reject foreign origins. Only Electron installs that cookie into its trusted session; no HTTP response issues it; the Start server-function prefix shares that admission. MCP is enabled explicitly (in Studio or `--studio <dir> --mcp`) and serves tools and downloads without authentication; MCP status is available before activation.
- Electron admits only the exact Start origin. Navigation, frames, popups and privileged channels fail closed; permissions deny by default, and only the trusted main renderer may grant file-system access to a user-selected directory, revoked on navigation and close. Permission checks without WebContents reuse only the live document's previously selected roots and descendants; restricted directories are never granted. HTTP(S) links open in the system browser. IPC validates the registered WebContents, main frame and current trusted URL; an ID alone is not authorization.
- Hard reset (Game only) is a trusted, path-free main-process request that relaunches with a one-shot flag bound to the selected root; the new process removes that root before initializing anything, never while the old process can still write.
- Resource URL grants belong to the stable client lifetime and survive SSE reconnect; native destruction retires them. They map captured resource paths, never own directory files.
- A main-process watchdog requests quit when combined Electron memory stays at or above 4 GiB.

## Persistence and data

Each application owns its data root, below the user's home by default:

```text
~/.serakki/diagnostics/  application logs
~/.serakki/game/         registered game paths, saves, preferences, latest incident
~/.serakki-studio/       Studio project catalog, managed projects, preferences, MCP and diagnostics
```

- `--data <directory>` overrides the complete root of the invoked application or CLI (relative to the working directory; empty or repeated values fail). Each process selects its immutable paths once before single-instance admission and shares them with Chromium and storage. Game Steam editions use `.serakki-steam-<SteamID>` with package-scoped saves; Studio never inherits Steam identity. Roots are never scanned, read or migrated automatically, and both apps can run at once.
- The C++ execution owner autosaves a complete checkpoint once per five-minute window of changed gameplay; manual saves and finalization write immediately through the same serialized owner. Persistence observes; it is not gameplay truth.
- Diagnostics: Electron main writes bounded rotating `application.md` and `support.md` (5 MiB, four archives) with best-effort replacement of the app and data roots by `<app-root>`/`<data-root>`; captured incident config and save bytes keep exact replay content. Support exports admit only `support.*` files. Only Studio writes `studio-mcp.md`. Renderer logs batch to the local server best effort and never replay. Incident publication and CLI reads follow [development.md](development.md#cli-game-and-diagnostics-commands); Studio has no incident archive.
- Studio's in-memory project repository is canonical; its filesystem snapshot is asynchronous persistence. Mutations check the expected revision, a scoped autosave coalesces snapshots, and Build, Refresh and exit drain it. External edits become authoritative only through explicit Refresh; there is no watcher, repair mode or second store. MCP and the CLI use the same repository. Repository, drafts, imports, Build and Export: [studio-project](../../../@studio/main/studio-project/README.md).

## Delivery

Build, preview and packaging tasks are described in [development.md](development.md) and the module READMEs.

- `application-build` owns Game's immutable `game|mini` edition. Native Game compilation selects `--mode game|mini`, and Start, Electron and pack preparation must use the same mode. Mini reads only its bundled default and rejects registrations; Studio has no edition.
- The CLI builds projects and stages Game bundles ([CLI](../../../@cli/README.md)); Studio ships the matching CLI executable outside ASAR; the Game payload contains no CLI.
- `EULA.md` and `PRIVACY.md` own application legal text; desktop packages copy them with third-party notices into `licenses/` without an acceptance flow.

## Public website publication

- [`infra/`](../../../infra/README.md) publishes the prepared Web build; Web builds independently of desktop packaging. Details: [`@web`](../../../@web/README.md), [`site-home`](../../../@web/src/site-home/README.md).
- `wiki/` holds the public player/Studio guides and `wiki/_internal/` the local technical contracts. Web publishes only the public corpus; `wiki/_internal/` never reaches public routes, downloads, indexes or bundles.
- Studio MCP bundles its knowledge topics from `wiki/_internal/studio/` through [`KnowledgeCatalog`](../../../@studio/src/authoring-mcp/constant/KnowledgeCatalog.ts). When product behavior changes, update both the public guide and the internal topic.
- Board, production and Studio demos run in separate iframe documents with their own React root, router and renderer host; the Studio demo uses memory history and a temporary memory repository.
- Game and Web use unpatched TanStack packages. Studio keeps one History/Router fix for rejected unsaved-draft departures.
