# Game Config map

This map separates authored values, portable source, diagnostics, semantic validation, resources and compilation. [`CONFIG.md`](../../../wiki/_internal/engine/config.md) owns the project format and author-facing semantics; this README answers where to start in code.

## Owners

| Domain | Owns | Public entrypoints |
| --- | --- | --- |
| `game-value` | Foundational immutable identity, required text, quantity and whole-millisecond time schemas | [`../game-value/schema/IdSchema.ts`](../game-value/schema/IdSchema.ts), [`../game-value/schema/TimeSchema.ts`](../game-value/schema/TimeSchema.ts) |
| `game-config` | Completed authored aggregate and loaded-config capability | [`schema/GameConfigSchema.ts`](schema/GameConfigSchema.ts), [`context/GameConfigFx.ts`](context/GameConfigFx.ts) |
| `group` | Stable project Group identities and names; membership stays on Item definitions | [`../group/schema/GroupSchema.ts`](../group/schema/GroupSchema.ts) |
| `artwork-material` | Reusable authored surface and exact Material lookup; all map references are Artwork | [`../artwork-material/schema/MaterialSchema.ts`](../artwork-material/schema/MaterialSchema.ts), [`../artwork-material/fn/readArtworkMaterialFn.ts`](../artwork-material/fn/readArtworkMaterialFn.ts) |
| `space` | Named Space definitions with immutable UID, enclosing dimensions, disabled-cell mask, starting Items and Atmosphere; operations determine instance ownership | [`../space/schema/SpaceSchema.ts`](../space/schema/SpaceSchema.ts), [`../space/schema/SpaceLayoutSchema.ts`](../space/schema/SpaceLayoutSchema.ts) |
| `sfx-event` | Exact assignable SFX vocabulary across committed gameplay and explicit presentation interactions | [`../sfx-event/schema/SfxEventEnumSchema.ts`](../sfx-event/schema/SfxEventEnumSchema.ts) |
| `game-config-source` | Portable filenames, source schemas, discovery and parsing | [`../game-config-source/schema/ProjectSchema.ts`](../../../@studio/src/game-config-source/schema/ProjectSchema.ts), [`../game-config-source/fx/collectSourceFilesFx.ts`](../../../@studio/src/game-config-source/fx/collectSourceFilesFx.ts) |
| `game-config-resource` | Typed source descriptors, usage, metadata, discovery, square Artwork checks, lossless AVIF preparation, Ogg/Opus header admission and explicit visual pack optimization | [`../game-config-resource/schema/ResourceSchema.ts`](../../../@studio/src/game-config-resource/schema/ResourceSchema.ts), [`../game-config-resource/fn/hasOggOpusHeadersFn.ts`](../../../@studio/src/game-config-resource/fn/hasOggOpusHeadersFn.ts), [`../game-config-resource/fx/optimizeVisualResourceFx.ts`](../../../@studio/src/game-config-resource/fx/optimizeVisualResourceFx.ts) |
| `game-config-diagnostic` | Provenance-aware validation vocabulary and presentation | [`GameDiagnosticsSchema`](../game-config-diagnostic/schema/GameDiagnosticsSchema.ts), [`readGameDiagnosticPresentationFn`](../../../@studio/src/game-config-diagnostic/fn/readGameDiagnosticPresentationFn.ts) |
| `game-config-validation` | Completed-config semantic validation and blocking diagnostics | [`validatePreparedGameConfigFx`](../game-config-validation/fx/validatePreparedGameConfigFx.ts) (prepared snapshot) |
| `game-config-compiler` | Complete snapshot admission, validation orchestration and compilation result | [`../game-config-compiler/fx/compileGameDirectoryFx.ts`](../../../@studio/src/game-config-compiler/fx/compileGameDirectoryFx.ts) |

Game Config owns metadata and resource roles. Its start settings select the initial time and global Spaces. The initial Board layout belongs to each Space definition. Portable projects and compiled packs each carry their own media inventory.

Studio Build and CLI compile private authoring sources through this pipeline. [`buildGameDirectoryFx`](../../../@studio/src/game-build/fx/buildGameDirectoryFx.ts) writes a flat pack.json plus media. [`readGameDirectoryFx`](../game-directory/fx/readGameDirectoryFx.ts) reads only that compiled pack; [`admitGamePackFx`](../game-pack/fx/admitGamePackFx.ts) reuses semantic and typed-reference validation without source discovery or compilation. Game never opens a Studio project. The [CLI schema command](../../../@cli/src/serakki-cli/command/SchemaCommand.ts) owns JSON Schema publication from the same Studio project schema.

## Dependency shape

The foundational schema direction is explicit:

- `game-value` imports only Zod. It owns scalar meaning, not an aggregate, role, lifecycle or behavior.
- Config, Item, Location, Production, queries and other authored contracts may compose those exact scalars directly.
- `game-config → item-definition + artwork-material + game-start + space + group + game-value + item-location + sfx-event` because `GameConfigSchema` is the completed authored aggregate, `MetaSchema` stores the default dimensions for new Space definitions, and SFX assignments use the exact shared event vocabulary.
- `item-definition → production-line + production + outcome + item-schedule + item-apply-receive + game-value` because Item capabilities embed those authored contracts.
- Production behavior reads Item definitions, so that domain-level pair still crosses schema composition in one direction and behavior in the other.

Do not put an aggregate schema or a domain policy into `game-value` to flatten another graph edge. A reusable scalar belongs there only when its validation meaning is identical across owners.

Behavior starts outside the core schemas:

- Validation executes exact Item, location, production and start policies.
- Compiler executes source/resource reads and validation.
- Runtime and authoring consumers parse or provide completed Game Config values.

Always name the layer in architecture prose. “Validation calls input eligibility” is useful; “Game Config depends on Production” is too coarse.

## Canonical flow

```text
project.json + typed visual/Music resource bodies
→ strict complete snapshot parsing with project.json provenance
→ config admission
→ GameConfigSchema parse
→ semantic and typed resource validation
→ blocking-diagnostic gate
→ completed Game Config
→ copy prepared visual pack bodies and selected audio, or lazy original Studio preview
```

Studio, validation, CLI and Build must not create variants of source compilation. Compiled Game admission does not rerun source discovery. Admission failures retain diagnostics with exact snapshot provenance.

## Prepared catalog boundary

[`GameConfigSchema`](schema/GameConfigSchema.ts) owns authored JSON. [`CompiledGameConfigSchema`](schema/CompiledGameConfigSchema.ts) owns built and engine-bound values: every Space additionally requires its static `topology`. Both use an `items` record on the wire. [`GameConfig`](type/GameConfig.ts) exposes only `itemById: ReadonlyMap` for definition lookup and prepared Spaces with explicit topology. Catalog keys are definition UIDs, never runtime instance IDs.

[`prepareGameConfigFn`](fn/prepareGameConfigFn.ts) detaches one admitted snapshot and builds its catalog. Its authored call prepares topology once through [`compileGameConfigFn`](fn/compileGameConfigFn.ts); its explicit `"compiled"` call preserves already admitted tables without recompiling them. Session startup and save hydration share the prepared snapshot. The native [Catalog](../../../@engine/src/catalog/service/catalog.hpp) owns definition lookup; missing definitions remain an explicit admission or command failure.

[`normalizeGameConfigFn`](fn/normalizeGameConfigFn.ts) detaches authored or compiled Config and orders object fields lexically without locale dependence. Arrays and UID catalog order stay unchanged. [`serializeGameConfigFn`](fn/serializeGameConfigFn.ts) removes generated topology for authored writes; [`serializeCompiledGameConfigFn`](fn/serializeCompiledGameConfigFn.ts) preserves it for engine transport. [`encodeGameConfigJsonFn`](../../../@studio/src/game-config/fn/encodeGameConfigJsonFn.ts) retains the authored JSON contract. Build and Build Save as normalize their final compiled parse. No Item record mirror survives alongside the map. Definitions belong to the immutable snapshot, not a mutable form; readonly ownership does not imply a JavaScript deep freeze.

[`compileSpaceTopologyFn`](../space/fn/compileSpaceTopologyFn.ts) produces playable membership, borrowed row-major cell positions and neighbor spans indexed by rectangular cell ordinal. `offsets[cell]..offsets[cell + 1]` are edge ordinals into flat triples `edges[3 * ordinal + {0,1,2}]`: destination and two orthogonal corner cells. Cardinal edges use `65535` for both corners; admitted 64×64 geometry uses only `0..4095` cell indices. Compiled admission checks exact geometry and ordering once. Renderer consumers borrow these prepared tables. The native [Catalog](../../../@engine/src/catalog/service/catalog.hpp) independently derives enabled rows from the same dimensions and mask; [Movement](../../../@engine/src/movement/service/movement.hpp) computes routes from that geometry and live occupancy through [RouteRead](../../../@engine/src/world/service/route_read.hpp). [`readSpaceCellsFn`](../space/fn/readSpaceCellsFn.ts) borrows the prepared list. Raw [`isSpaceCellFn`](../space/fn/isSpaceCellFn.ts) remains the authored geometry guard used before preparation. These tables contain no occupancy, selected target, path, predicate result or invalidation policy.

Callers prepare canonical config with [`prepareGameConfigFn`](fn/prepareGameConfigFn.ts) and provenance with [`prepareGameSourceProvenanceFn`](../game-config-diagnostic/fn/prepareGameSourceProvenanceFn.ts), then delegate semantic rules to [`validatePreparedGameConfigFx`](../game-config-validation/fx/validatePreparedGameConfigFx.ts). [`admitGamePackFx`](../game-pack/fx/admitGamePackFx.ts) gates writer compatibility first, prepares Config and provenance once per execution, and shares those exact snapshots across semantic and resource validation. Pack admission retains no cache and prepares input during its Effect.

[`compileGameSourceFx`](../../../@studio/src/game-config-compiler/fx/compileGameSourceFx.ts) reads one complete config and assigns its snapshot path to field and Item provenance. After canonical parsing it prepares Config and provenance once for semantic and optional resource checks; its returned Config and provenance stay canonical.

[`readProjectValidationFx`](../../../@studio/src/authoring-mcp/fx/readProjectValidationFx.ts) borrows the already admitted project Config and prepares provenance once for both checks. No Config DTO crosses this report boundary, and validation does not mutate the borrowed snapshot. The prepared runtime catalog preserves canonical Game Config and State value shapes.

[`validateConfigReferencesFn`](../game-config-validation/fn/validateConfigReferencesFn.ts) shares a call-local ordered Item population for Condition and Outcome checks and a group-name Set for selector validation. Counter references resolve against the project UID/name catalogue, including dormant Conditions and inherited runtime capabilities. Call-local scratch lookups never survive validation; new authoring candidates recompute references without changing diagnostic order or exact paths.

## Important invariants

- `game-config` owns values only; it imports no source, validation, compiler, Studio, renderer, route or Electron behavior.
- Completed config contains no application target. [`SerakkiBuildSchema`](../application-build/schema/SerakkiBuildSchema.ts) owns immutable application mode independently of game data; native pack admission does not compare editions.
- `game-value` owns only reusable scalar schemas and imports no Serakki domain.
- Source reads only `project.json` and the body paths declared by its typed resource inventory. Arbitrary recursive JSON is not game source.
- Required `materials` retains one array of unique surface definitions in source, compiled and prepared config. Item `artwork.materialUid` supplies the fallback; ordered `artwork.alternatives` select complete Materials through Item-local Conditions for exact live subjects; each assigned Material map references Artwork. Semantic validation guards Item-to-Material identity, and resource usage guards every assigned map and deletion, including unused authored Materials. Emission and derived bloom belong to Materials and do not contribute Engine light. Production icons and cursors remain direct Artwork references. No Material-to-Artwork ID fallback exists.
- Required `atmospheres` contains strict UID/title/lighting definitions. Every Space has a required validated `atmosphereUid`. Studio and MCP share repository deletion guards. Graph preserves exact Space, Outcome and Atmosphere Rule references, including optional daily phases. The [pure Atmosphere projection](../atmosphere/fn/readAtmosphereLightingFn.ts) samples the authored appearance at the shared world time. The active definition of each exact runtime instance selects the environment, including Inventory rooms. Runtime Atmosphere overrides belong to that exact instance. See [CONFIG.md](../../../wiki/_internal/engine/config.md) for authored units and [Game Scene](../game-scene/README.md) for GPU composition and lifetime.
- The required `cursors` section owns optional cursor overrides; an empty section selects application-owned defaults outside the pack. `CursorSchema` pairs an ordinary square Artwork with image-relative hotspot percentages. Compiler provenance, validation, usage, guarded deletion and Build preserve that exact reference. [`StudioCursors`](../../../@studio/src/cursor-authoring/ui/StudioCursors.tsx) owns the separate primary authoring workspace, not the Project form; its draft writes only cursor settings over the admitted current project snapshot.
- The snapshot inventory owns exact resource UID, semantic type and title; bodies remain under `artwork/`, `image/`, `music/`, or `sfx/`. The completed config owns playlists keyed by immutable UID, their optional default reference, and the mapping from exact SFX events to resources; those events comprise committed gameplay plus explicit presentation interactions without converting UI lifecycle into gameplay history. Validation resolves every assigned ID against the SFX semantic type. Directory Build includes playlist-selected Music and every SFX source. Artwork and Image sources are AVIF. CLI and Studio import converts image inputs, checks only square Artwork dimensions and preserves AVIF filenames without decoding their bodies; byte, pixel, maximum-dimension, codec, depth and page-count admission checks are absent. Audio admission retains its own rules. Each visual original has a required `.pack.avif` sibling, initially identical. Import attempts optimization after source acceptance; standalone Optimize reads the original and overwrites the pack using the same oversized-Artwork 512px policy, preserving small Artwork and Image bytes. Build copies packs without conversion or fallback. Artwork/Image Overview shows both bodies and offers Optimize beside the pack; authors check the result. No durable source/pack association, policy invalidation or crash recovery is promised. Runtime pack size/version metadata never enters the portable inventory. Config validation never decodes or stages media. Every new manual audio import trims silent edges; canonical Ogg/Opus bytes are preserved when no trim is needed. Audio Build keeps stored bytes unchanged.
- [`schema/MusicPlaylistTracksSchema.ts`](schema/MusicPlaylistTracksSchema.ts) owns unique exact Music references in [`schema/MusicPlaylistSchema.ts`](schema/MusicPlaylistSchema.ts). Playlist values retain title and tracks; record keys own identity. Optional `music.defaultPlaylistUid` selects one existing playlist only for new games and initial package playback. Resource usage walks every track with its exact playlist path, driving typed validation and packaging. Playlist Outcomes require a playlist UID; empty playlists play silence. Reference validation and authoring deletion guards protect Outcome and default references. Runtime owns the active save-backed selection, with absence meaning silence; restore never falls back to the default. The audio mixer observes committed changes.
- Audio preparation belongs to [`audio-authoring`](../../../@studio/src/audio-authoring/fx/prepareStudioAudioFilesFx.ts) for native renderer decoding and [`audio-processing`](../../../@studio/src/audio-processing/README.md) for scoped Effect RPC worker trimming/libopus encoding. Conversion precedes upload in web and Electron. Native file admission only validates prepared Ogg/Opus headers; CLI imports are visual only. Accepted repository writes retain their settlement lifetime.
- Optional `translations` is a portable value owned by Game `pack-translation`; source schemas, snapshot provenance and compiler admission carry it into the same compiled config. English fields and gameplay identities remain canonical. Studio owns exchange schemas, import/export and partial patches; Game owns runtime reading and prepared rendering indexes. Their contracts are described in [CONFIG.md](../../../wiki/_internal/engine/config.md#serapack-translations). No external translation source files participate in compilation.
- Introduction and Item-description Markdown image references use [`readMarkdownResourceFn`](../game-config-resource/fn/readMarkdownResourceFn.ts) and [`readMarkdownResourcesFn`](../game-config-resource/fn/readMarkdownResourcesFn.ts). English and live translated text images join the existing Usage/deletion projection, while missing decorative references do not block compiler admission. [`ResourceMarkdown`](../resource-delivery/ui/ResourceMarkdown.tsx) borrows host-selected media; [`GameMarkdown`](../game-presentation/ui/GameMarkdown.tsx) binds authored text to the exact mounted Game’s typed resource catalog and URLs; neither this text contract nor its renderer changes gameplay or saves.
- Generated JSON Schema describes the complete `ProjectSchema` authoring input with stable references and the same optional defaults as canonical parsing; it is authoring tooling, not a required project file.
- Canonical Items have one immutable `uid`; completed `items` records are keyed by it and authored references use `itemUid`. Runtime instance IDs remain separate. Snapshot admission and reference validation preserve exact Item keys and UIDs.
- Validation extends beyond Zod shape parsing and preserves source/entity provenance.
- Compilation may return a parsed config alongside blocking diagnostics. Delivery callers own the explicit [`assertGameConfigValidFx`](../../../@studio/src/game-config-compiler/fx/assertGameConfigValidFx.ts) gate before publishing output.
- Gameplay meaning belongs to [`GAME.MD`](../../../wiki/_internal/engine/game.md), not to source or validation convenience.

## Item-local logic authoring

[`RuleSchema`](../rule/schema/RuleSchema.ts) owns anonymous facts and one optional blocking hint; [`ConditionSchema`](../condition/schema/ConditionSchema.ts) owns the named root Rule or nested AND/OR groups. Their controlled fields participate in the owning Item's one draft and its Save/Discard lifecycle. [`CONFIG.md`](../../../wiki/_internal/engine/config.md#reusable-logic) owns the exact semantics and current authoring/runtime boundary.

Environment Rules read the shared [world time](../game-time/schema/GameTimeSchema.ts) for cyclic daily windows or a Space’s effective Atmosphere with an optional daily phase. [Condition evaluation](../../../@engine/src/condition/service/conditions.hpp) pins the reads to one Runtime and validates the required context before selecting a blocking hint. To require an active lamp, use ordinary Item/Group query Rules with explicit reach and an authored lit Item state. Numeric incident light is not a gameplay fact; source color, intensity and radius remain visual capabilities.

Game Config owns the Group and Counter UID/name catalogues; Group membership is stored only as Group UIDs on Item definitions, while empty catalogue Groups remain valid. Global Group drafts atomically edit affected Item memberships; Item drafts edit only their own memberships. ItemSchema owns only Initial Counter defaults alongside its Condition array and embedded rule groups. Initial Counter bounds and Production `runtimeMs` are fixed plain numbers. Runtime and State retain actual Counter sets, values and effective bounds, plus paid Jobs' captured work. Each weighted Outcome alternative may own one local available Condition. Production Lines carry their recipe and local start-only available, ongoing runWhile and presentation-only visible Conditions directly. Each Apply/Receive branch may gate the complete interaction with that participant as Self. Counter Rules and Outcomes use catalogue identities with Item, Group and Any selectors on the actual branch participant. Numeric Counter reads require complete-Condition presence before AND/OR/NOT; Has Counter remains boolean and missing changes are no-ops. Pickers read the catalogue; Item Initial Counter controls edit the current draft. Explicit Transfer Counter copies value and bounds through a successful Replace within one plan, without implicit inheritance or ordinary Self rebinding. [`validateConfigReferencesFn`](../game-config-validation/fn/validateConfigReferencesFn.ts) is the shared reference walker; [`assertConditionReferencesFx`](../../../@studio/src/project-authoring/fx/assertConditionReferencesFx.ts) applies its local logic and Line binding diagnostics at core repository writes, Item upsert and deletion candidate admission. Graph records exact authored occurrences. Line-use runtime consumes the shared Condition evaluator through optional availability; Rule hints use the Condition UID and exact English text for translation. Jobs capture the fixed duration at start. Outcome sets and individual Outcomes may reference one optional available Condition, validated at exact nested paths. Set gates run before weighted selection, leaf gates after a successful roll, with no reroll. Each Item may own an ordered Interval collection; every UID owns a period and a direct Outcome plan. All intervals repeat without inputs or Jobs, and explicit Outcomes retire their owner. Explicit Remove is an owner operation rather than a named Item reference.


## Space definition and instance boundary

`config.spaces` is the one required catalogue. Definitions have no ownership mode. Their `mask` lists excluded coordinates (`[]` is a full rectangle); canonical validation rejects duplicate/outside exclusions, a fully disabled Board and initial Items on excluded cells. `start.currentSpaceUid` selects the initial global instance; `start.initialSpaceUids` explicitly determines eager global initialization. Both global and Item-owned destinations select the same stable definition UID. Semantic validation and deletion guards follow `in-space` Rules, navigation, transport, explicit Item placement, resets and startup references with exact provenance. Project `meta.defaultSpaceSize` supplies defaults for new definitions only; it is never runtime geometry for an undefined room.

Space definitions own geometry, initial contents and Atmosphere. [SpaceSchema](../space/schema/SpaceSchema.ts) validates the complete authored Board.

The Runtime owns exact instance IDs and their active definition mapping. Reset may replace the active definition while preserving the instance identity; Graph only describes the authored references, never live instances. Save hydration restores instance state without expanding layouts again. All existing instances participate in Tick, regardless of ownership or visibility.

## Changing this island?

Likely affected:

- Generated project JSON Schema and source admission.
- Semantic validation and diagnostic variants.
- CLI validation/build, Studio Build and game-directory admission.
- Project Authoring forms and every current-format authored-data writer.
- Runtime and Graph Engine when the completed Game Config shape or semantics change.

Changing a `game-value` scalar has a wider blast radius than changing the completed aggregate. Follow every direct schema consumer, generated JSON Schema, persisted reader and external writer; the defaults below do not apply.

Usually not affected:

- Game Session disposal, Tick timing or installed Game lifecycle for a source-only change.
- Electron Studio current-tree write mechanics only when the portable body path set is unchanged.
- Three.js lifecycle and interaction when completed runtime facts are unchanged.

A portable filename, persisted schema, compatibility or provenance change crosses into [`VERSION.md`](../../../wiki/_internal/engineering/version.md) and the Studio persistence map at [`../../electron/main/studio-project/README.md`](../../../@studio/main/studio-project/README.md).

Build admission retains the original authored config for diagnostics. Native and browser Build simplify Item Conditions and Outcomes through [`optimizeGameConfigFn`](../../../@studio/src/game-config/fn/optimizeGameConfigFn.ts), then emit topology through [`compileGameConfigFn`](fn/compileGameConfigFn.ts). Portable project persistence never receives this compiled projection.
