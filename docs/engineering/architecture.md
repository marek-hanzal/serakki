# Serakki architecture

Cross-cutting invariants of the modules, processes and runtime. Module ownership, import direction and the `src` layout are in [AGENTS.md](../../AGENTS.md#architecture); domain owners in [docs/README.md](../README.md); gameplay meaning in [game.md](../game/game.md); authoring in [authoring.md](../game/authoring.md); compatibility and persisted data in [version.md](version.md); builds in [development.md](development.md).

## Stable boundaries

Module-owned Dependency Cruiser rules enforce an acyclic runtime module graph: [Game](../../@game/.dependency-cruiser.cjs) · [Studio](../../@studio/.dependency-cruiser.cjs) · [Web](../../@web/.dependency-cruiser.cjs) · [CLI](../../@cli/.dependency-cruiser.cjs) · [Benchmark](../../tool/benchmark/.dependency-cruiser.cjs). Authored type cycles are rejected except TanStack Start's generated route-tree registration through `getRouter`. The top-level domain graph is not a DAG.

- The website may reuse application owners but owns its responsive presentation in `site-*` and demo owners; it never changes native Game or Studio UI.
- Non-UI code never imports a `ui/` module.
- Platform-neutral domains do not import Electron transport or process code.
- Renderer code consumes the pure `@game/contract` seam; process privileges stay in main, preload and the engine process.
- Electron main may consume product contracts and platform-neutral behavior, never renderer presentation.
- `src/game-value` owns only immutable scalar schemas and imports no aggregate, runtime, authoring or platform owner.
- `src/filesystem-write` owns only mechanical lock, path and file-write capability and imports no product consumer.
- `src/runtime-identity` and `src/item-revision` own the numeric identity and revision contracts. The C++ World issues gameplay identities; host session identities are separate opaque values.
- Exact schemas stay upstream from operations inside a module path even when the domain graph has a return edge.

## Process and runtime roots

Each physical process has one Effect execution root:

```text
Electron main → ElectronMainRuntime
renderer      → RendererRuntime
engine Worker → gameEngine.worker / scoped Game Worker server
product CLI   → NodeRuntime.runMain
```

- Mutable process or document state has one named capability owner, installed at an explicit bootstrap, framework/IPC or SDK boundary with a documented lifetime, writer and retirement. Operations receive it through arguments or Effect Context. Immutable build metadata is captured at composition. Wrapping hidden global mutation in an Effect does not establish ownership.
- Game, Studio and Web each own a TanStack Start application, its generated route tree, router registration and client entry; no router registration, generated route tree or server context crosses applications. Each composes its document from the Game-owned [`RootContext`](../../@game/src/routing/context/RootContext.ts), [`createDocumentRootRouteFn`](../../@game/src/routing/fn/createDocumentRootRouteFn.tsx), [`createSerakkiRouterFx`](../../@game/src/routing/fx/createSerakkiRouterFx.tsx) and [`hydrateStartDocumentFx`](../../@game/src/renderer/fx/hydrateStartDocumentFx.tsx), passing its own root-route inputs, route tree, view-transition types and host activation. Web, which may consume Studio, mounts Studio's own `$projectId` route files into its tree at Studio's route IDs ([web](../domains/web.md#runtime-invariants)). Game owns the Electron process owners (trusted renderer, windows, instance admission, engine process and IPC, lifecycle, preload API); Studio's main, preload and contract extend them with its project, MCP and command capabilities. Each app owns its packaging and UI composition over the shared Game primitives ([G21](code-grammar.md)), with native admission and layout in a pathless `_app` route. Startup opens `/`; Studio routes use `/studio/$projectId`.
- Each Electron main opens its own loopback listener and native backend before the window: Game (game directories, saves, Steam) and Studio (projects, Build/import, MCP) on their own ports ([launch flags](development.md#launch-flags)). Each has its own launch-scoped cookie and client generations; protected RPC rejects startup and retirement. Game's `server` and `client` own the backend core every app shares: the client registry, SSE, client open/close, the renderer connection and the host and admission middleware. Each main hands its own listener its own extension of [`LocalBackend`](../../@game/src/server/service/LocalBackend.ts) ([`GameLocalBackend`](../../@game/src/server/service/GameLocalBackend.ts), [`StudioLocalBackend`](../../@studio/src/server/service/StudioLocalBackend.ts)) as the request context's `serverHost.local`, and its `router-register.d.ts` registers that type, which types the shared middleware; routes reach the backend only through that context; Studio adds its events, generation-bound requests and CLI admission. Start owns same-origin CSRF and cache headers; unknown paths return 404, unsupported methods 405. Game preload exposes `window.serakki`, Studio `window.serakkiStudio`; renderers use only their own typed contract.
- Local client activation and admitted operations share a semaphore. Accepted work settles before takeover; stale operations fail with 410. Native destruction revokes the exact client binding; reconnect validates it and never reclaims a replaced owner. Replacement discards unsaved Game and Studio state and opens a fresh `/` document; reconnect never replays commands.
- Document discard unmounts React, joins route and command producers, retires Game/Board, then disposes host and registry. The native close handshake acknowledges only after accepted saves, imports and draft decisions settle.
- Interface language: Studio and website text is English at its call sites. Game player UI uses `game-language` (English, Czech, Simplified Chinese) through one `translate(key)` that returns the key on a miss. Authored content translations belong to `pack-translation` ([authoring.md](../game/authoring.md#serapack-translations)).
- Preferences: one [`createPreferencesFx`](../../@game/src/settings/fx/createPreferencesFx.ts) per app owns that app's canonical in-memory snapshot and its writer under the app's schema: Studio stores the shared core, Game extends it with player preferences. Both reach their backend through the same preferences server functions. Electron main opens the window in the stored `windowMode` and is that field's only writer ([`PreferencesSchema`](../../@game/src/settings/schema/PreferencesSchema.ts)). Graphics settings change only presentation.
- `--dev` is read once into the launch-scoped `DeveloperMode`; it only admits development Settings and is not a security or engine boundary.
- Studio owns the Clipboard capability; Game has none. The [`studio-command`](../domains/studio-command.md) domain owns the current-project command contract shared by MCP and `serakki-cli studio play`.

## Runtime

- The [C++ engine](../domains/engine.md) owns every playable World, simulation, queries, interaction holds and semantic projections. Desktop Game and Studio use its Node-API addon in the engine process (an Electron `utilityProcess`), the CLI uses it in Node, and Web runs the WASM build in a browser Worker. A host selects its binding explicitly; failure closes admission without falling back.
- The [Game Worker](../domains/game-worker.md) execution capability owns pacing, pause, listener delivery, checkpoint capture and save settlement; its server owns request admission, cancellation, publication credit and retirement. JavaScript binds immutable authored text and resources to C++ projections and holds no live gameplay mirror. All core calls use the single strict SKB3 codec ([engine-worker](../domains/engine-worker.md)).
- `GameConfigSchema` is the authored value. `prepareGameConfigFn` creates the static `GameConfig`; `readCoreGameConfigFn` projects its gameplay subset into SKB3; C++ lowers it once per World into an immutable Catalog. `State` is the serializable gameplay value; a Checkpoint adds sequence, RNG and the identity cursor. They cross only save, restore and inspection boundaries.
- Validation acquires the mandatory [`EngineImage`](../../@game/src/engine-worker/service/EngineImage.ts) and runs ordinary start admission in a private World. A missing or invalid image is a host failure, never an invalid project.
- A failed command publishes no World, RNG or presentation; the identity issuer stays outside rollback. Command records describe one commit for presentation and never become another gameplay store.
- `simulation.advance` returns native elapsed milliseconds (`simulatedMs`); presentation counts committed steps as `simulationStep`. Scene time never runs ahead of its Board, and canonical Conditions, Outcomes and timers never read presentation interpolation.
- A listener callback failure cannot roll back the committed World; it freezes the session through the first-failure owner.

## Sessions

- The local backend admits one active application session. The Worker is the only gameplay authority: UI sends explicit intent and renders subscribed Board/Detail projections; the Worker protocol carries only plain commands, results and projections, never Effect or Runtime operations.
- Board gestures name the observed Item instance, definition and cell; the canonical operation rechecks identity and gameplay under its write lock. Studio tools use revision compare-and-set on pinned reads.
- [`InstalledGameLayer`](../../@game/src/installed-game/layer/InstalledGameLayer.ts) captures the host context (selected directory and save storage, preference capabilities, host lifecycle, diagnostics) once and provides it to every Game it creates. New and restored worlds read the current Simple mode; saves keep no preference. Each created Game owns its Worker and Scope, and no durable save or playback starts before its real Board is ready.
- Saves capture complete engine checkpoints through one serialized owner; persistence observes and is never gameplay truth. Slots and cadence: [version.md](version.md#save-slots).
- Game directories are admitted by reading compiled `pack.json` ([version.md](version.md#playable-directory)). Media stays in the admitted root behind `/api/media/game`; Studio media uses `/api/media/studio` with exact project, resource and version. Session config does not hot-reload. Catalog layout: [game-catalog](../domains/game-catalog.md).
- Shutdown stops automatic simulation and new admission, cancels uncommitted commands, joins protected commits and accepted host writes, then saves or discards as requested; it never waits for a frame. A command whose commit cannot be established receives `outcome-unknown` without retry. A failed final save leaves the session frozen for retry or discard; installed finalization treats it as terminal. A successor never reuses a save slot before accepted writes finish.
- [`GameEngineResourceFx`](../../@game/src/installed-game/service/GameEngineResourceFx.ts) is the one installed Game lifetime owner: open, release, reset, restore, failed-bootstrap discard, close and retirement run in one FIFO queue to completion, and caller interruption only stops waiting. A failed bootstrap stays a sticky receipt until its exact discard, which also clears the save only when the receipt is an exact verified save failure of that package; a lifecycle failure is a permanent fail-stop for that renderer owner. Native window close requests the owner's idempotent close, which refuses every later open, and presents the `/action/exit` frame before acknowledging unless the owner was idle without a Game; meanwhile lifecycle action routes stay pending and a failed final save shows no fatal page. Navigation keeps the presented route until the destination is ready: no loading screens or fake progress; prepared views commit through View Transitions.
- [`PackageAudio`](../../@game/src/game-audio/service/PackageAudio.ts) owns one document-scoped package mixer that survives Game disposal. [`GameAudio`](../../@game/src/game-audio/ui/GameAudio.tsx) binds a session's cues and playlist to the mixer its host passes; the Studio Board passes its own per-session [`createStudioGameAudioFx`](../../@studio/src/studio-board/fx/createStudioGameAudioFx.ts).
- The Studio Board uses its own revision-pinned `StudioBoardGameResource` without package identity or autosave. Installed and Studio Games never share lifecycle ownership.

## Renderer

- React owns routes, screen composition, forms, menus, modal state and disposable projections, never gameplay, catalog, persistence or Game lifecycle truth. Feature Atoms own renderer commands whose result must survive remounts. Navigation never owns Game lifetime: route loaders request lifetime operations and routes read the owner's state.
- TanStack Router owns route recognition, parameter decoding and URL construction. Route params keep exact identities through [`encodeRouteIdFn`](../../@game/src/routing/fn/encodeRouteIdFn.ts)/[`decodeRouteIdFn`](../../@game/src/routing/fn/decodeRouteIdFn.ts); no application-owned URL parsing or pathname-prefix matching. Each application registers only its own route tree; no nested React root, RouterProvider, runtime or registry exists inside Start.
- Retained Three.js WebGPU rendering is downstream of committed state: Runtime and committed presentation → Tile Presentation visible actor values → Game Scene reconciliation and feedback requests → Tile Rendering actors and interpolation ([game-scene](../domains/game-scene.md)).
- Each mounted scene owns its frame loop, animation, actors and one joined disposal Scope. Animation and audio may lag, redirect or skip without gating gameplay, Tick, publication or save.
- The desktop product uses a local SPA shell; public landing, wiki and legal pages are prerendered, and each example document activates only its own renderer.

## Electron and security

- Electron main owns native windows, privileged IPC and backend composition. Native host domains receive narrow capabilities through their app's `contract/`; application data goes through HTTP and native objects never cross the bridge. The Electron contract may `import type` domain types but never imports application behavior at runtime.
- The listener binds `127.0.0.1`. App data, SSE and media require the launch-scoped HttpOnly/SameSite cookie and reject foreign origins. Only Electron installs that cookie into its trusted session; no HTTP response issues it; the Start server-function prefix shares that admission. MCP runs with Studio and serves tools and downloads without authentication ([authoring-mcp](../domains/authoring-mcp.md)).
- Electron admits only the exact Start origin. Navigation, frames, popups and privileged channels fail closed; permissions deny by default, and only the trusted main renderer may grant file-system access to a user-selected directory, revoked on navigation and close. Permission checks without WebContents reuse only the live document's previously selected roots and descendants; restricted directories are never granted. HTTP(S) links open in the system browser. IPC validates the registered WebContents, main frame and current trusted URL; an ID alone is not authorization.
- Resource URL grants belong to the stable client lifetime and survive SSE reconnect; native destruction retires them. They map captured resource paths, never own directory files.

## Persistence and data

Each application owns its data root ([`createSerakkiUserDataPathsFn`](../../@game/src/data/fn/createSerakkiUserDataPathsFn.ts)), below the user's home by default: `~/.serakki/` for Game (diagnostics, registered games, saves, preferences) and `~/.serakki-studio/` for Studio.

- `--data <directory>` overrides the complete root of the invoked application or CLI. Each process selects its immutable paths once before single-instance admission and shares them with Chromium and storage. Game Steam editions use their own per-account root ([steam](../domains/steam.md)); Studio never inherits Steam identity. Roots are never scanned, read or migrated automatically, and both apps can run at once.
- Diagnostics: Electron main writes bounded rotating logs ([`DiagnosticLogFiles`](../../@game/src/diagnostics/constant/DiagnosticLogFiles.ts)) with the app and data roots replaced by placeholders. Renderer logs batch to the local server best effort and never replay.
- Studio's in-memory project repository is canonical; its filesystem snapshot is asynchronous persistence. External edits become authoritative only through explicit Refresh; there is no watcher, repair mode or second store. MCP and the CLI use the same repository ([studio-project](../domains/studio-project.md)).

## Delivery

- `edition` owns Game's immutable `game|mini` edition; Start, Electron and pack preparation must use the same mode ([development.md](development.md#application-builds)). Mini reads only its bundled default and rejects registrations; Studio has no edition.
- Studio ships the matching CLI executable outside ASAR; the Game payload contains no CLI.
- `EULA.md` and `PRIVACY.md` own application legal text; desktop packages copy them with third-party notices into `licenses/` without an acceptance flow.
- [`tool/licenses`](../../tool/licenses/README.md) compiles the one third-party notices file every distribution ships, [`licenses/THIRD-PARTY-NOTICES.txt`](../../licenses/THIRD-PARTY-NOTICES.txt), from the Game, Studio, Web and CLI lockfiles and the hand-kept notices [`licenses/licenses.txt`](../../licenses/licenses.txt) lists. Desktop packages copy it into `licenses/` and Web publishes it at `/licenses/THIRD-PARTY-NOTICES.txt`. Shipped code that no lockfile package carries, such as a runtime, a native library or a library pre-bundled inside a package, needs a hand-kept notice.

## Public website publication

- [`infra/`](../../infra/README.md) publishes the prepared Web build; Web builds independently of desktop packaging ([web](../domains/web.md)).
- `wiki/` holds only the public player/Studio guides. Agent and engineering documentation lives in `docs/` and never reaches public routes, downloads, indexes or bundles.
- Studio MCP bundles its knowledge topics from `docs/mcp/` through [`KnowledgeCatalog`](../../@studio/src/authoring-mcp/constant/KnowledgeCatalog.ts). When product behavior changes, update both the public guide and the internal topic.
- Board, production and Studio demos run in separate iframe documents with their own React root, router and renderer host; the Studio demo uses memory history and a temporary memory repository.
- Game and Web use unpatched TanStack packages. Studio keeps one History/Router fix for rejected unsaved-draft departures.
