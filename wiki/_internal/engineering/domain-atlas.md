# Serakki domain atlas

This is an on-demand navigation index, not another global semantic contract. Search for the exact domain, then open its local map or the smallest owning contract. The source graph and [`.dependency-cruiser.cjs`](../../../.dependency-cruiser.cjs) remain the authority for exact imports.

One root Start application composes public, example and desktop branches under [`src/@routes`](../../../src/@routes). All semantic owners live in root `src/`; [`infra/`](../../../infra/README.md) owns Bunny provisioning and secrets.

## How to read an edge

| Label | Meaning |
| --- | --- |
| behavior | The importer executes a function, Effect, service, Atom, component, or other live operation from the target. |
| contract | The importer composes a runtime schema, error, constant, or other value-level contract from the target. |
| type | The import is erased by TypeScript. It can still expose ownership friction, but adds no runtime dependency. |

Top-level domains are ownership labels, not a DAG. Dependency Cruiser rejects concrete module cycles, while different files in two domains may legally import in both directions. Never infer `upstream` from directory names alone; inspect the edge kind and exact modules.

The densest islands have local maps:

| Island | Domains | Map |
| --- | --- | --- |
| Runtime and session | Runtime, events, Tick, persistence, playable and installed Game | [`src/game-runtime/README.md`](../../../src/game-runtime/README.md) |
| Production | Production-owned recipes, atomic Board input payment, paid Jobs and shared Outcome execution | [`src/production/README.md`](../../../src/production/README.md) |
| Retained scene | Game Scene, Tile Presentation, Rendering and Interaction | [`src/game-scene/README.md`](../../../src/game-scene/README.md) |
| Player entry | Tutorial, practice sessions, authored letter and entry preference | [`src/game-onboarding/README.md`](../../../src/game-onboarding/README.md) |
| Authored config | Foundational values, completed Config, source, resources, diagnostics, validation and compiler | [`src/game-config/README.md`](../../../src/game-config/README.md) |
| Authored relationships | Typed graph facts and bounded relationship queries | [`src/graph/README.md`](../../../src/graph/README.md) |
| Studio persistence | Project Authoring portable filesystem repositories, renderer projection, MCP and local HTTP/SSE | [`electron/main/studio-project/README.md`](../../../electron/main/studio-project/README.md) |

## Change impact

The tables answer “I need behavior X; where do I start?” Each local map also answers the reverse question: “I am changing owner Y; what is likely affected?”

Use both kinds of evidence:

- Exact reverse imports identify current mechanical consumers and can be collected from the source graph.
- The local `Changing this island?` section records semantic blast radius and explicit non-impact that imports cannot prove.
- A schema, persisted field, event or public capability change overrides the usual non-impact defaults; follow the changed contract to every reader and writer.

The Atlas deliberately does not duplicate exhaustive `used by` lists. A mirrored hand-maintained graph would be large, noisy and stale; source owns exact edges, while these maps own navigation and meaning.

## Gameplay truth and execution

| Domain | Role | First read |
| --- | --- | --- |
| `game-runtime` | Gameplay value contracts and navigation to the canonical C++ World | [`local map`](../../../src/game-runtime/README.md) |
| `game-event` | Ordered facts emitted by an already committed transition | [`src/game-event/schema/GameEventSchema.ts`](../../../src/game-event/schema/GameEventSchema.ts) |
| `simulation-time` | Immutable fixed simulation quantum | [`src/simulation-time/constant/SimulationStepMs.ts`](../../../src/simulation-time/constant/SimulationStepMs.ts) |
| `game-time` | Shared game-minute clock, fixed-step advancement and formatting | [`GameTimeSchema`](../../../src/game-time/schema/GameTimeSchema.ts), [`advanceGameTimeFn`](../../../src/game-time/fn/advanceGameTimeFn.ts) |
| C++ Simulation | Fixed-step Jobs, timers and lifecycle advancement; host pacing belongs to `engine-worker` | [`Simulation`](../../../engine/src/simulation/service/simulation.hpp), [`execution`](../../../src/engine-worker/README.md) |
| `item-schedule` | Authored periodic Intervals and portable phases; C++ Simulation executes them | [`IntervalSchema`](../../../src/item-schedule/schema/IntervalSchema.ts), [`ScheduleStateSchema`](../../../src/item-schedule/schema/ScheduleStateSchema.ts) |
| `game-persistence` | Portable State/Checkpoint, save codec and storage; C++ execution captures and settles saves | [`StateSchema`](../../../src/game-persistence/schema/StateSchema.ts), [`execution`](../../../src/engine-worker/README.md) |
| C++ session | One private World, command/query boundary and projections | [`Engine`](../../../engine/src/session/service/engine.hpp), [`host execution`](../../../src/engine-worker/README.md) |
| `game-worker` | Effect-free process protocol, bounded projections, request and host-I/O settlement | [`src/game-worker/README.md`](../../../src/game-worker/README.md) |
| `engine-worker` | Native/WASM C++ hosting, strict SKB2, image admission and static labels | [`local map`](../../../src/engine-worker/README.md) |
| `game-view` | Semantic Board/Detail values and bounded cosmetic hints projected inside the Worker | [`src/game-view/schema/GameViewSchema.ts`](../../../src/game-view/schema/GameViewSchema.ts) |
| `playable-game` | Package-independent Worker client, host pause binding and static resource URLs | [`src/playable-game/type/PlayableGame.ts`](../../../src/playable-game/type/PlayableGame.ts) |
| `installed-game` | Directory/save bootstrap, scoped resource URLs, diagnostics and finalization | [`src/installed-game/fx/createGameEngineResourceServiceFx.ts`](../../../src/installed-game/fx/createGameEngineResourceServiceFx.ts) |
| `game-incident` | Session diagnostics, failed-session model and text rendering | [`src/game-incident/fx/installGameDiagnosticsFx.ts`](../../../src/game-incident/fx/installGameDiagnosticsFx.ts) |
| `game-start` | Authored startup value; C++ construction owns atomic world initialization | [`StartSchema`](../../../src/game-start/schema/StartSchema.ts), [`core map`](../../../engine/README.md) |
| `runtime-identity` | Runtime numeric value contracts and opaque host tokens; C++ issues gameplay identities outside rollback | [`RuntimeIdSchema`](../../../src/runtime-identity/schema/RuntimeIdSchema.ts), [`RuntimeIdentityFx`](../../../src/runtime-identity/context/RuntimeIdentityFx.ts) |
| `item-revision` | Opaque Item revision value; C++ admits stale writes | [`RevisionSchema`](../../../src/item-revision/schema/RevisionSchema.ts) |
| `group` / `group-authoring` | Project Group UID/name catalogue and atomic membership authoring; Items alone store memberships | [`GroupSchema`](../../../src/group/schema/GroupSchema.ts), [`StudioGroups`](../../../src/group-authoring/ui/StudioGroups.tsx) |
| `artwork-material` / `material-authoring` | Portable Material maps, surface response, translucency, visual emission and bloom; Studio catalogue and channel tabs | [`MaterialSchema`](../../../src/artwork-material/schema/MaterialSchema.ts), [`StudioMaterialForm`](../../../src/material-authoring/ui/StudioMaterialForm.tsx) |
| `item-definition` | Immutable authored Item vocabulary, definition group memberships and Item/Group/Any selectors; Counter actions bind to the actual Self participant | [`src/item-definition/schema/ItemSchema.ts`](../../../src/item-definition/schema/ItemSchema.ts), [`SelectorSchema`](../../../src/item-definition/schema/SelectorSchema.ts), [CONFIG.md](../engine/config.md#item-groups) |
| `rule` / `condition` | Item-owned boolean facts, fixed Board patterns, Condition trees with ordered AND/OR groups; explicit local evaluation | [`RuleSchema`](../../../src/rule/schema/RuleSchema.ts), [`PatternRuleSchema`](../../../src/rule/schema/PatternRuleSchema.ts), [`ConditionSchema`](../../../src/condition/schema/ConditionSchema.ts), [CONFIG.md](../engine/config.md#reusable-logic) |
| `counter` | Project UID/name catalogue, Item Initial Counters and instance-owned values/bounds; Self reads and mutations, explicit Replace transfer | [`CounterSchema`](../../../src/counter/schema/CounterSchema.ts), [`InitialCounterSchema`](../../../src/counter/schema/InitialCounterSchema.ts), [`CounterStateSchema`](../../../src/counter/schema/CounterStateSchema.ts), [CONFIG.md](../engine/config.md#item-counters) |
| `item-location` | Canonical Board location values, grid occupancy and distances | [`BoardLocationSchema`](../../../src/item-location/schema/BoardLocationSchema.ts) |
| C++ Catalog | Exact configured Item lookup and immutable prepared definitions | [`Catalog`](../../../engine/src/catalog/service/catalog.hpp) |
| `item-query` | Authored query values; C++ reads pinned World populations | [`QuerySchema`](../../../src/item-query/schema/QuerySchema.ts), [`World`](../../../engine/src/world/service/world.hpp) |
| `item-placement` | Authored placement values; C++ owns spawn, geometry and exact identities | [`PlacementSchema`](../../../src/item-placement/schema/PlacementSchema.ts), [`World`](../../../engine/src/world/service/world.hpp) |
| `item-apply-receive` | Authored interaction branches; C++ owns ordered atomic contact | [`InteractionSchema`](../../../src/item-apply-receive/schema/InteractionSchema.ts), [`Movement`](../../../engine/src/movement/service/movement.hpp) |
| `item-interaction` | Finite source/drop value contracts; C++ owns holds, preview and decisions | [`DropItemCommand`](../../../src/item-interaction/type/DropItemCommand.ts), [`presentation`](../../../engine/src/session/service/presentation.hpp) |

[`GAME.MD`](../engine/game.md) owns gameplay meaning. The Runtime map owns state and lifecycle navigation.

## Production

| Domain | Role | First read |
| --- | --- | --- |
| `production-condition` | Shared query/ownership Rule schemas and count-range presentation; evaluation belongs to `condition` | [`RangeSchema`](../../../src/production-condition/schema/RangeSchema.ts), [`formatConditionRangeFn`](../../../src/production-condition/fn/formatConditionRangeFn.ts) |
| C++ Movement | Pinned adjacent routing, contact and expected movement refusal | [`Movement`](../../../engine/src/movement/service/movement.hpp) |
| `outcome` | Authored Outcome plans and variants; C++ owns selection and application | [`OutcomePlanSchema`](../../../src/outcome/schema/OutcomePlanSchema.ts), [`executor`](../../../engine/src/outcome/service/outcome_executor.hpp) |
| `production-input` | Authored material requirements; C++ owns complete disjoint allocation and payment | [`InputSchema`](../../../src/production-input/schema/InputSchema.ts), [`allocator`](../../../engine/src/production/service/material_allocator.hpp) |
| `production` | Complete Production recipes and Condition/input evaluation | [`src/production/README.md`](../../../src/production/README.md) |
| `production-job` | Portable paid Job values; C++ owns start, continuation and completion | [`JobSchema`](../../../src/production-job/schema/JobSchema.ts), [`Production`](../../../engine/src/production/service/production.hpp) |
| `production-authoring` | Shared Line/Input/Rule/Output Studio controls | [`src/production-authoring/ui/LineFields.tsx`](../../../src/production-authoring/ui/LineFields.tsx) |

## Gameplay presentation

| Domain | Role | First read |
| --- | --- | --- |
| `tile-presentation` | Semantic visible actor values and scene-local static hydration | [`src/tile-presentation/fx/createBoardActorHydratorFx.ts`](../../../src/tile-presentation/fx/createBoardActorHydratorFx.ts) |
| `tile-rendering` | Three.js WebGPU application, native actors, visuals and animation channels | [`src/tile-rendering/fx/createApplicationOwnerFx.ts`](../../../src/tile-rendering/fx/createApplicationOwnerFx.ts) |
| `tile-interaction` | Pointer gestures, drop execution and command admission | [`src/tile-interaction/fx/createMainDragControllerFx.ts`](../../../src/tile-interaction/fx/createMainDragControllerFx.ts) |
| `game-scene` | Concrete Board scene, transition sequencing and feedback requests | [`src/game-scene/README.md`](../../../src/game-scene/README.md) |
| `item-detail-read` | Framework-neutral Detail input and hint projections | [`projectItemLineInputsFn`](../../../src/item-detail-read/fn/projectItemLineInputsFn.ts), [`readLineBlockingHintFn`](../../../src/item-detail-read/fn/readLineBlockingHintFn.ts) |
| `item-detail-frame` | Visible detail target and modal lifecycle | [`src/item-detail-frame/fx/createItemDetailControllerFx.ts`](../../../src/item-detail-frame/fx/createItemDetailControllerFx.ts) |
| `item-detail` | Item Detail shell, independent Detail/Production/Action compositions and live Line controls | [`ItemDetailModal`](../../../src/item-detail/ui/ItemDetailModal.tsx), [`ItemDetailProduction`](../../../src/item-detail/ui/ItemDetailProduction.tsx), [`ItemDetailAction`](../../../src/item-detail/ui/ItemDetailAction.tsx), [`ItemLines`](../../../src/item-detail/ui/ItemLines.tsx) |
| `game-presentation` | Mounted-Game React capability, authored Markdown/media and command settlement | [`GameEngineProvider`](../../../src/game-presentation/ui/GameEngineProvider.tsx), [`GameMarkdown`](../../../src/game-presentation/ui/GameMarkdown.tsx) |
| `game-audio` | Streamed random Music, bounded lazy SFX, committed-event cues, native package playback across menu/Game and exact-session controls | [`createGameAudioRuntimeFx`](../../../src/game-audio/fx/createGameAudioRuntimeFx.ts), [`PackageAudio`](../../../src/game-audio/service/PackageAudio.ts), [`createPackageAudioFx`](../../../src/game-audio/fx/createPackageAudioFx.ts) |
| `sfx-event` | Assignable SFX vocabulary across committed gameplay and explicit presentation interactions | [`src/sfx-event/schema/SfxEventEnumSchema.ts`](../../../src/sfx-event/schema/SfxEventEnumSchema.ts) |
| `game-menu` | Menu overlay, save/close command and navigation intent | [`src/game-menu/ui/GameMenu.tsx`](../../../src/game-menu/ui/GameMenu.tsx) |
| `game-cheat` | Cheat commands, catalog and saved Speed up UI | [`src/game-cheat/ui/Cheats.tsx`](../../../src/game-cheat/ui/Cheats.tsx) |
| `game-shell` | Board leaves and gameplay overlay composition | [`src/game-shell/ui/GameShell.tsx`](../../../src/game-shell/ui/GameShell.tsx) |

## Authored source and artifacts

| Domain | Role | First read |
| --- | --- | --- |
| `game-value` | Foundational immutable identity, text, quantity and time schemas | [`src/game-value/schema/IdSchema.ts`](../../../src/game-value/schema/IdSchema.ts) |
| `game-config` | Completed authored aggregate and loaded-config capability | [`src/game-config/README.md`](../../../src/game-config/README.md) |
| `game-config-source` | Portable project layout, source schemas and discovery | [`src/game-config-source/schema/ProjectSchema.ts`](../../../src/game-config-source/schema/ProjectSchema.ts) |
| `game-config-resource` | Typed visual/Music/SFX source descriptors, discovery, bounded admission and usage | [`src/game-config-resource/schema/ResourceSchema.ts`](../../../src/game-config-resource/schema/ResourceSchema.ts) |
| `game-config-diagnostic` | Provenance-aware validation diagnostics | [`GameDiagnosticsSchema`](../../../src/game-config-diagnostic/schema/GameDiagnosticsSchema.ts) |
| `game-config-validation` | Completed-config semantic validation | [`src/game-config-validation/fx/validateGameConfigFx.ts`](../../../src/game-config-validation/fx/validateGameConfigFx.ts) |
| `game-config-compiler` | Complete-project admission and blocking gate | [`src/game-config-compiler/fx/compileGameDirectoryFx.ts`](../../../src/game-config-compiler/fx/compileGameDirectoryFx.ts) |
| `application-version` | Serakki writer provenance and major-only admission | [`src/application-version/fn/readSerakkiVersionIncompatibilityFn.ts`](../../../src/application-version/fn/readSerakkiVersionIncompatibilityFn.ts) |
| `game-version` | Project-owned gameplay compatibility | [`src/game-version/schema/VersionSchema.ts`](../../../src/game-version/schema/VersionSchema.ts) |
| `filesystem-write` | Shared Node-only lock, path validation and file writes | [`src/filesystem-write/fx/createFilesystemWriteFx.ts`](../../../src/filesystem-write/fx/createFilesystemWriteFx.ts) |
| `game-build` | Compiled pack, flat media output and incremental file publication | [`src/game-build/fx/buildGameDirectoryFx.ts`](../../../src/game-build/fx/buildGameDirectoryFx.ts) |
| `pack-translation` | English-source content exchange, full-language replacement and prepared UID/field presentation indexes | [`src/pack-translation/fn/exportPackTranslationsFn.ts`](../../../src/pack-translation/fn/exportPackTranslationsFn.ts), [`src/pack-translation/fn/importPackTranslationsFn.ts`](../../../src/pack-translation/fn/importPackTranslationsFn.ts), [`src/pack-translation/fn/createPackTranslationIndexFn.ts`](../../../src/pack-translation/fn/createPackTranslationIndexFn.ts) |
| `game-pack` | Shared compiled configuration schema and semantic admission without delivery locations | [`src/game-pack/schema/GamePackSchema.ts`](../../../src/game-pack/schema/GamePackSchema.ts) |
| `game-directory` | Compiled pack admission, lazy flat media inventory and artifact verification | [`src/game-directory/fx/readGameDirectoryFx.ts`](../../../src/game-directory/fx/readGameDirectoryFx.ts) |
| `game-catalog` | HTTP catalog, backend directory admission and client resource lifetime | [`src/game-catalog/README.md`](../../../src/game-catalog/README.md) |
| `game-selector` | Launcher game-list projection across Studio projects and registered games | [`src/game-selector/ui/YourGamesList.tsx`](../../../src/game-selector/ui/YourGamesList.tsx) |
| `serakki-cli` | Product CLI, replay, diagnostic slicing and Node root | [`src/serakki-cli/serakki.ts`](../../../src/serakki-cli/serakki.ts) |

[`CONFIG.md`](../engine/config.md) owns portable authoring semantics. [`VERSION.md`](version.md) owns compatibility and external envelopes.

## Studio and analysis

| Domain | Role | First read |
| --- | --- | --- |
| `project-sql` | Disposable revision-scoped SQLite WASM configuration analytics, Node workers and SQL discovery | [`src/project-sql/README.md`](../../../src/project-sql/README.md) |
| `space` | Named room definitions with geometry, initial contents and Atmosphere, exact global/Item-owned instances, admission, reset and recursive lifetime | [`SpaceSchema`](../../../src/space/schema/SpaceSchema.ts), [`resolveSpaceInstanceFx`](../../../src/space/fx/resolveSpaceInstanceFx.ts) |
| `atmosphere` / `atmosphere-authoring` | Reusable environments, per-Space transitions and their Studio workspace; Space definitions own default assignment | [`AtmosphereSchema`](../../../src/atmosphere/schema/AtmosphereSchema.ts), [`StudioAtmospheres`](../../../src/atmosphere-authoring/ui/StudioAtmospheres.tsx), [CONFIG.md](../engine/config.md#authoring-semantics) |
| `counter-authoring` | Primary Counter catalogue, per-UID revision-pinned Edit/Delete and saved detail with shared Graph usage | [`StudioCounters`](../../../src/counter-authoring/ui/StudioCounters.tsx), [`useStudioCounterFormController`](../../../src/counter-authoring/ui/useStudioCounterFormController.ts), [CONFIG.md](../engine/config.md#item-counters) |
| `board-authoring` | Shared Board preview, Item move/brush tools and playable-mask strokes | [`src/board-authoring/ui/BoardGrid.tsx`](../../../src/board-authoring/ui/BoardGrid.tsx) |
| `space-authoring` | Studio Spaces catalogue, UID routes and revision-pinned Space drafts | [`src/space-authoring/ui/Spaces.tsx`](../../../src/space-authoring/ui/Spaces.tsx) |
| `browser` | Browser directory-picker availability and user-selected writable directory | [`useDirectoryPicker`](../../../src/browser/ui/useDirectoryPicker.ts) |
| `project-authoring` | Canonical in-memory project repository, snapshot autosave, catalog workflows and shared source Export | [`src/project-authoring/service/ProjectRepository.ts`](../../../src/project-authoring/service/ProjectRepository.ts) |
| `snapshot-persistence` | JSON serialization and confirmed write to one explicit target | [`src/snapshot-persistence/fx/persistSnapshotFx.ts`](../../../src/snapshot-persistence/fx/persistSnapshotFx.ts) |
| `authoring-session` | Mounted project projection, replacement, draft lifetime/freshness, unsaved guard and shared Studio lifetime composition | [`src/authoring-session/ui/useStudioProject.ts`](../../../src/authoring-session/ui/useStudioProject.ts) |
| `studio-entry` | Shared native Studio route options, lazy views and memory host assembly | [`src/studio-entry/route/createStudioProjectRoute.ts`](../../../src/studio-entry/route/createStudioProjectRoute.ts) |
| `authoring-shell` | Host-directed guarded Studio shell and navigation | [`src/authoring-shell/ui/StudioShell.tsx`](../../../src/authoring-shell/ui/StudioShell.tsx) |
| `authoring-form` | Shared form registry and reference controls | [`src/authoring-form/ui/StudioForm.tsx`](../../../src/authoring-form/ui/StudioForm.tsx) |
| `studio-control` | Reusable Studio fields, sections, selection and search | [`src/studio-control/ui/StudioFormSection.tsx`](../../../src/studio-control/ui/StudioFormSection.tsx) |
| `artwork-authoring` | Artwork catalog, square-AVIF validation, edit/import/delete and UI | [`src/artwork-authoring/ui/StudioArtworkManager.tsx`](../../../src/artwork-authoring/ui/StudioArtworkManager.tsx) |
| `cursor-authoring` | Pointer, hover, pan, drop-feedback and edge-navigation cursor tile catalog, routed Artwork/hotspot Edit form and Delete unbinding; shared project save and navigation | [`src/cursor-authoring/ui/StudioCursors.tsx`](../../../src/cursor-authoring/ui/StudioCursors.tsx) |
| `image-authoring` | Native-aspect AVIF gallery, import, Overview/Usage/Notes/Delete detail, one title-and-AVIF Edit, and guarded deletion; Project selects image roles | [`src/image-authoring/ui/StudioImageManager.tsx`](../../../src/image-authoring/ui/StudioImageManager.tsx) |
| `audio-authoring` | Studio-only Music/SFX names and details, library import, lazy preview and native decoding admission | [`src/audio-authoring/ui/StudioAudioResourceManager.tsx`](../../../src/audio-authoring/ui/StudioAudioResourceManager.tsx) |
| `audio-processing` | Scoped browser Effect RPC worker, default silent-edge trim and libopus Ogg encoding | [`src/audio-processing/README.md`](../../../src/audio-processing/README.md) |
| `music-authoring` | Music media library and saved playlist/default-selection drafts over shared audio rows | [`StudioMusicManager`](../../../src/music-authoring/ui/StudioMusicManager.tsx), [`StudioPlaylists`](../../../src/music-authoring/ui/StudioPlaylists.tsx), [`StudioPlaylistForm`](../../../src/music-authoring/ui/StudioPlaylistForm.tsx) |
| `sfx-authoring` | Sound-effects library and event assignment over shared audio authoring | [`src/sfx-authoring/ui/StudioSfxManager.tsx`](../../../src/sfx-authoring/ui/StudioSfxManager.tsx) |
| `worker-rpc` | Scoped lazy RPC preparation batches and browser worker/Blob lifetime for image and audio processing | [`src/worker-rpc/fx/withWorkerRpcFx.ts`](../../../src/worker-rpc/fx/withWorkerRpcFx.ts), [`src/worker-rpc/fx/createBrowserWorkerHostFx.ts`](../../../src/worker-rpc/fx/createBrowserWorkerHostFx.ts) |
| `image-processing` | Shared jSquash byte codecs, two-worker Effect RPC scopes and central hard cancellation for Node and browser | [`ImageProcessing`](../../../src/image-processing/service/ImageProcessing.ts), [`worker lifecycle`](../../../src/image-processing/fx/withImageProcessingFx.ts) |
| `resource-authoring` | Shared typed Resource import orchestration | [`src/resource-authoring/fx/importStudioResourcesFx.ts`](../../../src/resource-authoring/fx/importStudioResourcesFx.ts) |
| `project-resource` | Host-selected versioned resource URL sessions and consumer leases | [`src/project-resource/service/ProjectResourceUrls.ts`](../../../src/project-resource/service/ProjectResourceUrls.ts) |
| `item-authoring` | Item forms, delete/rename policy and UI | [`src/item-authoring/ui/Detail.tsx`](../../../src/item-authoring/ui/Detail.tsx) |
| `studio-board` | Live Studio Board Game and its routed lifecycle | [`src/studio-board/fx/createStudioBoardGameResourceFx.ts`](../../../src/studio-board/fx/createStudioBoardGameResourceFx.ts) |
| `studio-build` | Build descriptor, command identity, publication and UI | [`src/studio-build/service/StudioBuildRepository.ts`](../../../src/studio-build/service/StudioBuildRepository.ts) |
| `project-note` | Ordered portable project Notes | [`src/project-note/schema/NoteFileSchema.ts`](../../../src/project-note/schema/NoteFileSchema.ts) |
| `authoring-mcp` | MCP schemas, HTTP/tools lifecycle and Studio presentation | [`src/authoring-mcp/fx/createScopedStudioMcpOwnershipFx.ts`](../../../src/authoring-mcp/fx/createScopedStudioMcpOwnershipFx.ts) |
| `item-chain` | Authored consequence presentation in Item detail | [`src/item-chain/ui/ItemChain.tsx`](../../../src/item-chain/ui/ItemChain.tsx), [`src/graph/fn/readItemChainQueryFn.ts`](../../../src/graph/fn/readItemChainQueryFn.ts) |
| `graph` | Authored relationships, snapshot-local adjacency indexes and shared bounded queries | [`src/graph/README.md`](../../../src/graph/README.md) |

The filesystem Project Repository and HTTP/SSE composition are mapped in [`electron/main/studio-project/README.md`](../../../electron/main/studio-project/README.md).

## Application and platform

| Domain | Role | First read |
| --- | --- | --- |
| `application-data` | Canonical system-user Serakki data root and complete path tree | [`src/application-data/fn/createSerakkiUserDataPathsFn.ts`](../../../src/application-data/fn/createSerakkiUserDataPathsFn.ts) |
| `serakki-utils` | Repository-only Effect CLI for build, authoring, maintenance and engine benchmarks | [`local map`](../../../src/serakki-utils/README.md), [`CLI entrypoint`](../../../src/serakki-utils/serakki-utils.ts) |
| `application-build` | Validated distribution inputs, immutable compiled metadata, bundled game staging and packaging admission | [`compiler entrypoint`](../../../src/application-build/script/build.ts), [`SerakkiBuild`](../../../src/application-build/constant/SerakkiBuild.ts), [`SerakkiBuildSchema`](../../../src/application-build/schema/SerakkiBuildSchema.ts), [`stageBundledGamesFx`](../../../src/application-build/fx/stageBundledGamesFx.ts), [`verifyBundledGamesFx`](../../../src/application-build/fx/verifyBundledGamesFx.ts) |
| `serakki-brand` | Immutable public Serakki identity, palette and typography for public documents; no landing copy, pricing, product layout or behavior | [`serakkiIdentity`](../../../src/serakki-brand/constant/serakkiIdentity.ts), [`style/tokens.css`](../../../src/serakki-brand/style/tokens.css) |
| `game-pack` | Compiled game pack manifest and shared admission for desktop and static examples | [`GamePackSchema`](../../../src/game-pack/schema/GamePackSchema.ts), [`admitGamePackFx`](../../../src/game-pack/fx/admitGamePackFx.ts) |
| `web-deployment` | Repository-only compilation and exact output admission; Terraform owns placement and remote lifecycle | [`prepareWebDeploymentFx`](../../../src/web-deployment/fx/prepareWebDeploymentFx.ts), [`WebDeploymentSchema`](../../../src/web-deployment/schema/WebDeploymentSchema.ts) |
| `site-home` | Public landing composition and isolated demo frames | [`src/site-home/README.md`](../../../src/site-home/README.md) |
| `site-build` | Authored website preparation, metadata and media staging for the one root build | [`prepareWebsiteFx`](../../../src/site-build/fx/prepareWebsiteFx.ts) |
| `application-diagnostics` | Shared failure extraction, bounded formatting and transport | [`src/application-diagnostics/fn/formatApplicationDiagnosticTextFn.ts`](../../../src/application-diagnostics/fn/formatApplicationDiagnosticTextFn.ts) |
| `application-runtime` | Renderer ManagedRuntime, Atom bridge and native lifecycle | [`src/application-runtime/service/RendererRuntime.ts`](../../../src/application-runtime/service/RendererRuntime.ts) |
| `platform-identity` | Optional descriptive storefront identity; native SDK lifetime stays in Electron, website demos have no provider; no account, entitlement or save authority | [`PlatformIdentity`](../../../src/platform-identity/service/PlatformIdentity.ts), [`native Steam owner`](../../../electron/main/createSteamPlatformFx.ts) |
| `platform-overlay` | Optional real storefront overlay availability and friends/store/community commands; native activation uses existing Game Menu pause, no engine/account authority | [`PlatformOverlay`](../../../src/platform-overlay/service/PlatformOverlay.ts), [`native Steam owner`](../../../electron/main/createSteamPlatformFx.ts), [`Metal surface`](../../../electron/main/attachSteamOverlaySurfaceFx.ts) |
| `application-settings` | Shared preferences snapshot, serialized field changes and Settings | [`src/application-settings/fx/createPreferencesFx.ts`](../../../src/application-settings/fx/createPreferencesFx.ts) |
| `application-shell` | Root route context, fatal surface and product transitions | [`RootContext`](../../../src/application-shell/context/RootContext.ts), [`createDocumentRouteSessionFx`](../../../src/application-shell/fx/createDocumentRouteSessionFx.ts), [`src/application-shell/fx/createSerakkiRouterFx.tsx`](../../../src/application-shell/fx/createSerakkiRouterFx.tsx) |
| `renderer-bootstrap` | Document-scoped native/demo admission and ordered native startup | [`src/renderer-bootstrap/fx/bootstrapRendererFx.ts`](../../../src/renderer-bootstrap/fx/bootstrapRendererFx.ts) |
| `game-language` | Bundled player UI text and the selected Game language; Studio UI and pack content dictionaries have separate owners | [`GameLanguageAtom`](../../../src/game-language/atom/GameLanguageAtom.ts), [`useGameTranslation`](../../../src/game-language/ui/useGameTranslation.ts) |
| `game-onboarding` | Shared pre-session tutorial, isolated practice Boards and each Serapack's authored letter | [`src/game-onboarding/README.md`](../../../src/game-onboarding/README.md) |
| `launcher` | Session startup, Hero/About resources and shell surfaces | [`src/launcher/ui/LauncherScene.tsx`](../../../src/launcher/ui/LauncherScene.tsx) |
| `window-mode` | Saved window-mode preference and native synchronization | [`src/window-mode/fx/bootstrapWindowModeSyncFx.ts`](../../../src/window-mode/fx/bootstrapWindowModeSyncFx.ts) |
| `fuzzy-search` | App-wide exact-first Fuse search over explicit domain terms | [`src/fuzzy-search/fn/createFuzzySearchFn.ts`](../../../src/fuzzy-search/fn/createFuzzySearchFn.ts) |
| `ui` | Cross-product presentation primitives only | [`src/ui/ui`](../../../src/ui/ui) |
| `application-backend` | Native Start admission and connected-client generations | [`localApplicationMiddleware`](../../../src/application-backend/middleware/localApplicationMiddleware.ts), [`LocalLayer`](../../../src/application-backend/layer/LocalLayer.ts) |
| `backend-connection` | Native HTTP connection and scoped EventSource | [`src/backend-connection/fx/createBackendConnectionFx.ts`](../../../src/backend-connection/fx/createBackendConnectionFx.ts) |
| `resource-delivery` | Native Request/Response streaming for admitted Game and versioned Studio media | [`serveResourceFx`](../../../src/resource-delivery/fx/serveResourceFx.ts), [`handleGameMediaFn`](../../../src/resource-delivery/handler/handleGameMediaFn.ts), [`handleStudioMediaFn`](../../../src/resource-delivery/handler/handleStudioMediaFn.ts) |
| `tss` | Documented TanStack Router/Start API gaps and missing public types | [`src/tss/README.md`](../../../src/tss/README.md) |
| `@routes` | Route registration, loaders, actions and leaf composition | [`src/@routes`](../../../src/@routes) |
| `electron/contract` | Pure typed renderer/main transport seam | [`electron/contract/SerakkiElectronApi.ts`](../../../electron/contract/SerakkiElectronApi.ts) |
| `electron/main` | Native window, local backend composition and privileged IPC authority | [`electron/main/electronMainFx.ts`](../../../electron/main/electronMainFx.ts) |
| `electron/preload` | Transport-only context bridge | [`electron/preload/index.ts`](../../../electron/preload/index.ts) |
| `electron/main/security` | Trusted URL, frame and renderer admission | [`electron/main/security`](../../../electron/main/security) |
| `shared` | Immutable cross-process metadata and hard limits | [`shared`](../../../shared) |
| `game/serakki` | Bundled portable game project | [`game/serakki`](../../../game/serakki) |
| `test` | Focused regression proofs mirroring production owners | [`test`](../../../test) |
