# Game Config authoring contract

The map of the authored game contract: the completed Config aggregate, cross-schema rules, identity and references, canonical validation and the compile pipeline.

- Zod schemas own field shapes, defaults, bounds and single-field meaning through `.describe()` / `.meta({ description })`. Read the linked schema; this document holds only rules a single schema cannot express.
- [game.md](game.md) owns runtime gameplay behavior; [presentation.md](presentation.md) owns player presentation; [studio-project](../domains/studio-project.md) owns the portable project directory, Studio repository, Build, Export and Save as; [version.md](../engineering/version.md) owns compatibility, writer admission and the playable directory.

## Owners

| Domain | Owns | Public entrypoints |
| --- | --- | --- |
| `game-value` | Foundational immutable identity, required text, quantity and whole-millisecond time schemas | [`IdSchema`](../../@game/src/game-value/schema/IdSchema.ts), [`TimeSchema`](../../@game/src/game-value/schema/TimeSchema.ts) |
| `game-config` | Completed authored aggregate and its prepared form | [`GameConfigSchema`](../../@game/src/game-config/schema/GameConfigSchema.ts), [`prepareGameConfigFn`](../../@game/src/game-config/fn/prepareGameConfigFn.ts) |
| `item-definition` | Item vocabulary, quantities, selectors and Artwork/lighting capabilities | [`ItemSchema`](../../@game/src/item-definition/schema/ItemSchema.ts), [`SelectorSchema`](../../@game/src/item-definition/schema/SelectorSchema.ts) |
| `outcome` | Outcome operations and the shared sequence/roll/weighted-set plan forms | [`OutcomeSchema`](../../@game/src/outcome/schema/OutcomeSchema.ts), [`OutcomePlanSchema`](../../@game/src/outcome/schema/OutcomePlanSchema.ts) |
| `group` | Project Group identities and names; membership stays on Item definitions | [`GroupSchema`](../../@game/src/group/schema/GroupSchema.ts) |
| `artwork-material` | Reusable authored surface; all map references are Artwork | [`MaterialSchema`](../../@game/src/artwork-material/schema/MaterialSchema.ts) |
| `atmosphere` | Reusable environments, timelines and Background | [`AtmosphereSchema`](../../@game/src/atmosphere/schema/AtmosphereSchema.ts) |
| `space` | Space definitions: UID, dimensions, disabled-cell mask, initial Items, Atmosphere | [`SpaceSchema`](../../@game/src/space/schema/SpaceSchema.ts), [`SpaceLayoutSchema`](../../@game/src/space/schema/SpaceLayoutSchema.ts) |
| `sfx-event` | Assignable SFX vocabulary across committed gameplay and explicit presentation interactions | [`SfxEventEnumSchema`](../../@game/src/sfx-event/schema/SfxEventEnumSchema.ts) |
| `pack-translation` | Portable content translations and runtime reading | [`PackTranslationsSchema`](../../@game/src/pack-translation/schema/PackTranslationsSchema.ts) |
| `game-pack` | Compiled pack format | [`GamePackSchema`](../../@game/src/game-pack/schema/GamePackSchema.ts) |
| `game-config-source` (Studio) | `ProjectSchema`, source discovery and parsing | [`ProjectSchema`](../../@studio/src/game-config-source/schema/ProjectSchema.ts), [`collectSourceFilesFx`](../../@studio/src/game-config-source/fx/collectSourceFilesFx.ts) |
| `game-config-resource` (Studio) | Typed source descriptors, usage, square Artwork checks, AVIF preparation, Ogg/Opus header admission, visual pack Optimize | [`ResourceSchema`](../../@studio/src/game-config-resource/schema/ResourceSchema.ts), [`optimizeVisualResourceFx`](../../@studio/src/game-config-resource/fx/optimizeVisualResourceFx.ts) |
| `game-config-diagnostic` (Studio) | Provenance-aware validation vocabulary | [`GameDiagnosticsSchema`](../../@studio/src/game-config-diagnostic/schema/GameDiagnosticsSchema.ts) |
| `game-config-validation` (Studio) | Completed-config semantic validation and blocking diagnostics | [`validatePreparedGameConfigFx`](../../@studio/src/game-config-validation/fx/validatePreparedGameConfigFx.ts), [`validateConfigReferencesFn`](../../@studio/src/game-config-validation/fn/validateConfigReferencesFn.ts) |
| `game-config-compiler` (Studio) | Snapshot admission, validation orchestration and compilation result | [`compileGameDirectoryFx`](../../@studio/src/game-config-compiler/fx/compileGameDirectoryFx.ts) |

## Compile and build

Every consumer uses one pipeline:

```text
read one project.json + declared typed media
→ strict source parsing with provenance
→ completed config admission
→ completed GameConfig parse
→ semantic and typed-resource-reference validation
→ assert no errors
→ Build: simplify authored programs
→ Build: write compiled pack.json and flat resource bodies
→ Game: parse pack.json, gate the writer major, prepare the Config once and resolve declared media lazily
```

### Source admission

- The directory compiler reads only `project.json` and the body paths declared by its typed resource inventory; other JSON files never participate.
- Studio, validation, CLI and Build share one compiler; none creates a variant.
- Admission failures retain diagnostics with exact `project.json` provenance.
- Compilation may return a parsed config alongside blocking diagnostics; delivery callers own the explicit [`assertGameConfigValidFx`](../../@studio/src/game-config-compiler/fx/assertGameConfigValidFx.ts) gate before publishing output. An invalid project never produces a usable artifact.

### Generated JSON Schema

- Generated `schema.json` describes the complete `ProjectSchema` authoring input; it is authoring tooling, not a required project file. The [CLI schema command](../../@cli/src/serakki-cli/command/SchemaCommand.ts) publishes it.
- `x-serakki-canonical-validation` marks checks standard JSON Schema cannot express; they live in their owning Zod schemas and run during canonical parsing, so a structural JSON Schema match alone does not prove admission.
- Never weaken a schema to silence malformed data; change the schema and behavior together and regenerate the project schema.

### Compiled pack

- [`GamePackSchema`](../../@game/src/game-pack/schema/GamePackSchema.ts) owns the compiled `pack.json`; its `config` is a completed [`GameConfigSchema`](../../@game/src/game-config/schema/GameConfigSchema.ts) value, the same shape every authored serialization uses.
- [`compileSpaceTopologyFn`](../../@game/src/space/fn/compileSpaceTopologyFn.ts) lists a Space's playable cells in row-major order. Topology holds no occupancy, target, path, predicate result or invalidation policy; pathing belongs to the C++ engine.
- No serialized format carries topology: [`prepareGameConfigFn`](../../@game/src/game-config/fn/prepareGameConfigFn.ts) derives it once per prepared `GameConfig`, and [`serializeGameConfigFn`](../../@game/src/game-config/fn/serializeGameConfigFn.ts) drops it again.
- Numeric UIDs name flat portable files directly. No filesystem path, URL, source-schema reference, source fragment or sidecar enters the pack.
- Completed config carries no application target; Game and Mini consume the same config.

### Build output

- Build writes `<project>/build/` as a flat directory: `pack.json`, `<uid>.avif`, `<uid>.ogg`, `<uid>.bin`. Game admission of that directory belongs to [version.md](../engineering/version.md#playable-directory).
- Build selects Music from every playlist and includes all Artwork, Images, SFX and generated Material bodies.
- Each visual `.pack.avif` is copied unchanged to its flat `<uid>.avif`; Build never processes images or falls back to originals. Audio and Material bodies keep their exact bytes.
- Build validates the original authored config, then [`optimizeGameConfigFn`](../../@studio/src/game-config/fn/optimizeGameConfigFn.ts) simplifies the compiled payload; the project never receives this projection.
- Colliding portable output names reject before any output is written.
- [`normalizeGameConfigFn`](../../@game/src/game-config/fn/normalizeGameConfigFn.ts) owns canonical field order for project writes, transport, Export, packs and hashes.

## Validation

- Validation extends beyond Zod shape parsing: config-key identity, reference integrity, semantic relationships and cycles, capability compatibility, resource existence and usage, and runtime preconditions. Diagnostics preserve source and entity provenance. Config validation never decodes or stages media.
- [`validateConfigReferencesFn`](../../@studio/src/game-config-validation/fn/validateConfigReferencesFn.ts) is the one reference-integrity walker. Missing-reference diagnostics, form feedback and repository write admission share it; Item, Group, Counter, Space, playlist, Atmosphere and Atmosphere phase deletion blockers derive from it by hypothetical removal. Atmosphere usage listings are the same blockers, from one pass that removes every Atmosphere ([`readAtmosphereDeleteBlockersFn`](../../@studio/src/atmosphere-authoring/fn/readAtmosphereDeleteBlockersFn.ts)). The walker checks every Material reference that [`readMaterialUsagesFn`](../../@studio/src/artwork-material/fn/readMaterialUsagesFn.ts) enumerates; Material deletion blockers and usage listings read `readMaterialUsagesFn` directly.
- Validation checks every actual reference, including in unavailable or zero-chance branches and dormant Conditions.
- [`validateItemReachabilityFn`](../../@studio/src/game-config-validation/fn/validateItemReachabilityFn.ts) adds advisory warnings: `item:unreachable` for an Item that never appears from the start and `item:dangling` for an Item with no authored relationship. Reachability ignores Conditions and Rules, so it over-approximates; warnings never block Build.
- Config writes (Item upsert, config replacement and Item deletion) pass one gate under the write guard, [`admitProjectConfigFx`](../../@studio/src/project-authoring/fx/admitProjectConfigFx.ts): identity errors always reject, and every other authoring error rejects only when the write adds it. Resource deletion is admitted by its own usage blocker, [`prepareProjectResourcesDeletionFx`](../../@studio/src/project-authoring/fx/prepareProjectResourcesDeletionFx.ts). Pre-existing broken references never block an edit, and removing a definition can never strand a reference, including through complete config replacement. Creating or opening a project checks identity only.
- A gate rejection names the config path of the first rejected diagnostic and carries every rejected one; nothing is written, revised or published.

## Identity and references

- Project-owned definitions, Conditions, Rule groups, Lines, Intervals, interactions, phases and resources use [`IdSchema`](../../@game/src/game-value/schema/IdSchema.ts) UIDs, unique across one project; references repeat them. Item and resource UIDs are separate identities drawn from the same pool.
- New UIDs are random draws retried against the caller's known occupied set; each batch UID joins that set before the next draw. The project stores no allocation cursor, reservation or deleted-ID history.
- Creating an Item refuses an existing Item UID instead of updating it. Validation rejects a definition UID that disagrees with its config key.
- Item `uid` is the sole immutable definition identity, preserved through import/export and rebuilds. Studio does not expose identity editing. Copying a Production row assigns a fresh Line UID.
- Runtime identities use [`RuntimeIdSchema`](../../@game/src/runtime-identity/schema/RuntimeIdSchema.ts); external project, package, account and transport identities are opaque ([`OpaqueIdSchema`](../../@game/src/game-value/schema/OpaqueIdSchema.ts)). Dense definition slots, cell indices and instruction offsets are storage addresses.
- References are explicit and never derive from titles or filenames.
- The package ID has one owner: `config.meta.id`. Catalogs, paths, manifests and artifacts derive or verify it. Renaming it creates a different game namespace; installed saves stay with the old ID.

## Metadata, start and Markdown

- [`GameTimeSchema`](../../@game/src/game-time/schema/GameTimeSchema.ts) owns `config.start.timeOfDayMs` admission, shared by Config, Time Rules, Time Outcomes, commands and saves. [game.md](game.md#world-time) owns the clock.
- `start.currentSpaceUid` must occur in `start.initialSpaceUids` before Build; see [Spaces](#spaces).
- Optional `meta.introduction` is the author's Markdown letter; [presentation.md](presentation.md#game-entry-and-tutorial) owns when it appears.
- Introduction and Item-description Markdown embed project visuals with `![Caption](artwork:UID)` and `![Caption](image:UID)`, including reference-style definitions. These references are decorative: missing or wrongly typed ones never block Save or Build.
- Actual image references in the English introduction, Item descriptions and current source-matching translations participate in Usage and guarded deletion; code examples, ordinary links, unused definitions and stale translations do not. [`readMarkdownResourcesFn`](../../@studio/src/game-config-resource/fn/readMarkdownResourcesFn.ts) owns extraction; the Markdown remains the sole reference source.

## Resources

### Inventory

- The portable inventory (`project.json.resources`, [`ResourceSchema`](../../@studio/src/game-config-resource/schema/ResourceSchema.ts)) owns each resource's UID, semantic type and title. Artwork, Image, Music, SFX and generated `material` resources share one UID namespace.
- Import assigns a fresh UID; replacement preserves UID and type. Unlisted files are not authored resources. Missing declared bodies, duplicate identities and portable filename aliases reject admission.
- Every resource reference is typed: validation rejects a reference to a missing UID or the wrong semantic type.

### Artwork and Images

- Artwork is square; it serves Materials, cursors, Production Line icons and the project icon. Images have any aspect ratio and serve the Hero and Markdown.
- Both store AVIF. PNG and WebP inputs become lossless AVIF at original dimensions; `.avif` inputs keep their bytes. Only square Artwork dimensions are checked.
- Each original has a required `<uid>.pack.avif` sibling, initially identical. Studio **Optimize** may replace the pack ([studio-project](../domains/studio-project.md#media-and-build)); Build ships the pack, never the original.

### Music and playlists

- Music and SFX bodies are canonical Ogg/Opus. Import is manual Studio only ([`AudioProcessing`](../../@studio/src/audio-processing/service/AudioProcessing.ts)).
- [`MusicPlaylistSchema`](../../@game/src/game-config/schema/MusicPlaylistSchema.ts): every track UID must identify Music; a track may belong to several playlists; empty playlists play silence.
- Default and Playlist Outcome references must exist; a referenced playlist cannot be deleted. Deleting a Music resource removes it from every playlist while keeping playlist identities, titles and the default.
- Only playlist-selected tracks enter the build. Runtime owns the save-backed current playlist ([game.md](game.md#playlist-selection)).

### SFX

- `config.sfx.events` maps [`SfxEventEnumSchema`](../../@game/src/sfx-event/schema/SfxEventEnumSchema.ts) IDs to at most one SFX resource each; an unassigned event is silent. Presentation interactions play directly without manufacturing a gameplay event.
- Deleting an SFX resource clears its event assignments.

### Roles and cursors

- [`RolesSchema`](../../@game/src/game-config/schema/RolesSchema.ts) assigns the Hero Image and project icon; [`CursorSchema`](../../@game/src/game-config/schema/CursorSchema.ts) overrides one [cursor slot](../../@game/src/game-config/schema/CursorSlotEnumSchema.ts); `{}` selects built-ins, which ship outside packs.
- Role and cursor references participate in typed validation, Usage and guarded deletion, and survive Build. Clearing an override never deletes the Artwork resource.
- Cursor size is a player preference, never authored or saved. [presentation.md](presentation.md#board-cursor) owns when each slot appears.

## Serapack translations

- Authored values are canonical English. [`PackTranslationsSchema`](../../@game/src/pack-translation/schema/PackTranslationsSchema.ts) owns the languages and translation slots. Built-in Game UI dictionaries are application-owned and separate.
- Rule hints are keyed by owner Item, Condition and exact English text: identical hints in one Condition share a translation, and reordering or regrouping a Rule keeps it.
- Each stored entry keeps its English source and applies only while that source still matches the current English field; stale or orphaned entries never override English and stay stored until replaced or removed.
- Changing a translation changes the project revision and pack hash, not gameplay identity or save compatibility. Selecting a language changes no config or save bytes.

### Exchange format

- [`PackTranslationExchangeSchema`](../../@studio/src/pack-translation/schema/PackTranslationExchangeSchema.ts) owns the exchange file.
- Export reconstructs entries from current source fields only and attaches translations whose stored source still matches; a changed source exports blank.
- Import validates project identity, exact current targets, English values and duplicate slots, then commits once against the current revision. A complete import replaces the whole language and preserves others; missing entries are removals. Export followed by import therefore removes dead entries.
- MCP incremental export, patch and language deletion: [authoring-translations.md](../mcp/authoring-translations.md).

### Runtime

- Game prepares UID/field lookup indexes once per loaded config; rendering lookups never match sources. Metadata-only catalogs carry only translated game titles. Translations never select different resources or audio.
- The Studio Board's local language select previews translations without writing project data or the player preference.

## Item groups

- [`GroupSchema`](../../@game/src/group/schema/GroupSchema.ts): the title is not identity. Item `groups` is the only membership truth; Groups have no member list, nesting, aliases or runtime membership. Empty Groups are valid.
- A Group selector always references the catalogue; an empty Group matches nothing. Any matches every present Item, never an empty Pattern cell. Each matching identity counts once; independent Group Rules may have different witnesses.
- The consuming query, Material or interaction owns reach, population, visibility, order and eligibility. Concrete outputs always use an exact Item UID.
- Deleting a Group is blocked while any selector references it; Studio deletion removes its memberships in the same atomic write. Removing the last member never deletes a Group.

## Items

- [`ItemSchema`](../../@game/src/item-definition/schema/ItemSchema.ts) owns every Item field; patches may omit unchanged fields.
- Either Action setting (`ui` or `trigger`) requires exactly one `production.lines` recipe; there is no default recipe pointer or fallback. Disabling Production requires changing any Action setting in the same candidate.
- Item catalog, reference pickers and MCP rank title, then ID, description, keywords and related-item terms; exact title and ID matches precede fuzzy ones.
- A capability, field or schema variant is not runtime-backed until an owned command/Tick path and focused behavior proof implement it.
- Item definitions have no global instance cap; use `range` Rules to control availability.

## Production

- [`ProductionSchema`](../../@game/src/production/schema/ProductionSchema.ts) and [`ProductionLineSchema`](../../@game/src/production/schema/ProductionLineSchema.ts) own Line fields. Jobs address the recipe by its Line UID as `productionUid`.
- Line inputs ([`input.MaterialSchema`](../../@game/src/production-input/schema/MaterialSchema.ts)) are passive and always consumed; explicit starts and Tick-owned paid work own execution. [game.md](game.md#material-ownership) owns allocation, payment and Job lifecycle.
- Reusable tools are ordinary `range` Rules on Run while with `min` equal to the needed count; use `far` to exclude an owner-matching origin.
- Counter requirements belong in Available (start) or Run while (ongoing); signed changes belong in completion Outcomes.

## Outcome plans

- [`OutcomeSchema`](../../@game/src/outcome/schema/OutcomeSchema.ts) is the strict union of operations; [`OutcomePlanSchema`](../../@game/src/outcome/schema/OutcomePlanSchema.ts) owns Sequence, Rolls and weighted sets. There is no nested weighted selection.
- Production results, Intervals and interaction branches use these forms.
- Admission-only rules: a positioned Spawn Drop validates the Space's initial dimensions; `target` and `destination` are mutually exclusive; `interaction-target` is valid only in Apply/Receive; `replace` and Order require existing targets, and a referenced recipe or definition cannot be deleted. Runtime meaning: [game.md](game.md#outcomes-and-randomness).
- Move ([`MoveOutcomeSchema`](../../@game/src/outcome/schema/MoveOutcomeSchema.ts)) is admitted only in Production and Interval plans; Apply/Receive branches reject it in every plan form. Its target selector is validated at its exact Outcome path, and referenced Items and Groups cannot be deleted.
- Navigation destinations use [`SpaceDestinationSchema`](../../@game/src/space/schema/SpaceDestinationSchema.ts); Drop destinations [`DropDestinationSchema`](../../@game/src/outcome/schema/DropDestinationSchema.ts).

## Interactions

- Item `interactions` ([`InteractionSchema`](../../@game/src/item-apply-receive/schema/InteractionSchema.ts)) is an ordered nonempty list with locally unique UIDs; branches use [`InteractionBranchSchema`](../../@game/src/item-apply-receive/schema/InteractionBranchSchema.ts).
- Conditions resolve on the binding owner's definitions; Counter reads and changes use the branch's exact live participant. [game.md](game.md#apply--receive) owns ordering and settlement.

## Intervals

- [`IntervalSchema`](../../@game/src/item-schedule/schema/IntervalSchema.ts) entries own no Lines, inputs or saved selection; one-time behavior needs real authored state or explicit owner retirement. [game.md](game.md#item-intervals) owns clocks and pulses.

## Board queries

- [`QuerySchema`](../../@game/src/item-query/schema/QuerySchema.ts) and [`DistanceSchema`](../../@game/src/item-location/schema/DistanceSchema.ts) own queries; `spaces` is Rule-only. Material selection uses Board-only queries; Board-relative Rules require a physical Board origin.
- Count ranges ([`RangeSchema`](../../@game/src/production-condition/schema/RangeSchema.ts)) need at least one bound and `max >= min`; Item Outcome quantity requires both bounds.

## Spaces

- [`SpaceSchema`](../../@game/src/space/schema/SpaceSchema.ts): UIDs and occupied cells are unique; initial Items reference existing Items and occupy enabled cells; the mask lists distinct disabled cells inside the dimensions and keeps at least one enabled.
- `meta.defaultSpaceSize` seeds new definitions only. `start.currentSpaceUid` is also the home for forced return when the viewed Inventory is destroyed; keep it safe. `start.initialSpaceUids` is the ordered global initialization list.
- Navigation, Inventory, transport, Item placement, `in-space` Rules, resets and startup references are validated and guard deletion with exact provenance; Item deletion is blocked by definition placements unless forced.
- Spaces own identity, title and optional description, geometry, initial placements and Atmosphere; gameplay logic belongs to Items. [game.md](game.md#space-definitions) owns instances, reset and persistence.

### Geometry admission

- Readers neither migrate nor clamp dimensions. Shrinking removes mask coordinates beyond the bounds; out-of-bounds initial Items reject. Complete candidates validate dimensions, mask and placements together.
- Save loading validates occupants against the active definition's current geometry and rejects invalid state without relocation; authors must account for existing saves when changing geometry.
- Studio form Save projection of disabled-cell placements: [authoring-spaces.md](../mcp/authoring-spaces.md).

## Materials

- [`MaterialSchema`](../../@game/src/artwork-material/schema/MaterialSchema.ts): every image reference, including data maps, must identify Artwork. Item `artwork.materialUid` selects a Material, never a resource; Production icons, cursors, Markdown and roles reference resources directly.
- A referenced Material cannot be deleted; Material references and maps participate in Usage and guarded deletion, including unused Materials.
- Emission, bloom and Glow are visual: they never create Engine light or change hit geometry or cast-shadow silhouettes.

### Generated bake resources

- Material Save owns `Material.baked` ([`MaterialBakeSchema`](../../@game/src/artwork-material/schema/MaterialBakeSchema.ts)); authors never edit it. Channels map to generated `material` resource UIDs whose filenames carry no channel meaning.
- Generated resources stay out of pickers and direct resource mutations; deleting the Material retires them. Build validation and Game admission require type `material`.
- Companions are best-effort like `.pack` bodies: a missing one omits its effect and keeps the base Artwork. A Material with translucency requires its transmission body when prepared.

## Item Artwork

- [`ArtworkSchema`](../../@game/src/item-definition/schema/ArtworkSchema.ts) owns base Material, scale and ordered alternatives. Board and live Item Detail share one native selection over the committed world, subject and origin; static previews use the base Material.
- Appearance Conditions never stop Production or change identity, Counters, Jobs, Inventory or lighting. Admission and deletion guards cover every variant Material and Condition.
- Scale changes only the drawn image: occupancy, hit geometry, reach and resolution are unchanged. The unscaled canvas bottom-center sits at the projected cell front tip; transparent padding is part of the image.

## Item lighting

- [`ItemLightingSchema`](../../@game/src/item-definition/schema/ItemLightingSchema.ts) and [`PointLightSchema`](../../@game/src/lighting/schema/PointLightSchema.ts) own lighting fields. A cast shadow blocks only its own source's light.
- Gameplay never reads numeric light; see [Environment Rules](#environment-rules).

## Atmospheres

- [`AtmosphereSchema`](../../@game/src/atmosphere/schema/AtmosphereSchema.ts), [`AtmosphereLightingSchema`](../../@game/src/atmosphere/schema/AtmosphereLightingSchema.ts) and [`AtmospherePhaseSchema`](../../@game/src/atmosphere/schema/AtmospherePhaseSchema.ts) own fields. Every Space selects one Atmosphere; referenced Atmospheres cannot be deleted.
- Phase UIDs are unique within the Atmosphere, and Rules keep the Atmosphere/phase pair when title or time changes. Phase times are strictly ascending; each blend must fit between the preceding phase and its time, including across midnight.
- A source cannot suppress its own shadows; shadow capacity never changes exposure. Artistic boosts (item tint, saturation, bloom, ceiling) never enter shadow fill or Engine light facts.
- Optional `body` enables a clock-derived Sun/Moon: Sun shadows move from right at 06:00 through behind at noon to left at 18:00; the Moon repeats 18:00–06:00, crossfading at 06:00 and 18:00. No direction is authored.
- Atmosphere Outcome lifecycle and transitions: [game.md](game.md#atmosphere-selection).

### Background, fog and Board AO

- [`AtmosphereBackgroundSchema`](../../@game/src/atmosphere/schema/AtmosphereBackgroundSchema.ts) is decorative: no Item lamp, shadow or gameplay cell affects it, and its emission creates no Engine light. There is no separate camera state.
- `backgroundPeriodMs` drift advances with accepted simulation steps. Studio displays and edits the period as seconds per repeat at normal speed.
- Background Material references participate in admission, guarded deletion, Usage and Build, including hidden appearances.
- Fog ([`AtmosphereFogSchema`](../../@game/src/atmosphere/schema/AtmosphereFogSchema.ts)) and Board AO are presentation only. Game draws Board AO only when the Shadows graphics setting is on.

## Item Counters

- [`CounterSchema`](../../@game/src/counter/schema/CounterSchema.ts) is the project catalogue. [`InitialCounterSchema`](../../@game/src/counter/schema/InitialCounterSchema.ts) specifies new-instance equipment with at least one bound, `min <= max` and the initial within the bounds. [`CounterNumberSchema`](../../@game/src/counter/schema/CounterNumberSchema.ts) owns the whole-number contract for values, bounds and deltas.
- Runtime [`CounterStateSchema`](../../@game/src/counter/schema/CounterStateSchema.ts) is validated against the catalogue and its own bounds, not the Item's initial set; hydration never clips or reinitializes.
- Rules and Outcomes may select any catalogue Counter, declared initially or not. Deletion guards protect catalogue references in initial equipment, Conditions and Outcomes. Project form drafts never carry Counters. Runtime meaning: [game.md](game.md#counters).

## Availability and visibility

- Missing `available`, `runWhile` or `visible` is unconditional; there is no Constant Rule or Always/Never definition. An invalid supplied reference is an error.
- Gate results are never saved in Jobs. Gate semantics: [game.md](game.md#conditions).

## Reusable logic

- Each Item owns `conditions` ([`ConditionSchema`](../../@game/src/condition/schema/ConditionSchema.ts), [`RuleSchema`](../../@game/src/rule/schema/RuleSchema.ts)). Condition UIDs are unique on their owner; group UIDs are unique across that owner's Conditions.
- Gates resolve a Condition on their authored owner; there is no cross-Item logic lookup. Exists and exact counts are `range` Rules; there are no separate variants.
- Canonical Item Save rejects missing local Condition targets and missing Rule-selected Items. Deleting an Item, even with Force, rejects while another Item's Rule references it.
- Pattern: [`PatternRuleSchema`](../../@game/src/rule/schema/PatternRuleSchema.ts).

### Environment Rules

- `in-space` and `atmosphere-phase` need an explicit valid origin and initialized instance; missing ones are errors even in short-circuited branches. A named `atmosphere-phase` instance is never initialized by observation.
- Rules never compare light amounts. To require an active lamp, author its lit state as an Item or Group and query it with explicit reach.

### Evaluation and hints

- A failed Condition explains itself with the first blocking Rule that has a hint; NOT reverses which outcomes explain failure. Missing numeric Counter state makes the Condition false before AND/OR/NOT; the explanation prefers the first such Rule with a hint.
- Static reference failures stay ordered data: earlier context failures win, and an invalid later alternative still rejects before short-circuiting.
- Context requirements per fact: time needs no Item; spatial facts need a live Space and cell; Self Counter facts need an exact subject. Query identities and time keep the pinned snapshot.
- Runtime callers pass the authored owner's definitions explicitly; a transformation cannot switch scope to a replacement's definitions.

## Authored outcome optimization

- [`optimizeGameConfigFn`](../../@studio/src/game-config/fn/optimizeGameConfigFn.ts) is pure and idempotent and never evaluates Runtime facts. It preserves availability references, alternatives, weights, non-guaranteed rolls, leaf order, failures and Interval forms.
- Studio Items **Optimize** applies it to the whole catalogue in one revision-guarded write; an optimized catalogue produces no write. Build validates the original config first and never persists the rewrite.

## Dependency shape

- `game-value` imports only Zod. It owns scalar meaning, not an aggregate, role, lifecycle or behavior; do not move an aggregate schema or domain policy into it to flatten a graph edge.
- `game-config → item-definition + artwork-material + game-start + space + group + game-value + item-location + sfx-event` because `GameConfigSchema` is the completed aggregate; `item-definition → production-line + production + outcome + item-schedule + item-apply-receive + game-value` because Item capabilities embed those contracts.
- `game-config` owns values only; it imports no source, validation, compiler, Studio, renderer, route or Electron behavior.
- [`GameConfig`](../../@game/src/game-config/type/GameConfig.ts) exposes `itemById` and prepared Spaces; the native [Config](../../@engine/src/config/config.hpp) owns runtime definition lookup.

## Changing this island?

Likely affected: generated project JSON Schema and source admission; semantic validation and diagnostic variants; CLI validation/build, Studio Build and game-directory admission; Studio authoring forms and every current-format writer; Runtime when the completed Config shape or semantics change. A `game-value` scalar change also reaches every direct schema consumer, persisted reader and external writer.

Usually not affected: Game Session disposal, Tick timing or installed Game lifecycle for a source-only change; Studio write mechanics when the portable body path set is unchanged; Three.js lifecycle and interaction when completed runtime facts are unchanged.

A portable filename, persisted schema, compatibility or provenance change crosses into [version.md](../engineering/version.md) and the [Studio persistence map](../domains/studio-project.md).
