# Serakki architecture

This is the global map of implemented ownership and lifecycle. It keeps only cross-cutting invariants. Use [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) to find a domain and follow its local README for a dense island.

Gameplay meaning belongs to [`GAME.MD`](GAME.MD), portable authoring to [`CONFIG.md`](CONFIG.md), persisted compatibility to [`VERSION.md`](VERSION.md), agent work rules to [`AGENTS.md`](AGENTS.md), and implementation grammar to [`CODE_GRAMMAR.md`](CODE_GRAMMAR.md).

## Reading the architecture

Serakki's authored module graph is acyclic and checked by [Dependency Cruiser](.dependency-cruiser.cjs). Its top-level domain graph is not a DAG: two domains may import different modules from each other without forming a module cycle.

Use exact edge language:

| Edge | Meaning |
| --- | --- |
| behavior | Executes a function, Effect, service, Atom, component, or other live operation. |
| contract | Composes a runtime schema, error, constant, or other value-level contract. |
| type | TypeScript-erased capability or value shape. |

Do not infer `upstream` or `downstream` from directory names. Name the exact layer and operation. A schema back edge is not runtime behavior; a behavior back edge is real integration even when the module graph stays acyclic.

The important dense clusters are:

| Cluster | Shape | Local map |
| --- | --- | --- |
| Runtime and Production | Real behavior in both directions for aggregate validation/cleanup and canonical Runtime mutation | [`src/game-runtime/README.md`](src/game-runtime/README.md), [`src/production-line/README.md`](src/production-line/README.md) |
| Authored schemas | Game Value is foundational; Config, Item, Location and Production compose its scalar contracts | [`src/game-config/README.md`](src/game-config/README.md) |
| Retained scene | Game Scene owns Board transitions and feedback requests; Tile Rendering draws actors and Tile Interaction owns gestures. Game Shell and Game Scene also share one explicit UI behavior seam. | [`src/game-scene/README.md`](src/game-scene/README.md) |
| Editor persistence | Renderer products, filesystem Project Repository, MCP and Electron IPC cross through exact capability, transport and replacement lifecycles | [`electron/main/editor-project/README.md`](electron/main/editor-project/README.md) |
| Authored relationships | Editor and MCP share one publication-scoped DataScript query backend | [`src/graph/README.md`](src/graph/README.md) |

## Stable boundaries

Production code uses flat `src/<domain>/<grammar>/<owner>` topology. A deeper directory is a real ownership boundary, not visual filing. Routes, Electron process structure, CLI/worker entrypoints and static assets are the deliberate exceptions. Tests live only under `test/` and mirror the smallest useful production owner.

Semantic ownership is not access control. Import an exact well-designed owner directly when the dependency fits. Do not duplicate behavior or add barrels, forwarding APIs, adapters, registries, caches or umbrella roots to make the graph look cleaner.

The stable graph-wide constraints are:

- The website may reuse application owners, but owns its frame scaling and responsive presentation. Website-only layout requirements must never change native Game or Editor UI; keep those adaptations under `website/`.
- Non-UI code never imports a `ui/` module.
- Platform-neutral domains do not import Electron transport or process code.
- Renderer code may consume only the pure `electron/contract` seam, never Electron main/preload or the Electron package.
- Electron main may consume product contracts and platform-neutral behavior, never renderer presentation.
- `src/game-value` owns only immutable scalar schemas and imports no aggregate, runtime, authoring or platform owner.
- `src/filesystem-write` owns only mechanical lock, path and file-write capability and imports no product consumer.
- `src/item-revision` stays upstream of Runtime and command owners except for its exact type-only Game Value ID contract.
- Game Tick may orchestrate Job, Delivery and item-schedule lifecycle; those owners never import Tick clock, replay or loop.
- Game Session stays package-independent; `installed-game → playable-game → game-session` is the live capability direction.
- Exact schemas stay upstream from operations inside a concrete module path even when the domain-level graph has a return edge.

The executable details are in [`.dependency-cruiser.cjs`](.dependency-cruiser.cjs). Product meaning belongs here, in the smallest local map, or in the owning semantic contract; it is not mirrored into consumer allowlists.

## Process and runtime roots

Each physical process has one Effect execution root:

```text
Electron main → ElectronMainRuntime
renderer      → RendererRuntime
product CLI   → NodeRuntime.runMain
```

TanStack Start routes `/api` and OAuth metadata requests to the Editor MCP handler that Electron main composes for the open project. Electron main owns the listener and optional ngrok tunnel, but no API path dispatch. Local MCP enables direct `/api/mcp` access. Remote MCP tunnels the same port and requires OAuth on the same route for every client while enabled. The product CLI remains a separate Node runtime for project and game commands; it does not start MCP.

Application Runtime also owns the renderer's one process-lifetime Atom registry/runtime bridge. `RendererRuntime` is a stable execution boundary: the entrypoint installs one explicit host Layer before execution, and only that selection creates the process ManagedRuntime. Selection cannot be replaced, including after disposal. Electron service selection lives in `ElectronRendererLayer`; generic execution never falls back to a native host. The boundary retains exact lower capabilities and never becomes a second source of their state. Ordinary components, callbacks and IPC handlers do not create private runtimes or Promise schedulers.

Editor operations consume domain-owned Effect capabilities. Project Repository owns canonical CRUD and idle settlement. Editor Project Host owns optional backend readiness, Refresh and external invalidation; Project Transfer and Project Directories own independently available source transfer and native catalog actions. Resource Files owns selected-file import, Resource Source Path owns native path identity, and Resource Optimization owns explicit native conversion. Build Repository and Export remain separate compilation and artifact-export capabilities; Editor MCP owns its client operations. Editor controls derive availability from the selected Context and concrete method presence, never a parallel feature-flag store. Missing optional integrations do not prevent core editing; an unavailable requested action fails explicitly rather than calling a fake host. Electron factories receive narrow late transport getters from `ElectronRendererLayer`, so constructing command Atoms never requires preload. Editor UI and authoring operations do not access `window.serakki`. Renderer Lifecycle owns native close-failure subscriptions. Scope owns invalidation/overview/close subscriptions; the process-owned MCP request bridge stops producers and aborts requests before Board shutdown. The platform-neutral `authoring-session/layer/EditorLayer.ts` composes one Project Write Admission, Unsaved Changes owner and Editor Board owner, using the host's exact Atom registry, diagnostics and Project Resource URLs. Owner Atoms remain registry-local projections and clear on release. Renderer bootstrap acquires the MCP request bridge after creating the router, using those exact shared Editor owners. Bootstrap owns a child of the explicitly supplied renderer process Scope. Its readiness fiber, native drag guard, MCP bridge and controlled-close subscriptions retire before host release. Failed bootstrap closes that child immediately; failed subscription acquisition unwinds partially registered producers; host disposal releases the shared Board owner exactly once. These boundaries change neither the filesystem authority nor the one renderer runtime/registry. Clipboard, application diagnostics, CLI installation, shell completion, application-data actions, last-played package preferences and installed incident archives have independent semantic Context capabilities. Their native factories also receive late narrow transport getters from the renderer host Layer. Logging and incident writes retain their best-effort, fire-and-forget boundary; native transport failure cannot replace the product failure being reported. Scene and session callbacks capture selected dependencies when their owner is acquired, rather than selecting a platform during the callback.

Editor and Launcher command Atoms use `src/application-runtime/atom/RendererCommandRuntime.ts` to borrow the selected root Context lazily. Domain Effects retain their typed service requirements until this explicitly dynamic process execution edge. Its opaque Context does not promise every desktop service; required service lookup remains a hard failure when the selected host omits it. Feature-module imports neither acquire services nor capture individual capabilities. The bridge builds no process Layers and owns no repository, Board or native subscription. Atom supplies the executing registry and command Scope; families, retention and admitted writes keep their existing owners. Atom execution and proxy-launched fibers share the selected ManagedRuntime's supervision. Disposal rejects new commands, interrupts and joins active work (including settlement of accepted uninterruptible writes), closes retained Atom scopes and then releases host services. This host boundary provides no in-memory Project repository or browser Editor by itself.

The renderer root constructs one Serapack Catalog and Renderer Lifecycle capability. Bootstrap publishes those exact objects for mounted subscriptions and readiness; non-UI operations resolve them from Context. Launcher startup retains its existing hydration and Hero sequencing. A missing required service cannot silently turn a command into a no-op.

Sound, cheat availability, appearance accent and window mode have independent preference capabilities. Their native factories bind narrow transport getters without reading preload during construction. Writable preferences serialize per host: queued writes remain interruptible, while an admitted native write holds its permit through settlement even if its command unmounts. Sound remains optimistic, cheats publish after persistence, and window-mode events remain native-authoritative. Native window-mode subscription cleanup belongs to its caller Scope; renderer bootstrap explicitly uses the renderer process Scope.

Each live Game owns one child Game Session runtime and Scope. HMR may restart application state; it is not an ownership handoff.

The Effect packages share one exact stable version in the manifest and lockfile. Serakki deliberately uses the tagged unstable React Atom, CLI and Node platform APIs through direct imports; exact pins and the owning lifecycle/command tests govern upgrades. Node entrypoints import `NodeServices` and `NodeRuntime` subpaths to avoid loading unused integration peers. Concurrent command Atoms preserve synchronous successes and failures without a scheduling yield. Yields remain only where a product admission window, cancellation point or bounded work loop requires them; synchronous completion alone needs no artificial pending state. Only an isolated typed Cause failure becomes a recoverable UI error; defects, interruption and composite Causes retain their lifecycle/error boundary.

## Runtime

Serakki has three game forms:

```text
GameConfig → prepared static definition with a read-only Item catalog
Runtime    → canonical live gameplay snapshot
State      → serializable gameplay state
```

`GameConfigSchema` is the canonical JSON/IPC shape. At admission, `prepareGameConfigFn` creates the detached `GameConfig` snapshot with `itemById`; runtime, hydration and presentation read that catalog rather than arbitrary properties of a record. `serializeGameConfigFn` produces the canonical DTO at write/transport boundaries. The two representations have one-way preparation and explicit publication, not synchronized mutable stores.

Game Runtime owns one `SubscriptionRef<CommittedTransition>`:

```text
CommittedTransition { sequence, previousRuntime, runtime, events }
```

Every production write enters the same transaction boundary:

```text
resolve live facts
→ plan against one pinned snapshot
→ build an immutable candidate
→ validate the complete candidate
→ commit Runtime and events once
```

Failure, interruption and an unchanged event-free result publish nothing. Successful Runtime becomes visible immediately; events describe that exact commit and never form another store. Nested Runtime reads during planning see the pinned pre-transition snapshot passed to the update, never a partially built candidate.

Subscribers own current-plus-tail observation. Runtime listeners ignore event-only transitions; event listeners receive later batches without historical replay. Slow callbacks may lag without delaying truth, Tick or save. Callback failure cannot roll back its commit, but enters the existing session fail-stop.

The complete mutation, Tick and session navigation is in [`src/game-runtime/README.md`](src/game-runtime/README.md). Gameplay semantics remain in [`GAME.MD`](GAME.MD).

## Session and installed Game

Game Session composes Runtime, Tick, save, command/listener scopes and first-failure publication. Playable Game adds resource URLs and presentation fail-stop without package identity. Game Incident records session transitions and failures for both Installed Game and Editor Board; only installed packages produce Serapack-backed incident archives. Installed Game adds Serapack/save bootstrap, resource leases and serialized package lifecycle.

The renderer root selects one `SerapackStorage` and one `GameSaveStorage`. Catalog operations retain that exact package storage; `InstalledGameFactory` captures those storage capabilities plus the host Clock, Tick Clock and Runtime Identity for later fresh Game creation. Each created Game owns its own session and Scope. Installed sessions start paused through load, restore and reset; only the mounted Board with a closed Game Menu admits automatic playback. Electron main owns one monotonic Tick clock that freezes on `powerMonitor` suspend or screen lock. It subtracts their overlapping span once, after both resume and unlock. Preload exposes an authorized clock read; every desktop Tick wake samples main before admitting elapsed simulation time, so renderer power-event ordering cannot create a sleep backlog. Only simulation uses this clock; diagnostics and persistence retain Effect Clock. Editor Manual pause remains session-owned. Installed Game shell subscribes to native pause notifications through `RendererLifecycle`, opens its menu and pauses the exact session loop until menu closure completes. Native resume/unlock never closes that menu. The playable route pauses its exact departing session on committed leave, so Settings, Cheats and other pages cannot resume it. The shell retires pending UI commands without resuming the departing session; mounting the returned Board with a closed menu resumes playback and rebases elapsed time. GameLoop keeps the latest pause/resume intent across pending Tick or clock-rebase work, independently of semaphore waiter order. Tick independently caps a single observed elapsed gap at 10 minutes and discards excess debt. The installed resource authority retains its existing lifecycle lock and leases, and reset or failed-save recovery clears the same save storage used by creation, autosave, manual save and restore. Lower package and Game operations never select an Electron storage implementation themselves.

Electron main inspects and hashes portable Serapacks as streams. Import admits configuration, semantic invariants and typed Resource references, then copies the original archive without temporary resource extraction. Neither import nor first installation decodes images or validates audio bodies. First use extracts raw resource ranges into a content-hash installation; matching installations are reused optimistically without checking their extracted bodies. Renderer bootstrap receives config plus lazy same-origin `serakki://app/game/resource` URLs, never the archive or resource bytes. The protocol serves contained native files on demand and preserves byte ranges for media. Editor project resources use the sibling `serakki://app/editor/resource` boundary selected by the desktop Project Resource URLs capability. Serapack extraction belongs only to playable installations, not Editor source import.

Project Resource URLs owns host-selected URL sessions for exact project/UID/version identities. Session admission and URL resolution are synchronous. Mounted resource presentation opens a lease only after React commit; per-resource subscriptions resolve requested identities lazily and resource versions invalidate only replaced assets. Each Editor Board captures the selected host and retains a separate URL lease through its child Game disposal, including bootstrap rollback. Closing the presentation provider cannot release the Board's lease. Lower consumers select no native URL fallback. The memory backend pins admitted resource sources when each session opens and lazily creates binary URLs through explicit host callbacks; existing URL sources require no body handling. Binary URLs remain shared until the last resolving consumer closes, and old sessions retain their admitted sources across project rename or deletion.

React mount state is never desired-Game state. Same-package acquisition shares one provisional lease; explicit load adopts it. A different package finalizes the current resource before acquisition.

Ordinary shutdown stops Tick, stops command producers, flushes or discards the latest stable Runtime as requested, then releases the owner scope with its subscriptions and runtime. Fatal quiesce closes transition subscriptions earlier. Concurrent cleanup joins the same attempt. A failed final save leaves the underlying Game Session frozen and capable of retry or explicit discard. Installed Game finalization treats that failure as terminal: its renderer authority retains one critical error and rejects successor acquisition rather than retrying. Reset and Editor replacement use discard-only disposal.

Native window close claims the exact active or provisional installed Game and delegates finalization to its exit route before acknowledging the trusted close handshake. A visible window waits for the completed route's painted frame and short presentation hold. A hidden/minimized window skips that paint wait; becoming hidden during either frame or the hold also completes it and cancels the pending presentation callbacks. Background frame scheduling never owns save or shutdown completion.

Action-route entry follows the same visibility boundary: visible routes wait for the current native view transition before heavy work and retain the readable action hold, while hidden routes proceed without those presentation waits. Becoming hidden releases an in-flight transition or action-hold wait, including the exit route's wait before finalization. The exit route delegates its minimum duration to this visibility-aware hold instead of adding a second router timer.

The Editor owns a separate revision-pinned `EditorBoardGameResource`. It uses the same gameplay surface without installed-package identity or autosave. Its deferred Game creation and reset retain the owner's selected diagnostics, resource URLs, Clock and Runtime Identity; later callers cannot replace those host services. Installed and Editor Games never share lifecycle ownership.

Editor Board route and publication operations resolve that exact capability from the renderer Context. Its OwnerAtom exposes readiness and the same owner to mounted React bindings for state, toolbar actions and scene capture; non-UI route and publication operations never use it as a fallback service lookup. The process composition closes the MCP producer bridge before shutting down the Board owner and clearing that projection.

## Renderer

Route parameter owners preserve canonical exact identities before loaders, draft guards and navigation consumers run. [`encodeRouteIdFn`](src/application-shell/fn/encodeRouteIdFn.ts) and [`decodeRouteIdFn`](src/application-shell/fn/decodeRouteIdFn.ts) reserve a `~`-prefixed JSON string segment for unpaired UTF-16 surrogates, literal `.`/`..` and identities beginning with `~`; other identities retain ordinary URI encoding. Each introducing route transforms only its own parameter, so nested IDs are encoded once. The same route options feed desktop and standalone Editor trees. Native Editor resource URLs carry project/resource identities as validated JSON strings through the UTF-8 query boundary. Transport never narrows `IdSchema` or changes repository identity.

React owns routes, screen composition, forms, menus, modal state, command presentation and disposable projections. Feature Atoms own renderer commands whose admission/result must survive remounts. Route loaders and process services own lifecycle work; component effects do not.

[`editor-entry/ui/mountEditorFx.tsx`](src/editor-entry/ui/mountEditorFx.tsx) mounts the actual Editor over the already selected document host. It admits required core services and the canonical registry from that exact runtime, while its caller Scope owns the React root and routed session. [`createEditorRouterFx.tsx`](src/editor-entry/ui/createEditorRouterFx.tsx) uses fresh route instances generated from the canonical Editor file-route definitions. The standalone tree imports neither the desktop `/editor` admission parent nor Launcher or installed-Game routes. Exact route IDs and literal `getRouteApi` bindings preserve tool, draft and search ownership without initializing desktop route objects. Route execution remains the existing dynamic runtime edge; entry composition admits required services rather than a shared root-context type promising desktop availability. Disposal retires route execution and settles the router's exact pending render acknowledgement before aborting and joining accepted route work, then releases the same active Board owner. TanStack's Transitioner has no unmount acknowledgement settlement; this typed framework boundary follows its clear-before-settle protocol and has a mounted regression proof. Neither mounting nor routing constructs another renderer runtime or registry. This entry does not select a repository or integrate the website.

[`editor-entry/fx/createMemoryEditorLayerFx.ts`](src/editor-entry/fx/createMemoryEditorLayerFx.ts) admits one memory repository and composes it with the same Editor Layer and its resource URL host. Diagnostics and the canonical Atom registry remain selected by the document host. The memory store owns accepted Projects, Notes and resource sources; reads and seeds are detached, writes are serialized, and the existing authoring admission and publication flow updates the same revision-pinned Board. Native import, resource optimization, directory, Build and MCP capabilities are absent. Metadata resource replacement is supported; native file replacement rejects explicitly. This backend is ephemeral and supplies no filesystem persistence or website demo seed.

Editor Shell owns the unsaved leave decision and project-write settlement; its required `EditorHostNavigationProvider` supplies the outer destination. Desktop composition additionally settles catalog operations before returning to Main Menu or the game catalog according to the leave intent. Native window close remains the renderer bootstrap handshake, never a required shell subscription. It rechecks dirty drafts after Editor operations settle and joins work admitted during Save or Discard decisions before acknowledging closure. The host container owns Editor dimensions; the desktop root retains its full viewport.

TanStack Router owns application route recognition, parameter decoding and URL construction. UI reads typed route hooks; loader, blocker and transition boundaries consume native route matches and params. Navigation uses typed destinations and params, including identity replacement. Draft ownership compares matched route identities and decoded params, never pathname prefixes or application-owned URL parsing. Native resource protocols and HTTP endpoint dispatch remain separate transport boundaries.

React never owns gameplay, package/catalog, persistence or Game lifecycle truth. Native controls keep native state; other semantic visual state uses typed `data-ui-*` projection. Accessibility-only semantics and reduced-motion branches are outside Serakki's product contract.

Retained gameplay rendering is downstream:

```text
Runtime + committed events
→ Tile Presentation visible actor values
→ Game Scene reconciliation and replaceable feedback requests
→ Tile Rendering actors and interpolation
```

Each mounted scene provides its own demand frame loop, animation driver, animator, actor store, surface and presentation capabilities to lower constructors through Context. Native callbacks retain the acquisition Context; these scene instances never enter the renderer process root. The scene owns one joined disposal Scope with explicit dependency ordering, including actors before their parent surface. Acquisition registers cleanup before interruption can escape, and admitted disposal runs to completion. Game identity, host, gesture policy and callbacks remain explicit. Texture stores and interaction admission keep their caller-owned route lifetimes across canvas remounts. Pending Board captures are scene-owned: interruption retires only the requesting capture, and scene disposal cancels scheduled work and fails all pending captures before closing the frame loop. An uncancellable native encoding result cannot publish after retirement or delay scene disposal.

Tile Interaction owns pointer gestures and submits exact Item Interaction commands. Runtime commits immediately; animation and audio may lag, redirect, collapse or skip without gating gameplay, Tick, publication or save. See [`src/game-scene/README.md`](src/game-scene/README.md).

The router uses history routing in development and packaged Electron. TanStack Start serves the packaged renderer with SSR disabled for the application routes; client bootstrap keeps the existing Launcher, Editor, and Game behavior. Electron main loads the Nitro middleware in its own Node runtime, binds the local HTTP listener on `127.0.0.1`, and closes it with the app. Development builds that middleware before launching Electron while the renderer uses Vite. The default port is `32310`; `--port` selects a different port only at launch. Renderer bootstrap requires WebGL or WebGPU before mounting Launcher or the router; if neither is available, it renders a standalone graphics alert. Pixi admits only those two backends, preferring WebGL. `/` owns the Launcher startup splash; Launcher creates no Game; the Game parent owns the installed resource. Blocking load, leave, reset, recovery and exit operations are explicit action leaves.

## Electron and security

Electron main owns native windows, protocols, privileged IPC and GUI-side filesystem composition. Window-mode requests persist the preference before publishing it to the renderer; applying it to the native window is best effort. Native acknowledgement failures are diagnostic only, while preference-write failures remain observable to the caller. Node-compatible Project and MCP transport capabilities live under their semantic `src` owners; Electron main composes MCP, while the CLI uses Project capabilities for its own commands. Renderer domains receive typed capabilities through `electron/contract`; native objects and managed project-internal paths never cross it. The shared Electron contract may import canonical domain types with `import type`; those references are erased and do not execute domain schemas or backend dependencies. Runtime imports of application behavior or Electron process implementation remain forbidden. `GameRuntimeEnumSchema` owns the runtime vocabulary used by domain code and the transport. A user-selected Resource or Serapack source crosses only as Electron's native path identity so main can validate and copy it without transporting its bytes.

Hard reset is a trusted, path-free main-process request. It relaunches with a one-shot reset flag and exits the old process; the replacement process removes the canonical application data root before initializing diagnostics, repositories, or gameplay services. It never removes the root while the old application can still write into it.

Electron's installation storage owns filesystem leases before returning lazy installed-resource URLs. `loadSerapackFx` holds every returned candidate through its consumer Scope; the Game owns that Scope from bootstrap until successful saved disposal or explicit discard. Bootstrap failure/interruption releases it, while a failed final save retains it. Launcher Hero/About use their existing Atom scopes. Native lease tokens belong to the exact renderer generation; destruction or renderer-process failure releases that generation, including acquisition still in flight. An unsuccessful release conservatively leaves the native pin in place.

Installation housekeeping uses the same cross-process storage lock as catalog reads, installation, import, removal and lease changes. Its process markers use conservative PID liveness; unknown ownership or another live instance suspends the sweep, including that instance's distinct bundled catalog. Each pass reads at most 32 entries, admits at most four installation candidates and removes at most four directories, yielding between entries. It joins the catalog admission gate before taking the storage lock, then releases both before removing detached quarantine trees; slow deletion does not hold foreground catalog operations behind it. The first background opportunity is 30 seconds after initialization, then every ten minutes; import, removal and lease release request a one-second debounced opportunity. Successful routine cleanup stays quiet; recoverable failures remain diagnostic and retryable.

Only the managed `game/installed` tree participates. Exact canonical package/hash directories with admitted installation metadata become eligible after neither current bundled/user Serapack nor a live lease references them. Their `.retired-at` marker starts a 24-hour grace period; a current reference or acquisition clears it. Recognized abandoned `.import-UUID` and `.hash.UUID.pending` staging directories use a 24-hour age threshold under the same activity lock. Deletion rechecks catalog identity and native containment, refuses symlink/junction owners, and atomically moves eligible trees to `.reclaim-UUID` before removal; interrupted or partially failed quarantined removal can resume without installation metadata. Resource-byte reclamation diagnostics estimate manifest resource sizes, excluding metadata/filesystem allocation.

Original Serapacks, saves/checkpoints, preferences, Editor projects, unknown files and external paths are outside this sweep. OS-temporary `serakki-resource-import-*` directories retain their operation finalizers and are excluded from background reclamation because they do not share installation ownership. Bounded diagnostic logs and the latest incident retain their existing policies. See the native [installation owners](electron/main/serapack/README.md).

Development admits only the configured loopback Vite origin. Packaged builds admit only their exact local Start origin for the renderer; `serakki://app/editor/resource` and `serakki://app/game/resource` continue to stream native media. The local HTTP listener exposes `/api` and OAuth's standard `/.well-known` metadata paths to ordinary clients; UI routes and assets require the launch-scoped Electron session cookie. Navigation, frames, popups, permissions and privileged channels fail closed. HTTP(S) links requesting a new window from the trusted renderer open in the system browser; Electron popups remain denied, as do other URL schemes and URLs containing credentials. IPC validates the registered Serakki `webContents`, exact main frame and current trusted URL; an ID alone is not authorization.

## Persistence and Editor

Serakki-owned data is resolved independently from Electron. By default it lives below the effective system user's home:

```text
~/.serakki/diagnostics/  application logs
~/.serakki/game/         Serapacks, content-hash installations, saves, preferences, latest incident
~/.serakki/editor/       project catalog, managed projects, MCP state
```

`src/application-data` is the only owner of that root and complete path tree. Electron's `userData` remains private Chromium storage and is never an Serakki persistence root.

`SERAKKI_DATA_ROOT` overrides the complete Serakki data root for both desktop and CLI. It names the root itself, without an appended `.serakki`; relative paths resolve against the process working directory. An empty or whitespace-only value fails explicitly. All namespaces and hard reset use that selected root. The override does not relocate external Editor projects or Chromium storage, migrate existing data, or change Electron's single-instance admission. Desktop and CLI must use the same root for project discovery and live resource import.

Electron main writes application diagnostics to two bounded rotating files under that root. Local `application.md` preserves the supplied diagnostic body, including failure messages, causes, stack frames and paths; `support.md` retains only the event header and runtime identity. Both rotate at 5 MiB with at most four archives. The support snapshot and export admit only `support.md`, `support.jsonl` and their rotations, so local application evidence and `editor-mcp.md` never enter the support bundle. Structured `support.jsonl` records include installed-game and Editor Board sessions; designated sensitive fields remain redacted. The last-played installed game's metadata and available saves are exported. Editor project files remain excluded. Editor Board native request start/failure/settlement and per-step start/result/interruption records share a request identity; late responses remain diagnostic evidence, never a second settlement. Board batches record ordered commands and results, and screenshot capture records the rendered actor state under the exact session; this evidence is bounded and excludes image bytes. Renderer log writes remain best effort and do not replace the product failure being reported.

Game Persistence observes changed Runtime root identity, coalesces save requests within bounded time windows and always flushes the latest canonical snapshot. Continuous gameplay never postpones autosave indefinitely. Event-only transitions do not request a save. Persistence is an observer, not gameplay truth.

The Editor's portable current tree is canonical. CLI and Editor imports convert images and check only square Artwork dimensions; audio retains its own admission. AVIF filenames preserve their source bytes without decoder validation. Config validation, packing and the website trust imported media. Serapack AVIF delivery only resizes images to target dimensions and streams already-small images unchanged, without added lossy compression. The website separately encodes trusted visuals directly from authored sources with its quality-60, effort-2, 4:4:4 lossy AVIF profile. Each visual has one web output shared by landing illustrations and browser demos: Artwork keeps its 512px ceiling, Images keep source dimensions, and CSS owns displayed sizes without generated size variants. Neither delivery path repeats pixel admission or modifies authored resources. Website social cards and native icons retain their presentation-specific JPEG/PNG/ICO formats. Source import/export preserves this tree. Serapacks are one-way playable Build output with derived visual bodies and required resource sidecars in their manifest; Notes and other project authoring metadata are excluded, and neither project nor resource authoring imports them. The GUI Electron main and Node CLI alternatively compose the same filesystem Project Repository; renderer project state, forms, versioned Resource URLs, Build descriptors and Editor Board are projections. Project writes validate expected revision and apply one ordered best-effort file plan while preserving `.git` and unrelated files; there is no journal or aggregate rollback.

Shared Item save, line-batch and line-order operations resolve `ProjectRepository` at execution. Native MCP SDK callbacks retain their listener's construction Context and the same physical repository through that tag; the existing listener callback scope owns cancellation. SDK servers and request origins remain per request, current project selection remains per tool call, and graph publication, schema catalog and cache remain listener-owned. Native snapshot and resource-file ports stay explicit on the physical repository.

External authored JSON and Resource catalog changes do not refresh mounted Editor projections. Project projections hold resource metadata, never binary bodies; item/config saves write only changed JSON and the revision marker. Requested image and music previews stream current files from their registered native paths; Music may request byte ranges. Already mounted images, audio and Editor Board are not watched. Explicit Refresh settles writes, discards drafts and Editor Board, rereads the directory metadata and publishes one replacement. Build reads and validates the saved source tree independently of that projection. There is no filesystem watcher, repair mode, partial load or second project store. MCP uses the same repository, schemas and revision checks.

Editor drafts share `src/authoring-session/ui/useEditorDraftSession.ts` for pristine refresh, dirty/pending retention, pinned write freshness and generation-scoped completion. The shared session also owns explicit conflict confirmation: fresh source and its token travel together into a retry, and repository CAS still rejects later races. Domain controllers own fields and validation; Project authoring applies its field and identity delta to fresh config. `useEditorRetainedSource.ts` retains only the last resolved source for that exact project/entity identity, so deletion cannot unmount an active draft. The current project and full Notes collection remain canonical; a retained source never admits a write or recreates an entity. Item and visual-resource Notes shells retain their children after scope deletion. Explicit discard retires completion callbacks and resets against current source; admitted persistence keeps its own lifetime.

Editor MCP uses the repository owned by Electron main for the open project.

Gameplay version is output metadata stored as `{ major, minor, suffix? }` in `game.json`. Build remembers valid settings before compilation without advancing authoring revision or publishing a Board change; failed compilation retains those settings. The produced artifact owns the formatted version used by install compatibility. Ordinary content writes preserve output metadata and retain their normal revision boundary.

Editor Build, CLI validate, and CLI pack compile the current saved source tree without taking the project write lock. Validation checks source config, sidecars and typed references without preparing media bodies. Build clears its output directory first, prepares only oversized Artwork and streams original media or cached derivatives directly into the final archive. Failure may leave an incomplete output; there is no source staging or previous-output preservation. The caller keeps sources unchanged and runs only one Build until it settles. Build does not require the mounted Editor projection to match those files; its descriptor uses the revision and version read for the produced Serapack. Visual resource bodies never enter the mounted authoring projection. There is no internal VCS, committed HEAD, object store, or persisted Board scenario. `src/editor-board` owns the ephemeral routed Board session; refresh, disposal and revision synchronization remain independent of Serapack version. See [`electron/main/editor-project/README.md`](electron/main/editor-project/README.md).

## Hosted validation and delivery

`Argcfile.sh` owns repository commands, concrete paths and operation order. `src/serakki-utils` is the repository-only Effect CLI for Serapack staging, translation authoring, route generation and project-version stamping; one entrypoint composes the Node runtime. Commands directly consume domain operations, including `application-build` admission and `translation-tooling` catalog synchronization. Argcfile keeps npm versioning and its backup/rollback order; the utility verifies package/lock agreement before stamping an explicitly selected project. Utility code runs from source and is excluded from shipped bundles; it may consume development tooling. The Vite YAML plugin belongs to `application-build/plugin` and participates through the build framework rather than a CLI command.

`application-build` owns the strict `SERAKKI_MODE` build-input schema and immutable compiled metadata. The mode has `game` and `mini` values. Mini is the limited application mode, independent of the selected project. My Games and its shortcut are available in both modes. My Games separates installed Serapacks from the Editor project catalog in two stacked panels, each with a three-column card grid. An empty Editor catalog centers its create/open action cards at their normal card size; when the authoritative project list becomes nonempty, those same cards animate into the first two grid slots. Creating or importing a project refreshes this catalog and stays on the Editor panel; only clicking a project card opens the Editor. Mini keeps full-runtime packages visible after every playable package, with a muted locked card and a full-version availability overlay; catalog runtime comes from the admitted archive configuration, and native loading still rejects incompatible content. The native window and renderer title identify Mini builds as Serakki Mini. Mini keeps the Editor panel visible with an “Available in full Serakki” status; parent Editor route admission still redirects to the main menu before authoring access. File selection and import are separate native requests. Opening the picker blocks overlapping selector actions without adding a card; cancellation admits no catalog mutation. Confirming a selected file immediately animates a temporary loader card into the grid and keeps the last admitted catalog visible until import settles. Successful import stays in My Games: the same presentation card crossfades into the imported package and moves into catalog order; only its presentation identity belongs to React. Failure removes the temporary card; import joins the catalog mutation lock and republishes authoritative storage after settlement. Catalog cards display the authored `resources.icon` across the card when assigned, with Play and project fallback icons. Clicking a package card starts its Game; clicking a project card opens its Editor. The `g` and `e` shortcuts select the package and Editor panels and remain blocked during catalog actions or project dialogs. Source projects are explicit `Argcfile.sh --project <path>` operation inputs, defaulting to `game/serakki`; `--mini <name>` is the build/preview shorthand for Mini mode and `game/<name>`. Project selection never enters compiled metadata. Validation, schema generation, version stamping and Serapack reuse operate on the selected project. The product CLI defaults to the current directory. Source/platform builds can compile without authored game files. An installed application's environment cannot change its compiled distribution mode.

Bundling clears `.out/desktop/game/` and admits the selected default plus any additional Serapacks before publishing them. Every copied file must satisfy canonical configuration semantics, typed Resource references and runtime admission; duplicate metadata IDs or case-insensitive target filename collisions reject the distribution and failure removes all pending or published staging files. `game.serapack` marks the bundled default slot, while additional files retain their basenames. Package identity still comes from each admitted archive’s metadata. The default full Serakki build includes `serakki-mini.serapack` alongside `game.serapack`; Mini distributions contain only their selected default. Native catalog discovery reads metadata from actual archive paths; lookup, mutation, installation retention and incident copying use those admitted paths. Duplicate IDs within one source are rejected; the same ID across bundled and user sources remains a user override. Packaging includes every admitted staged Serapack and byte-compares each packaged copy. Development builds Start, prepares the selected project through the source CLI and the same pack/cache/staging flow, then compiles Electron in dev mode once. Build, development and preview preparation stop on packing or admission failure, before platform packaging or application launch. Unchanged source may reuse an intact verified cache; failure never selects an older artifact or silently continues with an empty bundle. macOS preview can explicitly skip packing and staging with `--skip-serapack`. Packaged builds use their `game/` resources. Launcher default identity and save routing derive from the admitted metadata of the fixed `game.serapack` slot, including a user override of that exact identity. Native catalog projections mark this identity with transient `isDefault`; other bundled games and their overrides remain selectable without becoming defaults. Main Menu admission waits for successful startup in its loader, then its controls follow the selected ID and live catalog. About reuses the same startup selection and owns presentation recovery at its atom. Neither rescans archive roots to resolve identity; actual package loading retains integrity admission. A missing default slot remains repairable even when other bundled games exist; multiple designated default identities are rejected. Required `config.meta.runtime` selects Game or Mini content. Game accepts either target; Mini accepts only Mini. Native installation checks the archive configuration before cache reuse; game bootstrap checks it again. The game mode retains full application capabilities; Mini route restrictions do not limit Editor authoring or product CLI commands.

[`Argcfile.sh`](Argcfile.sh) owns every repository and packaging command. Branch pushes changing bundled Serakki/Mini config, resource metadata or media, or CLI/compiler inputs validate both projects sequentially in one Linux Game job; Notes are excluded. Manual dispatch validates one explicitly selected project, including custom projects. Source, test, build-input, package-asset and workflow changes run Checks. Changes confined to game data, website content, changelog, OBS, agent snapshots or root documentation skip Checks. Unrelated documentation does not start Game validation.

Checks separates the Linux source/build gate (`argc check --skip-serapack --skip-tests`) from four shards of the complete test suite. macOS and Windows run `argc platform-check` only for explicitly selected native filesystem/path, subprocess, archive and real Electron-runtime regressions, without building the app. Linux owns production builds, source checks and the complete suite; mocked Electron/IPC, renderer lifecycle and ordinary domain behavior remain Linux proofs. Initial checkouts exclude `game/`. App restores only the authored web project for its browser builds; native gates and test shards retain no game sources. App and Website share `.out/cache/website-media`; config validation and browser builds always run.

The shared dependency action owns toolchain setup, exact `node_modules` restore, installation on misses and optional cache saving. Its identity binds OS/architecture, `mise.toml`, the dependency lock and package manifest including install scripts/policy. Only root application-version fields are excluded, so a release-version-only commit reuses installed dependencies. The toolchain cache binds OS/architecture, the root mise config and its setup action explicitly, so restored dependency trees do not change toolchain identity. Consumers set up the toolchain before restoring installed dependencies; only warmers probe dependencies first, without downloading them. Four native dependency warmers seed default-branch entries independently of branch validation. Warmers use lookup-only on exact hits; test shards and release consumers do not upload duplicate dependency caches.

`.github/actions/game-source` checks out current small authored files and restores one exact AVIF/Ogg body snapshot per selected project. The key binds project, paths, Git modes and blob identities; JSON, sidecars, Notes and application versions do not invalidate those media bytes. A miss fetches the selected media from Git and saves only original bodies before validation, generation or stamping. There is no prefix fallback for original sources. Current-code validation and packing never depend on a cache hit. Project selection preserves the caller's other sparse sources.

The Media cache workflow proactively seeds only Serakki, Mini and the authored web project on the default branch. Custom projects retain manual validation and cache-on-use. Each project cell checks exact source/derived identities before downloading; exact hits require no media, toolchain or dependency download. Serakki and Mini share source preparation with their Artwork warmer in the same cell. Release restores project-local Artwork derivatives before fresh packing and saves additions afterward. Derived transport snapshots bind project, OS/architecture, normalized dependencies, conversion owners and visual source identities; compatible prefix restores reuse unchanged per-image entries. Each derivative still binds exact source bytes, recipe, policy and native encoder and verifies its checksum. Neither config compilation, archive generation, verification nor browser builds are cached.

Release defines project/mode pairs once and prepares each game on one Linux runner: compile its mode, archive the exact application, and freshly pack and verify one canonical Serapack. Eight native packaging cells reuse those two compiled outputs and canonical Serapack inputs. Full Serakki embeds the same canonical Mini bytes as standalone Mini. Compilation and packing do not repeat in native packaging.

Development branches own source, test, game, and platform validation; `main` does not rerun them. `argc release <ref>` requires clean `main` containing `origin/main`. An existing exact `changelog/<ref>.md` must be committed; when missing, the command copies `changelog/TEMPLATE.md`, opens `$EDITOR`, and asks `Y/n`. Decline, EOF, or editor failure keeps the draft without changing the version or publishing. In both paths it writes the ref without `v` to `package.json` and its lockfile, then commits those files and any new changelog with the unchanged changelog as the commit message. An unchanged retry adds no commit. It then creates or verifies an immutable tag, atomically pushes `main` and that tag, and explicitly dispatches Release on the tag. A matching existing tag may be reused after a failed dispatch; tags are never moved. Tag pushes alone do not trigger Release. The command returns the exact hosted run URL; `--wait` watches that run through both publications and returns its result. The hosted workflow trusts the operator's tag without waiting for source validation, checks its changelog before any build, then compiles the distinct modes and builds one canonical Serapack per configured game, byte-compares it across that game’s native packages, and publishes only application installers and portable binaries. Canonical Serapacks remain temporary internal packaging inputs; they are never published as standalone GitHub Release assets. The manually dispatched workflow owns the complete game/platform matrix and both GitHub publications; the local command never downloads or uploads distribution artifacts. Exported asset names include the selected project directory and platform, without the release version. Preflight creates or resumes an unpublished source release draft. Each native packaging job uploads its exact matrix-defined installer extensions and names directly into that draft. Publication waits for every game and platform and admits only the complete expected asset set, with every file fully uploaded and nonempty. Mini downloads only its exact names from the published source release, verifies SHA-256 digests and sizes, and publishes identical bytes through a public draft. Every release then automatically copies only Mini application artifacts, with identical bytes and names, into `marek-hanzal/serakki-game`. Both repositories publish normal GitHub Releases, including development versions such as `v0.5.2-dev.1`. The source repository's `SERAKKI_GAME_RELEASE_TOKEN` secret supplies Contents write access to the public repository. Public tags belong to its own default branch; source commits and changelog files are not copied into its tree. The source publication uses the unchanged tagged changelog as its release body. Public Mini notes prepend the official website download/sharing notice to that same unchanged changelog. Both use the tag alone as their release title. `EULA.md` and `PRIVACY.md` own the application legal text. Desktop builds copy their exact bytes into `.out/desktop/legal/`; compiled handoffs require and transport both files. Native packaging copies them into `licenses/` resources and verifies their bytes. The website reads their Markdown and metadata at build time and pre-renders the legal documents as native HTML. Neither application code nor packaging depends on website tooling. This supplies the terms without a first-run acceptance flow or acceptance tracking. Production packages omit source maps; incident diagnostics and exact replay are the supported debugging surface.

Compiled applications, canonical Serapacks, and installers are uploaded directly
to the unpublished source release draft. Internal handoff names include the run ID;
native packaging downloads only their exact names. Release uses no Actions
artifacts. Source publication first admits the complete installer matrix and only its
own expected handoffs, deletes those internal assets, then verifies exactly the
fully uploaded, nonempty installer matrix remains before making the draft public.
Partial deletion is retryable; publication does not require deleted handoffs.
Failures leave unfinished drafts unpublished; build retries use the retained handoffs.
A completed source publication remains published if Mini fails.
Upload retries replace only unpublished draft
assets. Publication retries verify an already published release without replacing
its assets; a fresh dispatch rejects an already published source tag before building.
The unpublished source title binds a draft to its run ID; only that run may resume,
upload or finalize it. Publication sets the title back to the tag alone. A fresh
dispatch rejects another run's unfinished draft, preventing mixed canonical build
outputs; discard an abandoned unpublished draft before starting another run.
Mini publication can be retried from the durable source release without Actions artifacts. Website builds and pushes `gh-pages` in one job without uploaded
Actions artifacts. GitHub Releases and the published site own durable outputs.

## Public website

[`website/README.md`](website/README.md) owns the standalone public website.
TanStack Start prerenders native HTML documents with SPA mode disabled. React
composes shallow website domains; the site uses the repository's dependencies
and Tailwind 4 semantic tokens. The website may directly reuse application owners;
application code, tests, and tooling never import website code or resources,
including type-only imports. Dependency Cruiser enforces that one-way boundary.
Interactive mini Boards use the canonical Game Session and Pixi scene without
desktop services or persistence; their browser code loads after desktop media
hydration. Below 1280px public documents reflow and omit live Boards, production
lines and the embedded Editor while retaining native content and lightweight
landing animations. The landing selects independent `DesktopHome` and `MobileHome`
roots with separately scoped composition styles and shared artwork, story and
animation leaves. Static prerendering emits one complete native mobile document;
viewport discovery selects the live root through TanStack Start deferred hydration
and automatic chunk extraction. Crossing 1280px retires the previous composition
and starts fresh state. Desktop demos remain separate deferred chunks; explicit
viewport guards also prevent mounting their runtime
when parent updates hydrate a boundary early. Each Board has a local error boundary and a reset control; startup,
render and reported Engine/Pixi failures retire only that Board's session.
The production example mounts the shared Item Detail production section after
desktop hydration, over its own in-memory session without a Pixi renderer.
The landing also embeds the standalone Editor in a same-origin internal document
with its own Renderer Runtime, canonical registry and memory repository. It reuses
the authored Editor routes and revision-pinned Board; native capabilities are
absent. The iframe isolates application styles and router execution from the
public document. Its curated project and local resource URLs belong to the website.
Only `.out/website/client` is published. `website/assets` holds candidate media;
`website/public` holds selected public resources.
The Website workflow runs only by manual dispatch from a selected branch,
checks and builds that run's exact commit, then publishes only the static client
directory to `marek-hanzal/serakki-game` on `gh-pages`. It uses the existing
`SERAKKI_GAME_RELEASE_TOKEN` with Contents write access to that repository;
the public repository's Pages configuration owns deployment to `serakki.dev`.
Game releases and source pushes do not admit website publication.

The website uses the same Biome, TypeScript, Dependency Cruiser, and jscpd rules
as the application, including the build entrypoint and both Vite configurations,
with no website tests. Start's generated `_route.ts` registers
a router type imported from `router.tsx`, which imports the generated route tree.
Only that two-file recursive type metadata is exempt from cycle rejection;
runtime cycles and cycles involving another owner remain forbidden.
