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
| Editor persistence | Renderer products, filesystem Project Repository, MCP and HTTP/SSE cross through exact capability, transport and replacement lifecycles | [`electron/main/editor-project/README.md`](electron/main/editor-project/README.md) |
| Authored relationships | Editor and MCP share one publication-scoped DataScript query backend | [`src/graph/README.md`](src/graph/README.md) |

## Stable boundaries

Production code uses flat `src/<domain>/<grammar>/<owner>` topology. A deeper directory is a real ownership boundary, not visual filing. Routes, Electron process structure, CLI/worker entrypoints and static assets are the deliberate exceptions. Tests live only under `test/` and mirror the smallest useful production owner.

Semantic ownership is not access control. Import an exact well-designed owner directly when the dependency fits. Do not duplicate behavior or add barrels, forwarding APIs, adapters, registries, caches or umbrella roots to make the graph look cleaner.

The stable graph-wide constraints are:

- The website may reuse application owners, but owns its frame scaling and responsive presentation. Website-only layout requirements must never change native Game or Editor UI; keep those adaptations under `web/site/`. My's public registration document separately owns its requested desktop/mobile composition under `web/my/`; it shares only Serakki brand tokens and prepared artwork, without changing the fixed desktop launcher or acquiring its runtime.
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

TanStack Start serves the application frontend and delegates its API routes to one Hono dispatcher composed by the backend process. Hono owns routing, canonical Zod validation and inferred client contracts; Effect owns backend operations, dependencies, supervision and scoped resource lifetimes. Domain and HTTP contracts share the same Zod schemas. Electron owns the local listener, physical repositories and optional MCP ngrok tunnel. `--headless` starts the same backend and frontend without creating a native window; ordinary browsers can use its URL. MCP and OAuth retain their public protocol routes. Filesystem data and Game/Editor resource media endpoints require the local browser session. The product CLI keeps its separate Node runtime and shares the live repository through the authenticated import endpoint when the app is running.

Application Runtime also owns the renderer's one process-lifetime Atom registry/runtime bridge. `RendererRuntime` is a stable execution boundary: the entrypoint installs one explicit host Layer before execution, and only that selection creates the process ManagedRuntime. Selection cannot be replaced, including after disposal. Electron service selection lives in `ElectronRendererLayer`; generic execution never falls back to a native host. The boundary retains exact lower capabilities and never becomes a second source of their state. Ordinary components, callbacks and IPC handlers do not create private runtimes or Promise schedulers.

Desktop and local/headless browsers share finite HTTP data capabilities in `HttpBackendLayer`: Project Repository, Editor Project Host, Build, resource import, game catalog, opaque save storage, preferences, diagnostics and incidents use one `BackendConnection`. The API base URL is selected at acquisition (`VITE_SERAKKI_API_URL`, default same-origin `/api`). Desktop additionally acquires its optional local event port, which provides MCP and SFX optimization; Browser Studio provides neither. The landing demo keeps its separate temporary memory repository. These are capability compositions, not separate engine or authoring implementations. Backend composition supplies storage implementations; neither client chooses filesystem or remote persistence. Engine, Tick, Board, drafts and gameplay State remain client-side. Native directory selection, source-directory transfer, build export, diagnostics files, window, CLI installation and application-data actions have separate optional host capabilities. Their presence controls available actions; core Game and Editor do not require preload. With the current local filesystem backend, Editor file uploads stream through multipart staging and the existing resource conversion/import operations, retaining their source-transfer permit through cleanup.

HTTP requests are ordinary finite JSON or opaque save bytes, without mutation retry. Readiness follows finite session opening and ordinary requests carry only the session identity; they neither require nor depend on an SSE generation. Browser Studio creates no event stream, heartbeat or replacement polling. Desktop may additionally acquire one scoped local SSE stream for source invalidation, optimization progress, MCP overview and correlated Board/Refresh commands. Backend composition without `localEditor` exposes none of the SSE, MCP or SFX optimization routes. The local desktop backend, including headless mode and its ngrok MCP tunnel, remains available; it is not a deployed cloud backend. A renderer's stable client ID is its opaque application-session revision and owns resource grants; each SSE connection has a fresh generation. Opening a new renderer session replaces the backend's one active revision, shared by Game and Editor. Activation and admitted data operations share one Effect semaphore: accepted work settles before takeover, while old requests arriving after body parsing are rejected with 410. Reconnect validates the current owner and cannot reclaim a replaced session. A browser discovers replacement on its next finite request through 410; the server rejects obsolete operations immediately regardless of when that tab notices. The retired renderer stops its connection, discards its Game without a final save and shows a terminal screen outside the router. Unsaved Game and Editor changes from that renderer are discarded.

Within the active revision, local event reconnection invalidates current desktop Editor source, rebinds its latest MCP context and never replays commands. Ordinary data requests and their finite responses remain valid across this reconnect. Pending MCP requests lose authority on disconnect and settle as unknown; late results remain diagnostic evidence. Disconnect immediately revokes the local event generation, and correlated MCP/optimization responses from obsolete generations are rejected before publication. Native renderer destruction immediately revokes its stable HTTP admission, then releases client grants after accepted operations settle; browser close is best effort, and normal consumer Scope disposal releases loaded resources. Authenticated MCP repository operations retain their existing server-side revision guards and serialization; Board/Refresh commands belong to the current renderer connection. No WebSockets, event history or second repository exist.

The local desktop/headless backend owns one process-wide active identity and admission semaphore. The hosted API instead acknowledges clients without exclusive session authority and uses PostgreSQL project/save transactions. My, Game and Studio can run concurrently. Its current composition authenticates product requests but shares persisted data among authenticated accounts; future workspace authority must be explicit and must not reuse the local singleton.

Opening a session belongs to the renderer's acquisition Scope. Interruption or Scope close aborts the opening request; the backend checks request cancellation after waiting for admission, before replacing the active revision. Native termination also invalidates that identity's pending opening attempts before takeover, independently of HTTP disconnect timing. Attempts exist only while opening and are released on settlement or interruption. Partial acquisition cleanup closes any already accepted claim, even before its first SSE generation arrives. Cancellation does not interrupt previously admitted data writes.

Native data and file publication use that same backend admission. IPC captures the exact original renderer binding before asynchronous work; a later native binding in the same WebContents cannot lend it authority. Directory and export dialogs hold no backend permit. After selection, project import, source/build export and diagnostics export recheck the captured binding and active revision, then retain admission through repository/output settlement. Native window preferences, CLI/completion installation and hard reset use the same boundary. SSE reconnect preserves the native binding; OS-only window close remains available after application-session retirement.

The platform-neutral `EditorLayer` composes one Project Write Admission, Unsaved Changes owner and Board owner from the selected registry, diagnostics and resource URLs. When the local event capability is present, renderer bootstrap installs the MCP request bridge after router creation using those exact owners. Bootstrap producers retire before Board/host disposal, and failed bootstrap unwinds its child Scope. Domain UI consumes semantic capabilities and validated results, never HTTP envelopes or `window.serakki`. Native bridge lookup belongs only to desktop host/bootstrap owners. Logging and incident writes remain best effort and cannot replace the product failure being reported.

Editor and Launcher command Atoms use `src/application-runtime/atom/RendererCommandRuntime.ts` to borrow the selected root Context lazily. Domain Effects retain their typed service requirements until this explicitly dynamic process execution edge. Its opaque Context does not promise every desktop service; required service lookup remains a hard failure when the selected host omits it. Feature-module imports neither acquire services nor capture individual capabilities. The bridge builds no process Layers and owns no repository, Board or native subscription. Atom supplies the executing registry and command Scope; families, retention and admitted writes keep their existing owners. Atom execution and proxy-launched fibers share the selected ManagedRuntime's supervision. Disposal rejects new commands, interrupts and joins active work (including settlement of accepted uninterruptible writes), closes retained Atom scopes and then releases host services. The shared HTTP host uses no in-memory fallback repository.

The renderer root constructs one Game Directory Catalog and Renderer Lifecycle capability. Bootstrap publishes those exact objects for mounted subscriptions and readiness; non-UI operations resolve them from Context. Launcher startup retains its existing hydration and Hero sequencing. A missing required service cannot silently turn a command into a no-op.

Sound, cheat availability, appearance accent and window mode have independent preference capabilities. Data preferences use the common HTTP backend; window mode is native. Writable preferences serialize per client: queued writes remain interruptible, while an admitted write holds its permit through settlement even if its command unmounts. Sound remains optimistic, cheats publish after persistence, and window-mode events remain native-authoritative. Native window-mode subscription cleanup belongs to its caller Scope; renderer bootstrap explicitly uses the renderer process Scope.

Each live Game owns one child Game Session runtime and Scope. Development verification uses source checks and real application builds.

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

The local desktop/headless backend admits one active application session; a new local Game or Editor tab replaces the previous session. Hosted My, Game and Studio have independent document lifetimes and share persisted data. Game Session composes Runtime, Tick, save, command/listener scopes and first-failure publication. Playable Game adds resource URLs and presentation fail-stop without package identity. Game Incident records session transitions and failures for both Installed Game and Editor Board; only installed games produce captured-config incident snapshots. Installed Game adds directory/save bootstrap, scoped resource URLs and serialized package lifecycle.

The renderer root selects one `GameDirectoryStorage` and one `GameSaveStorage`. Catalog operations retain that exact package storage; `InstalledGameFactory` captures those storage capabilities plus the host Clock, Tick Clock and Runtime Identity for later fresh Game creation. Each created Game owns its own session and Scope. Installed sessions start paused through load, restore and reset; only the mounted Board with a closed Game Menu admits automatic playback. Electron main owns one monotonic Tick clock that freezes on `powerMonitor` suspend or screen lock. It subtracts their overlapping span once, after both resume and unlock. Preload exposes an authorized clock read; every desktop Tick wake samples main before admitting elapsed simulation time, so renderer power-event ordering cannot create a sleep backlog. Only simulation uses this clock; diagnostics and persistence retain Effect Clock. Editor Manual pause remains session-owned. Installed Game shell subscribes to native pause notifications through `RendererLifecycle`, opens its menu and pauses the exact session loop until menu closure completes. Native resume/unlock never closes that menu. The playable route pauses its exact departing session on committed leave, so Settings, Cheats and other pages cannot resume it. The shell retires pending UI commands without resuming the departing session; mounting the returned Board with a closed menu resumes playback and rebases elapsed time. GameLoop keeps the latest pause/resume intent across pending Tick or clock-rebase work, independently of semaphore waiter order. Tick independently caps a single observed elapsed gap at 10 minutes and discards excess debt. The installed resource authority retains its existing session lifecycle lock and consumer scopes, and reset or failed-save recovery clears the same save storage used by creation, autosave, manual save and restore. Lower package and Game operations never select an Electron storage implementation themselves.

Electron main admits ordinary portable game directories through the same compiler as Editor Build and CLI validation. Config, semantic invariants and typed Resource references are validated before publication; media bodies remain opaque until used. Renderer bootstrap receives a captured config plus lazy `/api/media/game` URLs referencing files in that admitted root. Hono owns streaming, HEAD and byte ranges. Directory registration stores external paths directly; no archive, extraction step or installed resource copy exists. Session config does not hot-reload, and files must remain available while the Game uses them. Editor project resources use the sibling `/api/media/editor` endpoint with exact project, resource and version identity.

Project Resource URLs owns host-selected URL sessions for exact project/UID/version identities. Session admission and URL resolution are synchronous. Mounted resource presentation opens a lease only after React commit; per-resource subscriptions resolve requested identities lazily and resource versions invalidate only replaced assets. Each Editor Board captures the selected host and retains a separate URL lease through its child Game disposal, including bootstrap rollback. Closing the presentation provider cannot release the Board's lease. Lower consumers select no native URL fallback. The memory backend pins admitted resource sources when each session opens and lazily creates binary URLs through explicit host callbacks; existing URL sources require no body handling. Binary URLs remain shared until the last resolving consumer closes, and old sessions retain their admitted sources across project rename or deletion.

React mount state is never desired-Game state. Same-package acquisition shares one provisional lease; explicit load adopts it. A different package finalizes the current resource before acquisition.

Ordinary shutdown stops Tick, stops command producers, flushes or discards the latest stable Runtime as requested, then releases the owner scope with its subscriptions and runtime. Fatal quiesce closes transition subscriptions earlier. Concurrent cleanup joins the same attempt. A failed final save leaves the underlying Game Session frozen and capable of retry or explicit discard. Installed Game finalization treats that failure as terminal: its renderer authority retains one critical error and rejects successor acquisition rather than retrying. Reset and Editor replacement use discard-only disposal. Application-session retirement permanently rejects new Game acquisition/adoption, joins pending finalization, cancels provisional ownership and discards any retained Game before renderer host disposal; subsequent cleanup cannot write a final save.

Native window close claims the exact active or provisional installed Game and delegates finalization to its exit route before acknowledging the trusted close handshake. A visible window waits for the completed route's painted frame and short presentation hold. A hidden/minimized window skips that paint wait; becoming hidden during either frame or the hold also completes it and cancels the pending presentation callbacks. Background frame scheduling never owns save or shutdown completion.

Action-route entry follows the same visibility boundary: visible routes wait for the current native view transition before heavy work and retain the readable action hold, while hidden routes proceed without those presentation waits. Becoming hidden releases an in-flight transition or action-hold wait, including the exit route's wait before finalization. The exit route delegates its minimum duration to this visibility-aware hold instead of adding a second router timer.

The Editor owns a separate revision-pinned `EditorBoardGameResource`. It uses the same gameplay surface without installed-package identity or autosave. Its deferred Game creation and reset retain the owner's selected diagnostics, resource URLs, Clock and Runtime Identity; later callers cannot replace those host services. Installed and Editor Games never share lifecycle ownership.

Editor Board route and publication operations resolve that exact capability from the renderer Context. Its OwnerAtom exposes readiness and the same owner to mounted React bindings for state, toolbar actions and scene capture; non-UI route and publication operations never use it as a fallback service lookup. The process composition closes the MCP producer bridge before shutting down the Board owner and clearing that projection.

## Renderer

Route parameter owners preserve canonical exact identities before loaders, draft guards and navigation consumers run. [`encodeRouteIdFn`](src/application-shell/fn/encodeRouteIdFn.ts) and [`decodeRouteIdFn`](src/application-shell/fn/decodeRouteIdFn.ts) reserve a `~`-prefixed JSON string segment for unpaired UTF-16 surrogates, identities containing periods and identities beginning with `~`; periods become JSON Unicode escapes so every generated application segment remains extensionless. Other identities retain ordinary URI encoding. Each introducing route transforms only its own parameter, so nested IDs are encoded once. The same route options feed desktop and standalone Editor trees. Native Editor resource URLs carry project/resource identities as validated JSON strings through the UTF-8 query boundary. Transport never narrows `IdSchema` or changes repository identity.

React owns routes, screen composition, forms, menus, modal state, command presentation and disposable projections. Feature Atoms own renderer commands whose admission/result must survive remounts. Route loaders and process services own lifecycle work; component effects do not.

[`createEditorRoutesFx`](src/editor-entry/ui/_route.ts) creates fresh route instances from canonical Editor file definitions. Desktop, Studio and the isolated website Editor document compose these exact nodes in their single Start router; exact route IDs and `getRouteApi` bindings preserve tool, draft and search ownership. [`createEditorBranchFx`](src/editor-entry/ui/createEditorBranchFx.tsx) attaches the embedded Editor branch and its required host navigation provider; each document still owns its entry route, history and host admission. [`createEditorRouteSessionFx`](src/editor-entry/ui/createEditorRouteSessionFx.ts) borrows the selected document host and owns tracked route execution. Its caller Scope unmounts React first, then settles pending render acknowledgements, aborts and joins route producers and releases the same Board before host disposal. No nested React root, RouterProvider, renderer runtime or registry exists inside Start.

[`editor-entry/fx/createMemoryEditorLayerFx.ts`](src/editor-entry/fx/createMemoryEditorLayerFx.ts) admits one memory repository and composes it with the same Editor Layer and its resource URL host. Diagnostics and the canonical Atom registry remain selected by the document host. The memory store owns accepted Projects, Notes and resource sources; reads and seeds are detached, writes are serialized, and the existing authoring admission and publication flow updates the same revision-pinned Board. Native import, resource optimization, directory, Build and MCP capabilities are absent. Metadata resource replacement is supported; native file replacement rejects explicitly. This backend is ephemeral and supplies no filesystem persistence or website demo seed.

Editor Shell owns the unsaved leave decision and project-write settlement; its required `EditorHostNavigationProvider` supplies the outer destination. Desktop composition additionally settles catalog operations before returning to Main Menu or the game catalog according to the leave intent. Native window close remains the renderer bootstrap handshake, never a required shell subscription. It rechecks dirty drafts after Editor operations settle and joins work admitted during Save or Discard decisions before acknowledging closure. The host container owns Editor dimensions; the desktop root retains its full viewport.

TanStack Router owns application route recognition, parameter decoding and URL construction. UI reads typed route hooks; loader, blocker and transition boundaries consume native route matches and params. Navigation uses typed destinations and params, including identity replacement. Draft ownership compares matched route identities and decoded params, never pathname prefixes or application-owned URL parsing. Resource URLs and HTTP endpoint dispatch remain separate transport boundaries.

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

The router uses history routing in Electron and ordinary browsers. TanStack Start serves the packaged renderer with SSR disabled for the application routes; client bootstrap keeps the existing Launcher, Editor, and Game behavior. Electron main loads the Nitro middleware in its own Node runtime, binds the local HTTP listener on `127.0.0.1`, and closes it with the app. Headless mode serves those same compiled assets without a BrowserWindow. The default port is `32310`; `--port` selects a different port only at launch. Renderer bootstrap requires WebGL or WebGPU before mounting Launcher or the router; if neither is available, it renders a standalone graphics alert. Pixi admits only those two backends, preferring WebGL. `/` owns the Launcher startup splash; Launcher creates no Game; the Game parent owns the installed resource. Blocking load, leave, reset, recovery and exit operations are explicit action leaves.

## Electron and security

Electron main owns native windows, privileged IPC and local backend composition. Window-mode requests persist the preference before publishing it to the renderer; applying it to the native window is best effort. Native acknowledgement failures are diagnostic only, while preference-write failures remain observable to the caller. Node-compatible Project and MCP transport capabilities live under their semantic `src` owners; Electron main composes MCP, while the CLI uses Project capabilities for its own commands. Native host domains receive narrow capabilities through `electron/contract`; application data goes through HTTP. Native objects never cross that bridge. The shared Electron contract may import canonical domain types with `import type`; those references are erased and do not execute domain schemas or backend dependencies. Runtime imports of application behavior or Electron process implementation remain forbidden. `GameRuntimeEnumSchema` owns the runtime vocabulary used by domain code and the transport. A native game-directory picker returns its selected path; ordinary resource File uploads use the same multipart API in both hosts.

Hard reset is a trusted, path-free main-process request. It relaunches with a one-shot reset flag and exits the old process; the replacement process removes the canonical application data root before initializing diagnostics, repositories, or gameplay services. It never removes the root while the old application can still write into it.

Electron main retains a process-owned resource URL session for each admitted game load. `loadGameDirectoryFx` attaches its release to the consumer Scope; Game retains that Scope until successful saved disposal or explicit discard. Bootstrap failure/interruption releases it, while failed final save retains it. Launcher Hero/About retain their existing Atom scopes. URL grants belong to the stable client lifetime and survive transient SSE reconnect. Native destruction retires that lifetime; a stale acquisition rolls back only the grants it just created. These grants own only captured resource-path maps, never directory files.

The filesystem game catalog registers external roots in `game/games/directories.json` and unregisters them without deleting source files. It creates no content-hash installations, extraction staging, filesystem leases, PID markers, retirement state or background reclamation sweep. OS-temporary resource imports retain their operation finalizers; bounded diagnostic logs and the latest incident retain their existing policies. See the [game catalog map](src/game-catalog/README.md).

The local listener binds `127.0.0.1`, default port `32310`. `/api/mcp`, MCP status, OAuth, standard OAuth metadata and MCP artwork/atlas/screenshot downloads retain their public protocol authority. App data, SSE and Game/Editor resource media require the launch-scoped HttpOnly/SameSite browser cookie and reject foreign request origins. A real document navigation to the local app issues that cookie, allowing an ordinary browser to open the headless or desktop server directly. Electron admits only that exact Start origin. Navigation, frames, popups, permissions and privileged channels fail closed. HTTP(S) links from the trusted renderer open in the system browser; Electron popups remain denied. IPC validates the registered WebContents, exact main frame and current trusted URL; an ID alone is not authorization. Deployments with separately hosted frontends supply their own origin/authentication policy behind the same HTTP contracts.

## Persistence and Editor

Serakki-owned data is resolved independently from Electron. By default it lives below the effective system user's home:

```text
~/.serakki/diagnostics/  application logs
~/.serakki/game/         registered game paths, saves, preferences, latest incident
~/.serakki/editor/       project catalog, managed projects, MCP state
```

`src/application-data` is the only owner of that root and complete path tree. Electron's `userData` remains private Chromium storage and is never an Serakki persistence root.

`SERAKKI_DATA_ROOT` overrides the complete Serakki data root for both desktop and CLI. It names the root itself, without an appended `.serakki`; relative paths resolve against the process working directory. An empty or whitespace-only value fails explicitly. All namespaces and hard reset use that selected root. The override does not relocate external Editor projects or Chromium storage, migrate existing data, or change Electron's single-instance admission. Desktop and CLI must use the same root for project discovery and live resource import.

Electron main writes application diagnostics to two bounded rotating files under that root. Local `application.md` preserves the supplied diagnostic body, including failure messages, causes, stack frames and paths; `support.md` retains only the event header and runtime identity. Both rotate at 5 MiB with at most four archives. The support snapshot and export admit only `support.md`, `support.jsonl` and their rotations, so local application evidence and `editor-mcp.md` never enter the support bundle. Structured `support.jsonl` records include installed-game and Editor Board sessions; designated sensitive fields remain redacted. The last-played installed game's metadata and available saves are exported. Editor project files remain excluded. Editor Board request start/failure/settlement and per-step start/result/interruption records share a request identity; late responses remain diagnostic evidence, never a second settlement. Board batches record ordered commands and results, and screenshot capture records the rendered actor state under the exact session; this evidence is bounded and excludes image bytes. Renderer logs accumulate in an ordered bounded tail of at most 512 records and 1 MiB of encoded batch data, dropping oldest entries on overflow. A scoped HTTP sender posts a nonempty batch every five minutes. Session start and failure explicitly flush that same queue immediately so diagnostic readers retain session identity; fatal application records also flush immediately before the UI asks for restart. All flushes serialize. Failed batches are discarded without retry, and renderer disposal does not promise a final diagnostic upload. Ordinary backend log timestamps describe batch delivery; semantic history and incidents retain their own capture times. Fatal incident snapshots retain their independent immediate delivery and bounded semantic history. Diagnostic logging remains best effort and cannot replace the product failure being reported.

Game Persistence observes changed Runtime root identity and autosaves the latest canonical snapshot once per five-minute window of changed gameplay. Continuous gameplay never postpones autosave indefinitely. Explicit manual saves and ordinary session finalization write immediately through the same serialized owner. Event-only transitions do not request a save. Persistence is an observer, not gameplay truth.

The Editor's portable current tree is canonical. CLI and Editor imports convert images and check only square Artwork dimensions; audio retains its own admission. AVIF filenames preserve their source bytes without decoder validation. Config validation, Build and the website trust imported media. Desktop AVIF delivery only resizes images to target dimensions and streams already-small images unchanged, without added lossy compression. The website and hosted Game publish exact Build output without another image conversion or config serialization. Each built visual is shared by landing illustrations and browser demos: Artwork keeps its 512px ceiling, Images keep source dimensions, and CSS owns displayed sizes without generated size variants. Neither delivery path repeats pixel admission or modifies authored resources. Website social cards and native icons retain their presentation-specific JPEG/PNG/ICO formats. Source import/export preserves this tree. Editor projects are private authoring inputs. Build writes one compiled pack.json and flat encoded resource-UID bodies, embedding resource metadata and excluding source fragments, source schema, Notes and disposable files. Game only admits this compiled format. The GUI Electron main and Node CLI alternatively compose the same filesystem Project Repository; renderer project state, forms, versioned Resource URLs, Build descriptors and Editor Board are projections. Project writes validate expected revision and apply one ordered best-effort file plan while preserving `.git` and unrelated files; there is no journal or aggregate rollback.

Shared Item save, line-batch and line-order operations resolve `ProjectRepository` at execution. Native MCP SDK callbacks retain their listener's construction Context and the same physical repository through that tag; the existing listener callback scope owns cancellation. SDK servers and request origins remain per request, current project selection remains per tool call, and graph publication, schema catalog and cache remain listener-owned. Native snapshot and resource-file ports stay explicit on the physical repository.

External authored JSON and Resource catalog changes do not refresh mounted Editor projections. Project projections hold resource metadata, never binary bodies; item/config saves write only changed JSON and the revision marker. Requested image and music previews stream current files from their registered native paths; Music may request byte ranges. Already mounted images, audio and Editor Board are not watched. Explicit Refresh settles writes, discards drafts and Editor Board, rereads the directory metadata and publishes one replacement. Build reads and validates the saved source tree independently of that projection. There is no filesystem watcher, repair mode, partial load or second project store. MCP uses the same repository, schemas and revision checks.

Editor drafts share `src/authoring-session/ui/useEditorDraftSession.ts` for pristine refresh, dirty/pending retention, pinned write freshness and generation-scoped completion. The shared session also owns explicit conflict confirmation: fresh source and its token travel together into a retry, and repository CAS still rejects later races. Domain controllers own fields and validation; Project authoring applies its field and identity delta to fresh config. `useEditorRetainedSource.ts` retains only the last resolved source for that exact project/entity identity, so deletion cannot unmount an active draft. The current project and full Notes collection remain canonical; a retained source never admits a write or recreates an entity. Item and visual-resource Notes shells retain their children after scope deletion. Explicit discard retires completion callbacks and resets against current source; admitted persistence keeps its own lifetime.

Editor MCP uses the repository owned by Electron main for the open project.

Gameplay version is output metadata stored as `{ major, minor, suffix? }` in `game.json`. Build remembers valid settings before compilation without advancing authoring revision or publishing a Board change; failed compilation retains those settings. The produced artifact owns the formatted version used by install compatibility. Ordinary content writes preserve output metadata and retain their normal revision boundary.

Editor Build, CLI validate and CLI build compile the saved source tree without taking the project write lock. Validation checks config, sidecars and typed references without media preparation. Build writes compiled pack.json and flat UID-named media in `build/`, updating only differing files and removing stale output files. Oversized Artwork preparation uses a best-effort cache keyed only by SHA-256 of source bytes; a `.original` marker also caches the no-resize result. Source bytes are hashed on a hit, but dimensions and encoding are skipped. Cache failure falls back to preparation; a changed conversion policy can discard the cache. Images, small Artwork and audio retain exact source bytes. The common compiled pack contains no delivery paths or URLs. The disposable Artwork cache has no recipe fingerprint or integrity subsystem. Failure can leave partial output; callers keep sources unchanged and run one Build at a time. Build descriptors use the output's actual revision, version and content hash. The mounted Editor, Board, save codecs and authoring write lifecycle remain unchanged. See [`electron/main/editor-project/README.md`](electron/main/editor-project/README.md).

## Hosted validation and delivery

`Argcfile.sh` owns repository commands, concrete paths and operation order. `src/serakki-utils` is the repository-only Effect CLI for game-directory staging, translation authoring, route generation and project-version stamping; one entrypoint composes the Node runtime. Commands directly consume domain operations, including `application-build` admission and `translation-tooling` catalog synchronization. Argcfile keeps npm versioning and its backup/rollback order; the utility verifies package/lock agreement before stamping an explicitly selected project. Utility code runs from source and is excluded from shipped bundles; it may consume development tooling. The Vite YAML plugin belongs to `application-build/plugin` and participates through the build framework rather than a CLI command.

`application-build` owns the strict `SERAKKI_MODE` build-input schema and immutable compiled metadata. The mode has `game` and `mini` values. Mini is the limited application mode, independent of the selected project. My Games and its shortcut are available in both modes. My Games separates registered games from the Editor project catalog in two stacked panels, each with a three-column card grid. An empty Editor catalog centers its create/open action cards at their normal card size; when the authoritative project list becomes nonempty, those same cards animate into the first two grid slots. Creating or importing a project refreshes this catalog and stays on the Editor panel; only clicking a project card opens the Editor. Mini keeps full-runtime packages visible after every playable package, with a muted locked card and a full-version availability overlay; catalog runtime comes from the admitted directory configuration, and native loading still rejects incompatible content. The native window and renderer title identify Mini builds as Serakki Mini. Mini keeps the Editor panel visible with an “Available in full Serakki” status; parent Editor route admission still redirects to the main menu before authoring access. Directory selection and registration are separate native requests. Opening the picker blocks overlapping selector actions without adding a card; cancellation admits no catalog mutation. Confirming a selected directory immediately animates a temporary loader card into the grid and keeps the last admitted catalog visible until import settles. Successful import stays in My Games: the same presentation card crossfades into the imported package and moves into catalog order; only its presentation identity belongs to React. Failure removes the temporary card; import joins the catalog mutation lock and republishes authoritative storage after settlement. Catalog cards display the authored `resources.icon` across the card when assigned, with Play and project fallback icons. Clicking a package card starts its Game; clicking a project card opens its Editor. The `g` and `e` shortcuts select the package and Editor panels and remain blocked during catalog actions or project dialogs. Source projects are explicit `Argcfile.sh --project <path>` operation inputs, defaulting to `game/serakki`; `--mini <name>` is the build/preview shorthand for Mini mode and `game/<name>`. Project selection never enters compiled metadata. Validation, schema generation, version stamping and directory Build operate on the selected project. The product CLI defaults to the current directory. Source/platform builds can compile without authored game files. An installed application's environment cannot change its compiled distribution mode.

Bundling clears `.out/desktop/game/` and admits the default plus additional game directories before publishing them. `default/` is the fixed default slot; additional games use `additional/<encoded packageId>/`. Identity comes from admitted `config.meta.id`; duplicate identities reject staging and a failure removes partial staging. Full Serakki includes Mini alongside its selected default; Mini distributions contain only their default. Native discovery admits current directory contents and registered external roots. Duplicate IDs within a source reject discovery; a registered user game overrides a bundled game with the same exact ID and inherits its default designation. Packaging copies all staged files and compares the resulting tree bytes. Development, Build and previews stop on preparation/admission failure before launch or packaging. macOS preview can explicitly skip game preparation with `--skip-game`. Launcher and About retain their admitted catalog selection; a missing default remains repairable even if other games exist. Game accepts Game and Mini content; Mini admits only Mini, checked on directory load and gameplay bootstrap.

[`Argcfile.sh`](Argcfile.sh) owns every repository and packaging command. Branch pushes changing bundled Serakki/Mini config, resource metadata or media, or CLI/compiler inputs validate both projects sequentially in one Linux Game job; Notes are excluded. Manual dispatch validates one explicitly selected project, including custom projects. Source, test, build-input, package-asset and workflow changes run Checks. Changes confined to game data, website content, changelog, OBS, agent snapshots or root documentation skip Checks. Unrelated documentation does not start Game validation.

Checks separates the Linux source/build gate (`argc check --skip-game --skip-tests`) from four shards of the complete test suite. macOS and Windows run `argc platform-check` only for explicitly selected native filesystem/path, subprocess, archive and real Electron-runtime regressions, without building the app. Linux owns production builds, source checks and the complete suite; mocked Electron/IPC, renderer lifecycle and ordinary domain behavior remain Linux proofs. Initial checkouts exclude `game/`. App restores only the authored web project for its browser builds; native gates and test shards retain no game sources. App caches the ordinary `game/serakki-web/.serakki-cache/artwork`; local web builds use the same Build cache. Config validation and browser builds always run.

The shared dependency action owns toolchain setup, exact `node_modules` restore, installation on misses and optional cache saving. Its identity binds OS/architecture, `mise.toml`, the dependency lock and package manifest including install scripts/policy. Only root application-version fields are excluded, so a release-version-only commit reuses installed dependencies. The toolchain cache binds OS/architecture, the root mise config and its setup action explicitly, so restored dependency trees do not change toolchain identity. Consumers set up the toolchain before restoring installed dependencies; only warmers probe dependencies first, without downloading them. Four native dependency warmers seed default-branch entries independently of branch validation. Warmers use lookup-only on exact hits; test shards and release consumers do not upload duplicate dependency caches.

`.github/actions/game-source` checks out current small authored files and restores one exact AVIF/Ogg body snapshot per selected project. The key binds project, paths, Git modes and blob identities; JSON, sidecars, Notes and application versions do not invalidate those media bytes. A miss fetches the selected media from Git and saves only original bodies before validation, generation or stamping. There is no prefix fallback for original sources. Current-code validation and Build never depend on a cache hit. Project selection preserves the caller's other sparse sources.

The Media cache workflow proactively seeds Serakki, Mini and the authored web project on the default branch. Custom projects retain manual validation and cache-on-use. Original-media caches bind exact Git paths/modes/blob identities. Desktop Artwork derivative transport caches bind the selected project and source Git blobs, with a same-project fallback; each per-image entry keys only SHA-256 of its source bytes. Release restores that cache before fresh directory preparation and saves additions afterward. Website preparation keeps its independent recipe-aware cache. Config compilation, game directory admission and browser builds run regardless of cache hits.

Release defines project/mode pairs once and prepares each game on one Linux runner: compile its mode, archive the exact application, and freshly build and admit one canonical game directory. Eight native packaging cells reuse those two compiled outputs and canonical directory inputs. Full Serakki embeds the same canonical Mini file bytes as standalone Mini. Compilation and game preparation do not repeat in native packaging.

Development branches own source, test, game, and platform validation; `main` does not rerun them. `argc release <ref>` requires clean `main` containing `origin/main`. An existing exact `changelog/<ref>.md` must be committed; when missing, the command copies `changelog/TEMPLATE.md`, opens `$EDITOR`, and asks `Y/n`. Decline, EOF, or editor failure keeps the draft without changing the version or publishing. In both paths it writes the ref without `v` to `package.json` and its lockfile, then commits those files and any new changelog with the unchanged changelog as the commit message. An unchanged retry adds no commit. It then creates or verifies an immutable tag, atomically pushes `main` and that tag, and explicitly dispatches Release on the tag. A matching existing tag may be reused after a failed dispatch; tags are never moved. Tag pushes alone do not trigger Release. The command returns the exact hosted run URL; `--wait` watches that run through both publications and returns its result. The hosted workflow trusts the operator's tag without waiting for source validation, checks its changelog before any build, then compiles the distinct modes and builds one canonical game directory per configured game, byte-compares it across that game’s native packages, and publishes only application installers and portable binaries. Canonical directory handoffs remain temporary internal packaging inputs; they are never published as standalone GitHub Release assets. The manually dispatched workflow owns the complete game/platform matrix and both GitHub publications; the local command never downloads or uploads distribution artifacts. Exported asset names include the selected project directory and platform, without the release version. Preflight creates or resumes an unpublished source release draft. Each native packaging job uploads its exact matrix-defined installer extensions and names directly into that draft. Publication waits for every game and platform and admits only the complete expected asset set, with every file fully uploaded and nonempty. Mini downloads only its exact names from the published source release, verifies SHA-256 digests and sizes, and publishes identical bytes through a public draft. Every release then automatically copies only Mini application artifacts, with identical bytes and names, into `marek-hanzal/serakki-game`. Both repositories publish normal GitHub Releases, including development versions such as `v0.5.2-dev.1`. The source repository's `SERAKKI_GAME_RELEASE_TOKEN` secret supplies Contents write access to the public repository. Public tags belong to its own default branch; source commits and changelog files are not copied into its tree. The source publication uses the unchanged tagged changelog as its release body. Public Mini notes prepend the official website download/sharing notice to that same unchanged changelog. Both use the tag alone as their release title. `EULA.md` and `PRIVACY.md` own the application legal text. Desktop builds copy their exact bytes into `.out/desktop/legal/`; compiled handoffs require and transport both files. Native packaging copies them into `licenses/` resources and verifies their bytes. The website reads their Markdown and metadata at build time and pre-renders the legal documents as native HTML. Neither application code nor packaging depends on website tooling. This supplies the terms without a first-run acceptance flow or acceptance tracking. Production packages omit source maps; incident diagnostics and exact replay are the supported debugging surface.

Compiled applications, canonical directory handoffs, and installers are uploaded directly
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
Mini publication can be retried from the durable source release without Actions artifacts.
Local web deployment publishes static outputs to Bunny Storage and the API to Neon.
GitHub Releases and Bunny own durable delivery outputs.

## Hosted deployment targets

[`web/README.md`](web/README.md) maps the hosted composition roots: the existing
public `web/site` and functional `my`, `studio`, `game`, and `api` boundaries. Shared
application/domain behavior stays in root `src/`. Web targets may import those
owners directly; application/tooling outside `web/` never imports web code or resources, including
type-only edges. Dependency Cruiser enforces this terminal dependency direction.
Tests may import the hosted boundary they exercise.
`my` composes the player Profile, prepared library and live channel catalog in the
Editor's shared navigation rail; `studio` mounts the canonical Editor; `game` composes the installed Game, Pixi Board and save/menu lifecycle.
`api` persists projects, Notes, saves and preferences in PostgreSQL, using S3 for
private resource objects. Desktop My, Game and Studio admit their product view
only after a verified managed-Auth session. Game and Studio load their gameplay/authoring
runtime modules only after that admission. My uses the public web's shared 1280px
viewport boundary before authentication: narrower viewports render only a
computer-required notice. Resizing out of desktop retires pending admission and
the admitted view; returning revalidates the identity. Profile renders that exact
session identity; My Games remains prepared for account grants. Catalog reads acquire
only discovery data and public cover images, without gameplay or authoring runtime. A changed account on focus/restore retires the old
request capability and reloads the product document. The API revalidates the current session before product data
reads and writes. Authenticated users still share persisted data; licenses, roles
and user isolation do not authorize these operations yet. Public/Community pack media and
Editor media delivery remain anonymous. Document acquisition never replaces another
product. All hosted frontends use TanStack Start documents. My, Game and Studio use ordinary typed Router browser history; the curated Site Editor iframe uses canonical routes with memory history and leaves its physical URL unchanged. My owns public `/login/` and `/register/` and the desktop dashboard in one tree. Game owns typed entry search and Board/Settings/Cheats routes over one installed resource. Studio directly composes canonical Editor nodes; its root selects the first valid project and redirects through the router. Game package identity is a native parent path param above Board/Settings/Cheats; only the one-shot new-game intent remains search. Public documents are prerendered, while admitted application views use Start SPA shells. Each physical document has one React root and at most one selected Effect host; the API remains Hono/Effect.

The shared `encodeRouteIdFn`/`decodeRouteIdFn` transport preserves exact IDs through native Router params. IDs containing periods use reserved JSON segments with `\u002e`, so generated dynamic route segments never carry a static file extension. This also preserves dot-only segments, reserved characters and lone surrogates. Raw dotted spellings are not canonical generated links. Ordinary document fragments remain content navigation; TanStack owns app route recognition and search decoding. Router or the physical document host explicitly supplies current URL/search/hash; domain operations have no browser-global URL fallback. The document host owns cross-product redirect and reload callbacks.
Cloud Build, file import/replace, MCP and Optimize capabilities are absent. `infra/` owns Bunny resources and
Neon projects, Functions, managed Better Auth and custom domains through a pinned
provider fork. The custom domain's returned CNAME feeds Bunny DNS directly.
Auth feature settings are a separate resource referencing that integration;
environment configuration owns Magic Links, application name and localhost,
while exact frontend hosts own trusted redirect origins. The application login uses those native SDK features; it does not introduce
user isolation. Function deployment waits for
both Auth configuration and SQL migrations.
The prepared `license` catalog identifies resources; `user_license` gives each
Auth user one individual nullable `from`/`to` window per resource. Managed Auth's
UUID identity owns the foreign key, so migration execution follows Auth provisioning.
[`license`](src/license/fx/readUserLicenseGrantsFx.ts) owns assignment, fresh exact-user
window reads and the shared inclusive-start/exclusive-end status policy.
The authenticated `/api/licenses` endpoint supplies My's catalog presentation;
current-time access queries reuse that reader/policy. Registration grants no licenses
and product API authorization does not enforce them yet.
The prepared `role`/`user_role` catalog and memberships follow the same Auth UUID
ownership without time bounds. Seeds define `root` and `user` and assign neither;
[`role`](src/role/fx/readUserRolesFx.ts) reads current explicit memberships and
does not grant licenses. The hosted registration boundary explicitly assigns
`user` after validating the live managed-Auth session. Root assignment remains
manual; product API authorization and user data isolation remain separate work.
My's email-link flow uses the API as a first-party Neon SDK proxy with host-only
Secure/HttpOnly cookies and fixed callback origins. Neon owns email verification,
accounts and sessions; Serakki owns the idempotent application-role assignment.
An email-sent acknowledgement never means that account setup has completed.
Terms acceptance travels through a signed email-bound receipt and settles in
`user_terms` atomically with the default role, retaining its original version/time.
My and API derive that version from canonical `TERMS.md` during build.
Kysely owns typed queries over the shared PostgreSQL Pool. Short singular tables
use camelCase columns. [`database-migration`](src/database-migration/README.md)
owns immutable ordered SQL migrations, with the same history mechanism for dev
and prod. API acquisition and HTTP requests perform no DDL; the migration domain
is repository tooling excluded from shipped application imports.
`argc deploy dev|prod` builds all targets, a deterministic API ZIP, standalone
migration program and credential-free static publication inputs before Terraform
apply. Terraform's Script provider executes the migration with a direct database
connection before deploying the Function. Kysely retains migration history and
database locks; script execution owns no additional schema history or gameplay
model.
[`web-deployment`](src/web-deployment/fx/prepareWebDeploymentFx.ts) is repository
admission tooling excluded from shipped imports. It rehashes all seven target
manifests and validates packs, their resource bodies and the exact current
readiness receipt, then writes credential-free `deployment.json`. Local admission
performs no remote I/O and repeats before plan/apply credentials are loaded.
[`infra/app/publication.tf`](infra/app/publication.tf) composes the independent
pinned S3 Sync provider, which owns remote bulk
listing, AWS SDK retries, file-set diff and acknowledged inventory in Terraform
state. Opaque ETags upload existing unacknowledged files once on adoption;
subsequent applies reconcile only the diff, without a local upload cache.

Terraform owns the complete publication graph: seven ordinary asset sets → exact
current receipt → three channel catalogs/current pack documents → four frontend
HTML sets → native Bunny purge actions → filtered per-project cleanup. Failed
prerequisites block later steps; partial successful uploads remain acknowledged
in Terraform state for retry. Every apply requests frontend-zone and exact mutable
channel URL purges, even when uploaded bytes are unchanged. URL purges use
`async = true`: Terraform waits for request acceptance, while CDN propagation is
eventual. Failed requests block cleanup; accepted requests do not establish global
edge visibility, and the next apply requests purges again. Cleanup deletes only
retired flat lowercase 64-hex AVIF/Ogg files inside each published project's assets
directory, preserving arbitrary and nested files, other projects and old frontend
bundles. No pack snapshots are retained, and publication is not atomic across hosts.

The API's embedded publication remains pending. No API activation request runs;
PostgreSQL keeps its active catalog until a separate activation mechanism is
introduced. Its expected hash does not follow a replaced current pack automatically;
client refresh cannot settle that deferred Game integration. Built-game metadata
and media are prepared locally; the API never converts or proxies their bytes.
Infrastructure plan/apply requires the prebuilt API archive, migration program
and admitted deployment inputs. `web-publish-plan` aliases the complete Terraform
plan for that prepared build and performs no writes.

`argc preview-web` builds inside Docker and composes the same API with local
HTTPS product origins through host Portless. Only its API container receives
cloud dev database/S3 configuration after the build; its pre-listen migration
uses the canonical runner. Preview does not apply infrastructure or activate
a publication. Game keeps cloud dev's active catalog/media, while Site serves
its freshly built Pack locally. The repository-only `web-preview` static server
admits exact product hostnames, serves existing files first and gives only My/Game/Studio extensionless navigation their emitted Start shells. Site remains existing-files-only.
Container/alias cleanup belongs to the invoking command; the shared proxy remains.

[`game-pack`](src/game-pack/schema/GamePackSchema.ts) owns one native/hosted compiled
configuration schema, shared semantic admission and its HTTP integrity-checked reader.
Editor projects are private source inputs; Game only reads compiled pack.json.
Native builds contain flat UID-named media beside the pack. Hosted delivery keeps
that exact manifest but resolves media to project-scoped `assets/<body-hash>.avif|ogg`;
UIDs and body hashes already live in its resource inventory. Delivery locations
never enter configuration. Game API reads the active descriptor
and current manifest URL from PostgreSQL, then validates its hash and exact
project identity before returning loaded gameplay. Site uses the same producer
and reader for its own project; prerendered HTML retains build-derived copy and
image metadata. Four frontend zones contain application documents/assets;
three independent distribution zones contain each project's current `pack.json`
and content-addressed `assets/`, deduplicated only within that project. Public distributes Mini and landing packs, Premium distributes
Serakki with zone-wide token protection, and Community starts empty and anonymous.
Each channel has its own Storage/Pull Zone; anonymous hosts cannot expose premium
files. Asset bodies have one-year CDN/browser caching; changed bytes get a new URL
while their resource UID stays unchanged. Current manifests keep short caching
and are invalidated on publication. No release archive or assets sidecar exists.
Native and hosted readers share the build format; save formats remain independent. Official
authoring projects remain local: publication contains completed-game metadata
only and never seeds Studio projects. Existing hosted authoring data remains
independent. Infrastructure supplies the API with all three channel origins and
the private Premium signing key. Future player grants require exact license-code
and project-ID equality and scope only that project's directory, including its
trailing slash. [`pack-catalog`](src/pack-catalog/README.md) reads live S3 folders and each current
full `pack.json`; its root sidecar describes only the channel, never a game list.
My's authenticated catalog endpoint accepts only configured CDN roots and uses
server-only read-only storage credentials; it neither writes SQL nor activates
Game publication. Current manifests publish after all immutable assets. A client
with an older build may require a refresh after publication; old pack snapshots
and retired media are not retained. Landing packs live under reserved
`site/<project>/pack.json`, with no root game manifest, and stay out of discovery. Public catalog previews
live in reserved `catalog/`; Premium delivery excludes only these AVIFs and its
channel sidecar from token protection. My shows Premium/Free/Community tabs using
Editor presentation primitives. License admission and Premium token issuance
remain separate future work. My separately overlays the signed-in user's license
windows on exact official project identities; Community needs no license. This
presentation grants no media access; gameplay bytes stay closed until then. Terraform drops the old
mixed `pack.*` zones rather than migrating their content.

## Public website

[`web/site/README.md`](web/site/README.md) owns the standalone public website.
TanStack Start prerenders native HTML documents with SPA mode disabled. React
composes shallow website domains; the site uses the repository's dependencies
and Tailwind 4 semantic tokens. The website may directly reuse application owners;
application code and tooling never import website code or resources, including
type-only imports. Tests may import the hosted boundary they exercise.
Dependency Cruiser enforces that one-way boundary.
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
Only the static `.out/website/client` build is staged for publication. `web/site/assets` holds candidate media;
`web/site/public` holds selected public resources.
`argc deploy dev|prod` builds the current checkout, then Terraform provisions
resources and publishes all four static targets through Bunny Storage/CDN. The production
website uses only `serakki.dev`, without a `www` alias. The apex CNAME uses Bunny DNS automatic
flattening so mail and verification records retain their independent ownership.
GitHub Pages and its publication workflow are retired; web deployment currently
runs locally. Game releases and source pushes do not admit web publication.

The website uses the same Biome, TypeScript, Dependency Cruiser, and jscpd rules
as the application, including the build entrypoint and both Vite configurations.
Focused website tests protect build-derived page metadata and shared pack admission.
Start's generated `_route.ts` registers
a router type imported from `router.tsx`, which imports the generated route tree.
Only that two-file recursive type metadata is exempt from cycle rejection;
runtime cycles and cycles involving another owner remain forbidden.
