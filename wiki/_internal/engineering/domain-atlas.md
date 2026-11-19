# Serakki domain atlas

This is an on-demand navigation index, not another global semantic contract. Search for the exact domain, then open its local map or the smallest owning contract. The source graph and [the dependency graph rules](../../../tools/.dependency-cruiser.cjs) remain the authority for exact imports.

Game and Web own separate Start entries and native generated route trees under their own `src/`. Web imports exact Game owners; Game does not import Web or WASM; [`infra/`](../../../infra/README.md) owns Bunny provisioning and secrets.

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
| Runtime and session | Runtime, events, Tick, persistence, playable and installed Game | [`src/game-runtime/README.md`](../../../@game/src/game-runtime/README.md) |
| Production | Production-owned recipes, atomic Board input payment, paid Jobs and shared Outcome execution | [`src/production/README.md`](../../../@game/src/production/README.md) |
| Retained scene | Game Scene, Tile Presentation, Rendering and Interaction | [`src/game-scene/README.md`](../../../@game/src/game-scene/README.md) |
| Player entry | Tutorial, practice sessions, authored letter and entry preference | [`src/game-onboarding/README.md`](../../../@game/src/game-onboarding/README.md) |
| Authored config | Foundational values, completed Config, source, resources, diagnostics, validation and compiler | [`src/game-config/README.md`](../../../@game/src/game-config/README.md) |
| Authored relationships | Typed graph facts and bounded relationship queries | [`src/graph/README.md`](../../../@studio/src/graph/README.md) |
| Studio persistence | Project Authoring portable filesystem repositories, renderer projection, MCP and local HTTP/SSE | [`electron/main/studio-project/README.md`](../../../@studio/main/studio-project/README.md) |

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
| `game-runtime` | Gameplay value contracts and navigation to the canonical C++ World | [`local map`](../../../@game/src/game-runtime/README.md) |
| `game-event` | Ordered facts emitted by an already committed transition | [`src/game-event/schema/GameEventSchema.ts`](../../../@game/src/game-event/schema/GameEventSchema.ts) |
| `simulation-time` | Immutable fixed simulation quantum | [`src/simulation-time/constant/SimulationStepMs.ts`](../../../@game/src/simulation-time/constant/SimulationStepMs.ts) |
| `game-time` | Shared game-minute clock, fixed-step advancement and formatting | [`GameTimeSchema`](../../../@game/src/game-time/schema/GameTimeSchema.ts), [`advanceGameTimeFn`](../../../@game/src/game-time/fn/advanceGameTimeFn.ts) |
| C++ Simulation | Fixed-step Jobs, timers and lifecycle advancement; host pacing belongs to `engine-worker` | [`Simulation`](../../../@engine/src/simulation/service/simulation.hpp), [`execution`](../../../@game/src/engine-worker/README.md) |
| `item-schedule` | Authored periodic Intervals and portable phases; C++ Simulation executes them | [`IntervalSchema`](../../../@game/src/item-schedule/schema/IntervalSchema.ts), [`ScheduleStateSchema`](../../../@game/src/item-schedule/schema/ScheduleStateSchema.ts) |
| `game-persistence` | Portable State/Checkpoint, save codec and storage; C++ execution captures and settles saves | [`StateSchema`](../../../@game/src/game-persistence/schema/StateSchema.ts), [`execution`](../../../@game/src/engine-worker/README.md) |
| C++ session | One private World, command/query boundary and projections | [`Engine`](../../../@engine/src/session/service/engine.hpp), [`host execution`](../../../@game/src/engine-worker/README.md) |
| `game-worker` | Effect-free process protocol, bounded projections, request and host-I/O settlement | [`src/game-worker/README.md`](../../../@game/src/game-worker/README.md) |
| `engine-worker` | Native/WASM C++ hosting, strict SKB2, image admission and static labels | [`local map`](../../../@game/src/engine-worker/README.md) |
| `game-view` | Semantic Board/Detail values and bounded cosmetic hints projected inside the Worker | [`src/game-view/schema/GameViewSchema.ts`](../../../@game/src/game-view/schema/GameViewSchema.ts) |
| `playable-game` | Package-independent Worker client, host pause binding and static resource URLs | [`src/playable-game/type/PlayableGame.ts`](../../../@game/src/playable-game/type/PlayableGame.ts) |
| `installed-game` | Directory/save bootstrap, scoped resource URLs, diagnostics and finalization | [`src/installed-game/fx/createGameEngineResourceServiceFx.ts`](../../../@game/src/installed-game/fx/createGameEngineResourceServiceFx.ts) |
| `game-incident` | Game capture and session evidence; CLI owns offline reconstruction and text presentation | [`src/game-incident/fx/installGameDiagnosticsFx.ts`](../../../@game/src/game-incident/fx/installGameDiagnosticsFx.ts) |
| `game-start` | Authored startup value; C++ construction owns atomic world initialization | [`StartSchema`](../../../@game/src/game-start/schema/StartSchema.ts), [`core map`](../../../@engine/README.md) |
| `runtime-identity` | Runtime numeric value contracts and opaque host tokens; C++ issues gameplay identities outside rollback | [`RuntimeIdSchema`](../../../@game/src/runtime-identity/schema/RuntimeIdSchema.ts), [`RuntimeIdentityFx`](../../../@game/src/runtime-identity/context/RuntimeIdentityFx.ts) |
| `item-revision` | Opaque Item revision value; C++ admits stale writes | [`RevisionSchema`](../../../@game/src/item-revision/schema/RevisionSchema.ts) |
| `group` / `group-authoring` | Project Group UID/name catalogue and atomic membership authoring; Items alone store memberships | [`GroupSchema`](../../../@game/src/group/schema/GroupSchema.ts), [`StudioGroups`](../../../@studio/src/group-authoring/ui/StudioGroups.tsx) |
| `artwork-material` / `material-authoring` | Portable Material maps, surface response, translucency, visual emission and bloom; Studio catalogue and channel tabs | [`MaterialSchema`](../../../@game/src/artwork-material/schema/MaterialSchema.ts), [`StudioMaterialForm`](../../../@studio/src/material-authoring/ui/StudioMaterialForm.tsx) |
| `item-definition` | Immutable authored Item vocabulary, definition group memberships and Item/Group/Any selectors; Counter actions bind to the actual Self participant | [`src/item-definition/schema/ItemSchema.ts`](../../../@game/src/item-definition/schema/ItemSchema.ts), [`SelectorSchema`](../../../@game/src/item-definition/schema/SelectorSchema.ts), [CONFIG.md](../engine/config.md#item-groups) |
| `rule` / `condition` | Item-owned boolean facts, fixed Board patterns, Condition trees with ordered AND/OR groups; explicit local evaluation | [`RuleSchema`](../../../@game/src/rule/schema/RuleSchema.ts), [`PatternRuleSchema`](../../../@game/src/rule/schema/PatternRuleSchema.ts), [`ConditionSchema`](../../../@game/src/condition/schema/ConditionSchema.ts), [CONFIG.md](../engine/config.md#reusable-logic) |
| `counter` | Project UID/name catalogue, Item Initial Counters and instance-owned values/bounds; Self reads and mutations, explicit Replace transfer | [`CounterSchema`](../../../@game/src/counter/schema/CounterSchema.ts), [`InitialCounterSchema`](../../../@game/src/counter/schema/InitialCounterSchema.ts), [`CounterStateSchema`](../../../@game/src/counter/schema/CounterStateSchema.ts), [CONFIG.md](../engine/config.md#item-counters) |
| `item-location` | Canonical Board location values, grid occupancy and distances | [`BoardLocationSchema`](../../../@game/src/item-location/schema/BoardLocationSchema.ts) |
| C++ Catalog | Exact configured Item lookup and immutable prepared definitions | [`Catalog`](../../../@engine/src/catalog/service/catalog.hpp) |
| `item-query` | Authored query values; C++ reads pinned World populations | [`QuerySchema`](../../../@game/src/item-query/schema/QuerySchema.ts), [`World`](../../../@engine/src/world/service/world.hpp) |
| `item-placement` | Authored placement values; C++ owns spawn, geometry and exact identities | [`PlacementSchema`](../../../@game/src/item-placement/schema/PlacementSchema.ts), [`World`](../../../@engine/src/world/service/world.hpp) |
| `item-apply-receive` | Authored interaction branches; C++ owns ordered atomic contact | [`InteractionSchema`](../../../@game/src/item-apply-receive/schema/InteractionSchema.ts), [`Movement`](../../../@engine/src/movement/service/movement.hpp) |
| `item-interaction` | Finite source/drop value contracts; C++ owns holds, preview and decisions | [`BoardItemReference`](../../../@game/src/item-interaction/type/BoardItemReference.ts), [`DropItemResultSchema`](../../../@game/src/item-interaction/schema/DropItemResultSchema.ts), [`presentation`](../../../@engine/src/session/service/presentation.hpp) |

[`GAME.MD`](../engine/game.md) owns gameplay meaning. The Runtime map owns state and lifecycle navigation.

## Production

| Domain | Role | First read |
| --- | --- | --- |
| `production-condition` | Shared query/ownership Rule schemas and count-range presentation; evaluation belongs to `condition` | [`RangeSchema`](../../../@game/src/production-condition/schema/RangeSchema.ts), [`formatConditionRangeFn`](../../../@studio/src/production-condition/fn/formatConditionRangeFn.ts) |
| C++ Movement | Pinned adjacent routing, contact and expected movement refusal | [`Movement`](../../../@engine/src/movement/service/movement.hpp) |
| `outcome` | Authored Outcome plans and variants; C++ owns selection and application | [`OutcomePlanSchema`](../../../@game/src/outcome/schema/OutcomePlanSchema.ts), [`executor`](../../../@engine/src/outcome/service/outcome_executor.hpp) |
| `production-input` | Authored material requirements; C++ owns complete disjoint allocation and payment | [`InputSchema`](../../../@game/src/production-input/schema/InputSchema.ts), [`allocator`](../../../@engine/src/production/service/material_allocator.hpp) |
| `production` | Complete Production recipes and Condition/input evaluation | [`src/production/README.md`](../../../@game/src/production/README.md) |
| `production-job` | Portable paid Job values; C++ owns start, continuation and completion | [`JobSchema`](../../../@game/src/production-job/schema/JobSchema.ts), [`Production`](../../../@engine/src/production/service/production.hpp) |
| `production-authoring` | Shared Line/Input/Rule/Output Studio controls | [`src/production-authoring/ui/LineFields.tsx`](../../../@studio/src/production-authoring/ui/LineFields.tsx) |

## Gameplay presentation

| Domain | Role | First read |
| --- | --- | --- |
| `tile-presentation` | Semantic visible actor values and scene-local static hydration | [`src/tile-presentation/fx/createBoardActorHydratorFx.ts`](../../../@game/src/tile-presentation/fx/createBoardActorHydratorFx.ts) |
| `tile-rendering` | Three.js WebGPU application, native actors, visuals and animation channels | [`src/tile-rendering/fx/createApplicationOwnerFx.ts`](../../../@game/src/tile-rendering/fx/createApplicationOwnerFx.ts) |
| `tile-interaction` | Pointer gestures, drop execution and command admission | [`src/tile-interaction/fx/createMainDragControllerFx.ts`](../../../@game/src/tile-interaction/fx/createMainDragControllerFx.ts) |
| `game-scene` | Concrete Board scene, transition sequencing and feedback requests | [`src/game-scene/README.md`](../../../@game/src/game-scene/README.md) |
| C++ Detail projection | Fenced Detail inputs, activity and blocking hints | [`GameView`](../../../@engine/src/game_view/service/game_view.hpp) |
| `item-detail-frame` | Visible detail target and modal lifecycle | [`src/item-detail-frame/fx/createItemDetailControllerFx.ts`](../../../@game/src/item-detail-frame/fx/createItemDetailControllerFx.ts) |
| `item-detail` | Item Detail shell, independent Detail/Production/Action compositions and live Line controls | [`ItemDetailModal`](../../../@game/src/item-detail/ui/ItemDetailModal.tsx), [`ItemDetailProduction`](../../../@game/src/item-detail/ui/ItemDetailProduction.tsx), [`ItemDetailAction`](../../../@game/src/item-detail/ui/ItemDetailAction.tsx), [`ItemLines`](../../../@game/src/item-detail/ui/ItemLines.tsx) |
| `game-presentation` | Mounted-Game React capability, authored Markdown/media and command settlement | [`GameEngineProvider`](../../../@game/src/game-presentation/ui/GameEngineProvider.tsx), [`GameMarkdown`](../../../@game/src/game-presentation/ui/GameMarkdown.tsx) |
| `game-audio` | Streamed random Music, bounded lazy SFX, committed-event cues, native package playback across menu/Game and exact-session controls | [`createGameAudioRuntimeFx`](../../../@game/src/game-audio/fx/createGameAudioRuntimeFx.ts), [`PackageAudio`](../../../@game/src/game-audio/service/PackageAudio.ts), [`createPackageAudioFx`](../../../@game/src/game-audio/fx/createPackageAudioFx.ts) |
| `sfx-event` | Assignable SFX vocabulary across committed gameplay and explicit presentation interactions | [`src/sfx-event/schema/SfxEventEnumSchema.ts`](../../../@game/src/sfx-event/schema/SfxEventEnumSchema.ts) |
| `game-menu` | Menu overlay, save/close command and navigation intent | [`src/game-menu/ui/GameMenu.tsx`](../../../@game/src/game-menu/ui/GameMenu.tsx) |
| `game-cheat` | Cheat commands, catalog and saved Speed up UI | [`src/game-cheat/ui/Cheats.tsx`](../../../@game/src/game-cheat/ui/Cheats.tsx) |
| `game-shell` | Board leaves and gameplay overlay composition | [`src/game-shell/ui/GameShell.tsx`](../../../@game/src/game-shell/ui/GameShell.tsx) |

## Authored source and artifacts

| Domain | Role | First read |
| --- | --- | --- |
| `game-value` | Foundational immutable identity, text, quantity and time schemas | [`src/game-value/schema/IdSchema.ts`](../../../@game/src/game-value/schema/IdSchema.ts) |
| `game-config` | Completed authored aggregate and loaded-config capability | [`src/game-config/README.md`](../../../@game/src/game-config/README.md) |
| `game-config-source` | Portable project layout, source schemas and discovery | [`src/game-config-source/schema/ProjectSchema.ts`](../../../@studio/src/game-config-source/schema/ProjectSchema.ts) |
| `game-config-resource` | Typed visual/Music/SFX source descriptors, discovery, bounded admission and usage | [`src/game-config-resource/schema/ResourceSchema.ts`](../../../@studio/src/game-config-resource/schema/ResourceSchema.ts) |
| `game-config-diagnostic` | Provenance-aware validation diagnostics | [`GameDiagnosticsSchema`](../../../@game/src/game-config-diagnostic/schema/GameDiagnosticsSchema.ts) |
| `game-config-validation` | Completed-config semantic validation | [`validatePreparedGameConfigFx`](../../../@game/src/game-config-validation/fx/validatePreparedGameConfigFx.ts) |
| `game-config-compiler` | Complete-project admission and blocking gate | [`src/game-config-compiler/fx/compileGameDirectoryFx.ts`](../../../@studio/src/game-config-compiler/fx/compileGameDirectoryFx.ts) |
| `application-version` | Serakki application version, writer provenance and major-only admission | [`SerakkiAppVersion`](../../../@game/src/application-version/constant/SerakkiAppVersion.ts), [`readSerakkiVersionIncompatibilityFn`](../../../@game/src/application-version/fn/readSerakkiVersionIncompatibilityFn.ts) |
| `game-version` | Project-owned gameplay compatibility | [`src/game-version/schema/VersionSchema.ts`](../../../@game/src/game-version/schema/VersionSchema.ts) |
| `filesystem-write` | Shared Node-only lock, path validation and file writes | [`src/filesystem-write/fx/createFilesystemWriteFx.ts`](../../../@game/src/filesystem-write/fx/createFilesystemWriteFx.ts) |
| `game-build` | Compiled pack, flat media output and incremental file publication | [`src/game-build/fx/buildGameDirectoryFx.ts`](../../../@studio/src/game-build/fx/buildGameDirectoryFx.ts) |
| Studio `pack-translation` | English-source content exchange, full-language replacement and source-validated patches | [`exportPackTranslationsFn`](../../../@studio/src/pack-translation/fn/exportPackTranslationsFn.ts), [`importPackTranslationsFn`](../../../@studio/src/pack-translation/fn/importPackTranslationsFn.ts) |
| Game `pack-translation` | Portable content dictionaries and prepared UID/field presentation indexes | [`PackTranslationsSchema`](../../../@game/src/pack-translation/schema/PackTranslationsSchema.ts), [`createPackTranslationIndexFn`](../../../@game/src/pack-translation/fn/createPackTranslationIndexFn.ts) |
| `game-pack` | Shared compiled configuration schema and semantic admission without delivery locations | [`src/game-pack/schema/GamePackSchema.ts`](../../../@game/src/game-pack/schema/GamePackSchema.ts) |
| `game-directory` | Compiled pack admission, lazy flat media inventory and artifact verification | [`src/game-directory/fx/readGameDirectoryFx.ts`](../../../@game/src/game-directory/fx/readGameDirectoryFx.ts) |
| `game-catalog` | Prepared bundle publication, HTTP catalog, backend directory admission and client resource lifetime | [`src/game-catalog/README.md`](../../../@game/src/game-catalog/README.md) |
| `game-selector` | Player catalog of bundled and registered games | [`src/game-selector/ui/YourGamesList.tsx`](../../../@game/src/game-selector/ui/YourGamesList.tsx) |
| `serakki-cli` | Standalone product CLI, replay, diagnostic slicing and Node root; consumes Game domains | [`CLI module`](../../../@cli/README.md), [`src/serakki.ts`](../../../@cli/src/serakki.ts) |

[`CONFIG.md`](../engine/config.md) owns portable authoring semantics. [`VERSION.md`](version.md) owns compatibility and external envelopes.

## Studio and analysis

| Domain | Role | First read |
| --- | --- | --- |
| `project-sql` | Disposable revision-scoped SQLite WASM configuration analytics, Node workers and SQL discovery | [`src/project-sql/README.md`](../../../@studio/src/project-sql/README.md) |
| `space` | Named room definitions with geometry, initial contents and Atmosphere, exact global/Item-owned instances, admission, reset and recursive lifetime | [`SpaceSchema`](../../../@game/src/space/schema/SpaceSchema.ts), [`WorldRead::find_address`](../../../@engine/src/world/service/world.hpp) |
| `atmosphere` / `atmosphere-authoring` | Reusable environments, per-Space transitions and their Studio workspace; Space definitions own default assignment | [`AtmosphereSchema`](../../../@game/src/atmosphere/schema/AtmosphereSchema.ts), [`StudioAtmospheres`](../../../@studio/src/atmosphere-authoring/ui/StudioAtmospheres.tsx), [CONFIG.md](../engine/config.md#authoring-semantics) |
| `counter-authoring` | Primary Counter catalogue, per-UID revision-pinned Edit/Delete and saved detail with shared Graph usage | [`StudioCounters`](../../../@studio/src/counter-authoring/ui/StudioCounters.tsx), [`useStudioCounterFormController`](../../../@studio/src/counter-authoring/ui/useStudioCounterFormController.ts), [CONFIG.md](../engine/config.md#item-counters) |
| `board-authoring` | Shared Board preview, Item move/brush tools and playable-mask strokes | [`src/board-authoring/ui/BoardGrid.tsx`](../../../@studio/src/board-authoring/ui/BoardGrid.tsx) |
| `space-authoring` | Studio Spaces catalogue, UID routes and revision-pinned Space drafts | [`src/space-authoring/ui/Spaces.tsx`](../../../@studio/src/space-authoring/ui/Spaces.tsx) |
| `browser` | Browser directory-picker availability and user-selected writable directory | [`useDirectoryPicker`](../../../@studio/src/browser/ui/useDirectoryPicker.ts) |
| `project-authoring` | Canonical in-memory project repository, snapshot autosave, catalog workflows and shared source Export | [`src/project-authoring/service/ProjectRepository.ts`](../../../@studio/src/project-authoring/service/ProjectRepository.ts) |
| `snapshot-persistence` | JSON serialization and confirmed write to one explicit target | [`src/snapshot-persistence/fx/persistSnapshotFx.ts`](../../../@game/src/snapshot-persistence/fx/persistSnapshotFx.ts) |
| `authoring-session` | Mounted project projection, replacement, draft lifetime/freshness, unsaved guard and shared Studio lifetime composition | [`src/authoring-session/ui/useStudioProject.ts`](../../../@studio/src/authoring-session/ui/useStudioProject.ts) |
| `studio-entry` | Shared native Studio route options, lazy views and memory host assembly | [`src/studio-entry/route/createStudioProjectRoute.ts`](../../../@studio/src/studio-entry/route/createStudioProjectRoute.ts) |
| `authoring-shell` | Host-directed guarded Studio shell and navigation | [`src/authoring-shell/ui/StudioShell.tsx`](../../../@studio/src/authoring-shell/ui/StudioShell.tsx) |
| `authoring-form` | Shared form registry and reference controls | [`src/authoring-form/ui/StudioForm.tsx`](../../../@studio/src/authoring-form/ui/StudioForm.tsx) |
| `studio-control` | Reusable Studio fields, sections, selection and search | [`src/studio-control/ui/StudioFormSection.tsx`](../../../@studio/src/studio-control/ui/StudioFormSection.tsx) |
| `artwork-authoring` | Artwork catalog, square-AVIF validation, edit/import/delete and UI | [`src/artwork-authoring/ui/StudioArtworkManager.tsx`](../../../@studio/src/artwork-authoring/ui/StudioArtworkManager.tsx) |
| `cursor-authoring` | Pointer, hover, pan, drop-feedback and edge-navigation cursor tile catalog, routed Artwork/hotspot Edit form and Delete unbinding; shared project save and navigation | [`src/cursor-authoring/ui/StudioCursors.tsx`](../../../@studio/src/cursor-authoring/ui/StudioCursors.tsx) |
| `image-authoring` | Native-aspect AVIF gallery, import, Overview/Usage/Notes/Delete detail, one title-and-AVIF Edit, and guarded deletion; Project selects image roles | [`src/image-authoring/ui/StudioImageManager.tsx`](../../../@studio/src/image-authoring/ui/StudioImageManager.tsx) |
| `audio-authoring` | Studio-only Music/SFX names and details, library import, lazy preview and native decoding admission | [`src/audio-authoring/ui/StudioAudioResourceManager.tsx`](../../../@studio/src/audio-authoring/ui/StudioAudioResourceManager.tsx) |
| `audio-processing` | Scoped browser Effect RPC worker, default silent-edge trim and libopus Ogg encoding | [`src/audio-processing/README.md`](../../../@studio/src/audio-processing/README.md) |
| `music-authoring` | Music media library and saved playlist/default-selection drafts over shared audio rows | [`StudioMusicManager`](../../../@studio/src/music-authoring/ui/StudioMusicManager.tsx), [`StudioPlaylists`](../../../@studio/src/music-authoring/ui/StudioPlaylists.tsx), [`StudioPlaylistForm`](../../../@studio/src/music-authoring/ui/StudioPlaylistForm.tsx) |
| `sfx-authoring` | Sound-effects library and event assignment over shared audio authoring | [`src/sfx-authoring/ui/StudioSfxManager.tsx`](../../../@studio/src/sfx-authoring/ui/StudioSfxManager.tsx) |
| `worker-rpc` | Studio preparation batches and browser worker/Blob lifetime shared by image and audio processing | [`src/worker-rpc/fx/withWorkerRpcFx.ts`](../../../@studio/src/worker-rpc/fx/withWorkerRpcFx.ts), [`src/worker-rpc/fx/createBrowserWorkerHostFx.ts`](../../../@studio/src/worker-rpc/fx/createBrowserWorkerHostFx.ts) |
| `image-processing` | Studio-owned jSquash codecs and Material baking, two-worker Effect RPC scopes and hard cancellation for Node and browser | [`ImageProcessing`](../../../@studio/src/image-processing/service/ImageProcessing.ts), [`worker lifecycle`](../../../@studio/src/image-processing/fx/withImageProcessingFx.ts) |
| `resource-authoring` | Shared typed Resource import orchestration | [`src/resource-authoring/fx/importStudioResourcesFx.ts`](../../../@studio/src/resource-authoring/fx/importStudioResourcesFx.ts) |
| `project-resource` | Host-selected versioned resource URL sessions and consumer leases | [`src/project-resource/service/ProjectResourceUrls.ts`](../../../@studio/src/project-resource/service/ProjectResourceUrls.ts) |
| `item-authoring` | Item forms, delete/rename policy and UI | [`src/item-authoring/ui/Detail.tsx`](../../../@studio/src/item-authoring/ui/Detail.tsx) |
| `studio-board` | Live Studio Board Game and its routed lifecycle | [`src/studio-board/fx/createStudioBoardGameResourceFx.ts`](../../../@studio/src/studio-board/fx/createStudioBoardGameResourceFx.ts) |
| `studio-build` | Build descriptor, command identity, publication and UI | [`src/studio-build/service/StudioBuildRepository.ts`](../../../@studio/src/studio-build/service/StudioBuildRepository.ts) |
| `project-note` | Ordered portable project Notes | [`src/project-note/schema/NoteFileSchema.ts`](../../../@studio/src/project-note/schema/NoteFileSchema.ts) |
| `authoring-mcp` | MCP schemas, HTTP/tools lifecycle and Studio presentation | [`src/authoring-mcp/fx/createScopedStudioMcpOwnershipFx.ts`](../../../@studio/src/authoring-mcp/fx/createScopedStudioMcpOwnershipFx.ts) |
| `studio-command` | Current-project command admission, Board execution and CLI/MCP directing | [`local map`](../../../@studio/src/studio-command/README.md), [`command contract`](../../../@studio/src/studio-command/schema/BoardCommandSchema.ts) |
| `item-chain` | Authored consequence presentation in Item detail | [`src/item-chain/ui/ItemChain.tsx`](../../../@studio/src/item-chain/ui/ItemChain.tsx), [`src/graph/fn/readItemChainQueryFn.ts`](../../../@studio/src/graph/fn/readItemChainQueryFn.ts) |
| `graph` | Authored relationships, snapshot-local adjacency indexes and shared bounded queries | [`src/graph/README.md`](../../../@studio/src/graph/README.md) |

The filesystem Project Repository and HTTP/SSE composition are mapped in [`electron/main/studio-project/README.md`](../../../@studio/main/studio-project/README.md).

## Application and platform

| Domain | Role | First read |
| --- | --- | --- |
| `application-data` | App-owned independent data roots: Game ~/.serakki, Studio ~/.serakki-studio | [`src/application-data/fn/createSerakkiUserDataPathsFn.ts`](../../../@game/src/application-data/fn/createSerakkiUserDataPathsFn.ts) |
| `serakki-utils` | Repository-only Effect CLI for version stamping | [`local map`](../../../tools/src/serakki-utils/README.md), [`CLI entrypoint`](../../../tools/src/serakki-utils/serakki-utils.ts) |
| `benchmark` | Repository-only native engine measurements and synthetic workloads | [`tool/benchmark`](../../../tool/benchmark/README.md) |
| `application-build` | Immutable application edition and window title | [`SerakkiBuild`](../../../@game/src/application-build/constant/SerakkiBuild.ts), [`SerakkiBuildSchema`](../../../@game/src/application-build/schema/SerakkiBuildSchema.ts), [`SerakkiWindowTitle`](../../../@game/src/application-build/constant/SerakkiWindowTitle.ts) |
| `serakki-brand` | Immutable Serakki identity and palette; Web owns public document typography and responsive roles | [`serakkiIdentity`](../../../@game/src/serakki-brand/constant/serakkiIdentity.ts), [`palette.css`](../../../@game/src/serakki-brand/style/palette.css) |
| `game-pack` | Compiled game pack manifest and shared admission for desktop and static examples | [`GamePackSchema`](../../../@game/src/game-pack/schema/GamePackSchema.ts), [`admitGamePackFx`](../../../@game/src/game-pack/fx/admitGamePackFx.ts) |
| `site-home` | Public landing content, composition and isolated demo frames; pack projection stays outside production | [`src/site-home/README.md`](../../../@web/src/site-home/README.md), [`build/site.ts`](../../../@web/build/site.ts) |
| `application-diagnostics` | Diagnostic file layout and rotation limits, failure extraction, bounded formatting and transport | [`DiagnosticLogFiles`](../../../@game/src/application-diagnostics/constant/DiagnosticLogFiles.ts), [`formatApplicationDiagnosticTextFn`](../../../@game/src/application-diagnostics/fn/formatApplicationDiagnosticTextFn.ts) |
| `application-runtime` | Renderer ManagedRuntime, Atom bridge and native lifecycle | [`src/application-runtime/service/RendererRuntime.ts`](../../../@game/src/application-runtime/service/RendererRuntime.ts) |
| `platform-identity` | Optional descriptive storefront identity; native SDK lifetime stays in Electron, website demos have no provider; no account, entitlement or save authority | [`PlatformIdentity`](../../../@game/src/platform-identity/service/PlatformIdentity.ts), [`native Steam owner`](../../../@game/main/createSteamPlatformFx.ts) |
| `platform-overlay` | Optional real storefront overlay availability and friends/store/community commands; native activation uses existing Game Menu pause, no engine/account authority | [`PlatformOverlay`](../../../@game/src/platform-overlay/service/PlatformOverlay.ts), [`native Steam owner`](../../../@game/main/createSteamPlatformFx.ts), [`Metal surface`](../../../@game/main/attachSteamOverlaySurfaceFx.ts) |
| `application-settings` | App-owned preferences snapshots and Settings; shared presentation capability contracts | [Game preferences](../../../@game/src/application-settings/fx/createPreferencesFx.ts), [Studio preferences](../../../@studio/src/application-settings/fx/createPreferencesFx.ts) |
| `application-shell` | Root route context, fatal surface and product transitions | [`RootContext`](../../../@game/src/application-shell/context/RootContext.ts), [`createDocumentRouteSessionFx`](../../../@game/src/application-shell/fx/createDocumentRouteSessionFx.ts), [`src/application-shell/fx/createSerakkiRouterFx.tsx`](../../../@game/src/application-shell/fx/createSerakkiRouterFx.tsx) |
| `renderer-bootstrap` | Document-scoped native/demo admission and ordered native startup | [`src/renderer-bootstrap/fx/bootstrapRendererFx.ts`](../../../@game/src/renderer-bootstrap/fx/bootstrapRendererFx.ts) |
| `game-language` | Bundled player UI text and the selected Game language; Studio UI and pack content dictionaries have separate owners | [`GameLanguageAtom`](../../../@game/src/game-language/atom/GameLanguageAtom.ts), [`useGameTranslation`](../../../@game/src/game-language/ui/useGameTranslation.ts) |
| `game-onboarding` | Shared pre-session tutorial, isolated practice Boards and each Serapack's authored letter | [`src/game-onboarding/README.md`](../../../@game/src/game-onboarding/README.md) |
| `launcher` | Session startup, Hero/About resources and shell surfaces | [`src/launcher/ui/LauncherScene.tsx`](../../../@game/src/launcher/ui/LauncherScene.tsx) |
| `window-mode` | Saved window-mode preference and native synchronization | [`src/window-mode/fx/bootstrapWindowModeSyncFx.ts`](../../../@game/src/window-mode/fx/bootstrapWindowModeSyncFx.ts) |
| `fuzzy-search` | App-wide exact-first Fuse search over explicit domain terms | [`src/fuzzy-search/fn/createFuzzySearchFn.ts`](../../../@game/src/fuzzy-search/fn/createFuzzySearchFn.ts) |
| `ui` | Each app owns its basic presentation and styles; exact gameplay reuse remains with Game | [`src/ui/ui`](../../../@game/src/ui/ui) |
| `application-backend` | Native Start admission and connected-client generations | [`localApplicationMiddleware`](../../../@game/src/application-backend/middleware/localApplicationMiddleware.ts), [`LocalLayer`](../../../@game/src/application-backend/layer/LocalLayer.ts) |
| `backend-connection` | Native HTTP connection and scoped EventSource | [`src/backend-connection/fx/createBackendConnectionFx.ts`](../../../@game/src/backend-connection/fx/createBackendConnectionFx.ts) |
| `resource-delivery` | Native Request/Response streaming for admitted Game and versioned Studio media | [`serveResourceFx`](../../../@game/src/resource-delivery/fx/serveResourceFx.ts), [`handleGameMediaFn`](../../../@game/src/resource-delivery/handler/handleGameMediaFn.ts), [`handleStudioMediaFn`](../../../@studio/src/resource-delivery/handler/handleStudioMediaFn.ts) |
| `tss` | Documented TanStack Router/Start API gaps and missing public types | [`src/tss/README.md`](../../../@studio/src/tss/README.md) |
| `@routes` | Route registration, loaders, actions and leaf composition | [`src/@routes`](../../../@web/src/@routes) |
| `electron/contract` | Pure typed renderer/main transport seam | [`electron/contract/SerakkiElectronApi.ts`](../../../@game/contract/SerakkiElectronApi.ts) |
| `electron/main` | Native window, local backend composition and privileged IPC authority | [`electron/main/electronMainFx.ts`](../../../@game/main/electronMainFx.ts) |
| `electron/preload` | Transport-only context bridge | [`electron/preload/index.ts`](../../../@game/preload/index.ts) |
| `electron/main/security` | Trusted URL, frame and renderer admission | [`electron/main/security`](../../../@game/main/security) |
| `project/serakki` | Bundled portable game project | [`project/serakki`](../../../project/serakki) |
| `test` | Focused regression proofs mirroring production owners | [`test`](../../../@game/test) |

Game and Studio each own their shell, Electron bridge, launcher, settings UI and tests. Studio may import Game production owners; Game source never imports Studio. Web and CLI may consume both. Build-only CLI invocation does not invert the production dependency.
