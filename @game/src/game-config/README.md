# Game Config authoring contract

This README is the single map of the authored game contract: the completed Config aggregate, cross-schema rules, identity and references, canonical validation and the compile/pack pipeline.

- Zod schemas own field shapes, defaults, numeric bounds and single-field meaning through their `.describe()` / `.meta({ description })` text. Read the linked schema instead of expecting a field list here.
- [`game.md`](../../../wiki/_internal/engine/game.md) owns runtime gameplay behavior; [`presentation.md`](../../../wiki/_internal/engine/presentation.md) owns player presentation.
- [`@studio/main/studio-project/README.md`](../../../@studio/main/studio-project/README.md) owns the portable project directory, Studio repository, Notes, Build, Export and Save as.
- [`version.md`](../../../wiki/_internal/engineering/version.md) owns compatibility and writer admission.
- This README owns only rules a single schema cannot express: cross-field rules, identity and references, canonical validation, the compile pipeline and portability.

## Contents

- [Owners](#owners)
- [Compile and build](#compile-and-build)
- [Validation](#validation)
- [Identity and references](#identity-and-references)
- [Metadata, start and Markdown](#metadata-start-and-markdown)
- [Resources](#resources)
- [Serapack translations](#serapack-translations)
- [Item groups](#item-groups)
- [Items](#items)
- [Production](#production)
- [Outcome plans](#outcome-plans)
- [Move Outcomes](#move-outcomes)
- [Interactions](#interactions)
- [Intervals](#intervals)
- [Board queries](#board-queries)
- [Spaces](#spaces)
- [Materials](#materials)
- [Item Artwork](#item-artwork)
- [Item lighting](#item-lighting)
- [Atmospheres](#atmospheres)
- [Item Counters](#item-counters)
- [Availability and visibility](#availability-and-visibility)
- [Reusable logic](#reusable-logic)
- [Authored outcome optimization](#authored-outcome-optimization)
- [Dependency shape](#dependency-shape)
- [Changing this island?](#changing-this-island)

## Owners

| Domain | Owns | Public entrypoints |
| --- | --- | --- |
| `game-value` | Foundational immutable identity, required text, quantity and whole-millisecond time schemas | [`IdSchema`](../game-value/schema/IdSchema.ts), [`TimeSchema`](../game-value/schema/TimeSchema.ts) |
| `game-config` | Completed authored aggregate and loaded-config capability | [`GameConfigSchema`](schema/GameConfigSchema.ts), [`CompiledGameConfigSchema`](schema/CompiledGameConfigSchema.ts), [`GameConfigFx`](context/GameConfigFx.ts) |
| `item-definition` | Item vocabulary, quantities, selectors and Artwork/lighting capabilities | [`ItemSchema`](../item-definition/schema/ItemSchema.ts), [`SelectorSchema`](../item-definition/schema/SelectorSchema.ts) |
| `outcome` | Outcome operations and the shared sequence/roll/weighted-set plan forms | [`OutcomeSchema`](../outcome/schema/OutcomeSchema.ts), [`OutcomePlanSchema`](../outcome/schema/OutcomePlanSchema.ts) |
| `group` | Project Group identities and names; membership stays on Item definitions | [`GroupSchema`](../group/schema/GroupSchema.ts) |
| `artwork-material` | Reusable authored surface; all map references are Artwork | [`MaterialSchema`](../artwork-material/schema/MaterialSchema.ts) |
| `atmosphere` | Reusable environments, timelines and Background | [`AtmosphereSchema`](../atmosphere/schema/AtmosphereSchema.ts) |
| `space` | Space definitions: UID, dimensions, disabled-cell mask, initial Items, Atmosphere | [`SpaceSchema`](../space/schema/SpaceSchema.ts), [`SpaceLayoutSchema`](../space/schema/SpaceLayoutSchema.ts) |
| `sfx-event` | Assignable SFX vocabulary across committed gameplay and explicit presentation interactions | [`SfxEventEnumSchema`](../sfx-event/schema/SfxEventEnumSchema.ts) |
| `pack-translation` | Portable content translations and runtime reading | [`PackTranslationsSchema`](../pack-translation/schema/PackTranslationsSchema.ts) |
| `game-pack` | Compiled pack format and admission | [`GamePackSchema`](../game-pack/schema/GamePackSchema.ts), [`admitGamePackFx`](../game-pack/fx/admitGamePackFx.ts) |
| `game-config-source` (Studio) | `ProjectSchema`, source discovery and parsing | [`ProjectSchema`](../../../@studio/src/game-config-source/schema/ProjectSchema.ts), [`collectSourceFilesFx`](../../../@studio/src/game-config-source/fx/collectSourceFilesFx.ts) |
| `game-config-resource` (Studio) | Typed source descriptors, usage, square Artwork checks, AVIF preparation, Ogg/Opus header admission, visual pack Optimize | [`ResourceSchema`](../../../@studio/src/game-config-resource/schema/ResourceSchema.ts), [`optimizeVisualResourceFx`](../../../@studio/src/game-config-resource/fx/optimizeVisualResourceFx.ts) |
| `game-config-diagnostic` | Provenance-aware validation vocabulary | [`GameDiagnosticsSchema`](../game-config-diagnostic/schema/GameDiagnosticsSchema.ts) |
| `game-config-validation` | Completed-config semantic validation and blocking diagnostics | [`validatePreparedGameConfigFx`](../game-config-validation/fx/validatePreparedGameConfigFx.ts), [`validateConfigReferencesFn`](../game-config-validation/fn/validateConfigReferencesFn.ts) |
| `game-config-compiler` (Studio) | Snapshot admission, validation orchestration and compilation result | [`compileGameDirectoryFx`](../../../@studio/src/game-config-compiler/fx/compileGameDirectoryFx.ts) |

## Compile and build

Every consumer uses one pipeline:

```text
read one project.json + declared typed media
→ strict source parsing with provenance
→ completed config admission
→ completed GameConfig parse
→ semantic and typed-resource-reference validation
→ assert no errors
→ Build: simplify authored programs and compile immutable Board topology
→ Build: write compiled pack.json and flat resource bodies
→ Game: read pack.json, admit compiled config and resolve declared media lazily
```

### Source admission

- The directory compiler reads only `project.json` and the body paths declared by its typed resource inventory; other JSON files never participate.
- Studio, validation, CLI and Build share one compiler; none creates a variant.
- Admission failures retain diagnostics with exact `project.json` provenance.
- Compilation may return a parsed config alongside blocking diagnostics; delivery callers own the explicit [`assertGameConfigValidFx`](../../../@studio/src/game-config-compiler/fx/assertGameConfigValidFx.ts) gate before publishing output.
- An invalid project never produces a usable artifact.

### Generated JSON Schema

- Generated `schema.json` describes the complete `ProjectSchema` authoring input, with stable references and the optional defaults of canonical parsing. It is authoring tooling, not a required project file.
- The [CLI schema command](../../../@cli/src/serakki-cli/command/SchemaCommand.ts) publishes it from the Studio project schema.
- Representable admission rules appear as standard JSON Schema, including `uniqueItems` for initial Space UIDs, disabled-mask coordinates and playlist tracks.
- `x-serakki-canonical-validation` marks checks standard JSON Schema cannot express: unique Space definition UIDs, Quantity/count-range `max >= min`, Counter bound ordering and initial containment, valid catalogue Counter references, mask bounds, usable geometry and initial Items on enabled cells.
- Those checks live in their owning Zod schemas and run during canonical parsing; a structural JSON Schema match alone does not prove admission.
- Never weaken a schema to silence malformed data; change the schema and behavior together and regenerate the project schema.

### Compiled pack

- [`GamePackSchema`](../game-pack/schema/GamePackSchema.ts) owns the compiled `pack.json`.
- Its `config` uses [`CompiledGameConfigSchema`](schema/CompiledGameConfigSchema.ts): the complete gameplay definitions plus required immutable `spaces[].topology`.
- [`compileSpaceTopologyFn`](../space/fn/compileSpaceTopologyFn.ts) owns topology tables. Cell indices are `y * width + x` storage addresses, not identities. Compiled admission checks the tables against dimensions and mask once.
- Topology holds no occupancy, target, path, predicate result or invalidation policy; those remain live gameplay data.
- Authored serialization omits topology; [`prepareGameConfigFn`](fn/prepareGameConfigFn.ts) prepares it once for authored Config and preserves already compiled tables.
- `resources` entries carry `{ uid, type, title, size, version }`; `version` is the exact body SHA-256.
- Numeric UIDs name flat portable files directly. No filesystem path, URL, source-schema reference, Note, source fragment or sidecar enters the pack.
- The SHA-256 of the exact `pack.json` bytes identifies the artifact and includes media identity through the recorded body hashes.
- Completed config carries no application target. [`SerakkiBuildSchema`](../application-build/schema/SerakkiBuildSchema.ts) owns the immutable edition; Game and Mini consume the same config.

### Build output

- Build writes `<project>/build/` as a flat directory: `pack.json`, `<uid>.avif`, `<uid>.ogg`, `<uid>.bin`.
- Build selects Music from every playlist and includes all Artwork, Images, SFX and generated Material bodies.
- Each visual `.pack.avif` is copied unchanged to its flat `<uid>.avif`; Build never processes images or falls back to originals.
- Audio and Material `.bin` bodies keep their exact bytes.
- Build validates the original authored config, then [`optimizeGameConfigFn`](../../../@studio/src/game-config/fn/optimizeGameConfigFn.ts) simplifies the compiled payload; the project never receives this projection.
- Colliding portable output names reject before any output is written; compiled pack admission rejects the same collisions.
- [`normalizeGameConfigFn`](fn/normalizeGameConfigFn.ts) orders object fields lexically without locale dependence for project writes, transport, Export, packs and hashes. Array order and the UID-key order of `items` and `music.playlists` are preserved.

### Game admission

- Game reads only built directories through [`readGameDirectoryFx`](../game-directory/fx/readGameDirectoryFx.ts); it never discovers or assembles Studio files and has no source fallback.
- [`admitGamePackFx`](../game-pack/fx/admitGamePackFx.ts) checks writer compatibility first, then reuses semantic and typed-reference validation without source discovery.
- Media is read lazily; a missing or invalid body may fail when consumed.
- Ordinary loading does not rehash media. Export, installation and bundled staging explicitly verify declared bodies against the pack.
- Package identity comes from admitted `config.meta.id`, never a directory name.

## Validation

- Validation extends beyond Zod shape parsing: config-key identity, reference integrity, semantic relationships and cycles, capability compatibility, resource existence and usage, and runtime preconditions.
- Diagnostics preserve source and entity provenance.
- Config validation never decodes or stages media.
- [`validateConfigReferencesFn`](../game-config-validation/fn/validateConfigReferencesFn.ts) is the one reference walker. Compiler diagnostics, deletion blockers, form feedback and repository write admission share it.
- Validation checks every actual reference, including in unavailable or zero-chance branches and dormant Conditions.
- Repository writes validate named Space references, Condition targets, Rule-selected Items and resource references under the write guard. Removing a definition can never strand a reference, including through complete config replacement.
- Unrelated pre-existing broken references do not block an unrelated edit; unchanged unfinished Items, playlists or SFX assignments stay editable.
- A missing or wrong-type resource reference in a changed Item, Material, playlist or SFX event rejects with its exact config path before any file write, revision change or publication.

## Identity and references

- Project-owned definitions, Conditions, Rule groups, Lines, Intervals, interactions, phases, resources and Notes use [`IdSchema`](../game-value/schema/IdSchema.ts) positive u32 UIDs.
- Owned UIDs are unique across one project; references repeat them.
- New UIDs are random draws retried against the caller's known occupied set; each batch UID joins that set before the next draw.
- The project stores no allocation cursor, reservation or deleted-ID history; a deleted UID may be drawn again.
- Creating an Item refuses an existing Item UID instead of updating it.
- JSON object keys use the canonical decimal UID spelling. Validation rejects a definition UID that disagrees with its config key.
- Item `uid` is the sole immutable definition identity, preserved through import/export and rebuilds. References use `itemUid`. Studio does not expose identity editing.
- Item UIDs and resource UIDs are separate identities drawn from the same pool.
- Runtime Item instances, Jobs, revisions, holds and Space instances use [`RuntimeIdSchema`](../runtime-identity/schema/RuntimeIdSchema.ts), issued by one session allocator.
- External project, package, account and transport identities are opaque strings ([`OpaqueIdSchema`](../game-value/schema/OpaqueIdSchema.ts)).
- Dense definition slots, cell indices and instruction offsets are storage addresses, not identities.
- References are explicit and never derive from titles or filenames.
- Line UIDs are project-wide; copying a Production row assigns a fresh Line UID.
- The package ID has one owner: `config.meta.id`. Catalogs, paths, manifests and artifacts derive or verify it.
- Renaming `meta.id` creates a different game namespace; installed saves stay with the old ID.

## Metadata, start and Markdown

- `config.start.time` is required game minutes since midnight. [`GameTimeSchema`](../game-time/schema/GameTimeSchema.ts) owns its admission and four-decimal normalization, shared by Config, Time Rules, Time Outcomes, commands and saves.
- New Studio projects start at 720 (12:00). [game.md](../../../wiki/_internal/engine/game.md#world-time) owns the simulation clock.
- `start.currentSpaceUid` must occur in `start.initialSpaceUids` before Build; see [Spaces](#spaces).
- Optional `meta.introduction` is the author's Markdown letter, packaged game content separate from Notes. Empty or whitespace-only text omits the letter. [presentation.md](../../../wiki/_internal/engine/presentation.md#game-entry-and-tutorial) owns when it appears.
- Introduction and Item-description Markdown embed project visuals with `![Caption](artwork:UID)` and `![Caption](image:UID)`, including reference-style definitions, using the decimal UID.
- Embedded Artwork renders as a 128 CSS pixel square within text width; Images keep their aspect ratio within text width and a 384 CSS pixel maximum height.
- These references are decorative: missing or wrongly typed ones never block Save or Build, and unresolved images show their caption.
- Actual image references in the English introduction, Item descriptions and current source-matching translations participate in Usage and guarded deletion; code examples, ordinary links, unused definitions and stale translations do not.
- [`readMarkdownResourcesFn`](../game-config-resource/fn/readMarkdownResourcesFn.ts) owns extraction; the Markdown remains the sole reference source.

## Resources

### Inventory

- The portable inventory (`project.json.resources`) owns each resource's UID, semantic type and non-empty title (not necessarily unique).
- Artwork, Image, Music, SFX and generated `material` resources share one global resource-UID namespace.
- Import assigns a fresh UID and readable title; replacement preserves UID and type.
- Unlisted files are not authored resources. Missing declared bodies, duplicate identities and portable filename aliases reject admission.
- Runtime URLs, filesystem paths and size/version tokens never enter portable JSON.
- Every resource reference is typed: validation rejects a reference to a missing UID or the wrong semantic type.

### Artwork and Images

- Artwork is square; it serves Materials, cursors, Production Line icons and the project icon. Images have any aspect ratio and serve the Hero and Markdown.
- Both store AVIF. PNG and WebP inputs become lossless AVIF at original dimensions; `.avif` inputs keep their bytes. JPEG and other formats are unsupported.
- Only square Artwork dimensions are checked; there are no byte, pixel or codec quotas.
- One import selection admits at most 64 files.
- Each original has a required `<uid>.pack.avif` sibling, initially identical.
- Studio **Optimize** may replace the pack ([studio-project](../../../@studio/main/studio-project/README.md#media-and-build)); Build ships the pack, never the original.

### Music and playlists

- Music and SFX bodies are canonical Ogg/Opus. Import is manual Studio only ([audio-processing](../../../@studio/src/audio-processing/README.md)); CLI and MCP have no audio import.
- `config.music.playlists` maps immutable playlist UIDs to `{ title, tracks }` ([`MusicPlaylistSchema`](schema/MusicPlaylistSchema.ts)).
- Every track UID must identify Music; a track may belong to several playlists. Empty playlists are valid and play silence.
- Optional `music.defaultPlaylistUid` selects at most one existing playlist for new games and initial package playback; omission means a silent start.
- A Playlist Outcome `{ type: "playlist", playlistUid, available? }` requires an actual playlist; select an empty playlist for silence.
- Default and Outcome references must exist; a referenced playlist cannot be deleted.
- Deleting a Music resource removes it from every playlist while keeping playlist identities, titles and the default.
- Only playlist-selected tracks enter the build; unreferenced tracks remain project sources.
- Runtime owns the save-backed current playlist; restore never substitutes the default.

### SFX

- `config.sfx.events` maps exact [`SfxEventEnumSchema`](../sfx-event/schema/SfxEventEnumSchema.ts) IDs to SFX resource UIDs; each event has at most one sound.
- An unassigned event is silent.
- Presentation interactions play directly without manufacturing a gameplay event.
- Deleting an SFX resource clears its event assignments.
- Build includes every SFX source unchanged.

### Roles and cursors

- `config.resources` ([`RolesSchema`](schema/RolesSchema.ts)) assigns the required Hero Image and optional project icon Artwork.
- `config.cursors` is required; `{}` selects the application's built-in cursors, which ship outside packs.
- Each slot in [`CursorSlotEnumSchema`](schema/CursorSlotEnumSchema.ts) may override one cursor with [`CursorSchema`](schema/CursorSchema.ts): square Artwork plus image-relative hotspot percentages.
- Role and cursor references participate in typed validation, Usage and guarded deletion, and survive Build. Clear the assignment before deleting that Artwork.
- Clearing a cursor override restores the built-in artwork and hotspot; it never deletes the Artwork resource.
- Cursor size is a player application preference, never authored or saved.
- [presentation.md](../../../wiki/_internal/engine/presentation.md#board-cursor) owns when each cursor slot appears, including the Wait rotation around its hotspot.

## Serapack translations

- Authored values are canonical English. Optional `config.translations` ([`PackTranslationsSchema`](../pack-translation/schema/PackTranslationsSchema.ts)) stores Czech (`cs`) and Simplified Chinese (`zh-Hans`).
- English is always the original field value, never another dictionary.
- Built-in Game UI dictionaries are application-owned and separate.
- Translation slots are: game title and introduction; Item title/description by Item UID; Line title/description by Line UID; Counter name by Counter UID; Rule hint by owner Item UID, Condition UID and exact English text.
- Identical hints in one Condition share a translation. Rule indexes never identify a translation, and reordering or regrouping a Rule keeps it.
- Each stored entry keeps its English source. A translation applies only while that source still matches the current English field; otherwise English is shown.
- Stale or orphaned entries never override English; they stay stored until replaced or removed.
- Changing a translation changes the project revision and pack hash, not gameplay identity or save compatibility.

### Exchange format

- [`PackTranslationExchangeSchema`](../../../@studio/src/pack-translation/schema/PackTranslationExchangeSchema.ts) owns `{ projectId, language, entries }`; each entry has a structured `target`, derived human `ref`, complete English `value` and `translation`.
- Export reconstructs entries from current source fields only, keeps full Markdown, and attaches translations whose stored source still matches; a changed source exports blank.
- Import validates project identity, exact current targets, English values and duplicate slots, then commits once against the current revision.
- A complete import replaces the whole language and preserves other languages; missing entries are removals and blank translations are omitted.
- Export followed by import therefore removes dead entries.
- Studio offers only JSON import/export on Project → Translations. MCP incremental export, patch and language deletion are documented in [authoring-translations.md](../../../wiki/_internal/studio/authoring-translations.md).

### Runtime

- Game prepares UID/field lookup indexes once per loaded config; rendering lookups never match sources.
- Metadata-only catalogs carry only translated game titles.
- Translations never select different resources or audio.
- The Studio Board's local language select previews translations without writing project data or the player preference.

## Item groups

- Required `config.groups` stores `{ uid, title }` ([`GroupSchema`](../group/schema/GroupSchema.ts)). The title is not identity; renaming rewrites nothing.
- Item `groups` (unique Group UIDs) is the only membership truth and applies to every instance of that definition.
- Groups have no member list, nesting, aliases or runtime membership. Every membership must reference an existing Group.
- Empty Groups are valid catalogue entries.
- [`SelectorSchema`](../item-definition/schema/SelectorSchema.ts) selects `{ type: "item", itemUid }`, `{ type: "group", groupUid }` or `{ type: "any" }`.
- A Group selector always references the catalogue; an empty Group matches nothing rather than being a missing reference.
- Any matches every present Item in the consumer's population, never an empty Pattern cell.
- A Group matches every definition carrying its UID; each matching identity counts once.
- Independent Exists Rules for two Groups may have different witnesses; they do not promise one instance in both.
- The consuming query, Material or interaction owns reach, population, visibility, order and eligibility.
- Spawn, Replace and other concrete outputs always use an exact Item UID.
- Deleting a Group is blocked while any selector references it; Studio deletion also removes its memberships in the same atomic write.
- Removing the last member or deleting an Item never deletes a Group or invalidates selectors.

## Items

- [`ItemSchema`](../item-definition/schema/ItemSchema.ts) owns every Item field.
- Items live in `config.items`, keyed by UID.
- `ui` (`detail`, `action`, `production`) and `trigger` (`open`, `action`) are required on every completed Item; patches may omit unchanged fields.
- Either Action setting requires exactly one `production.lines` recipe; there is no default recipe pointer or fallback.
- Disabling Production requires changing any Action `ui`/`trigger` in the same candidate.
- Item `keywords` is optional search text. Item catalog, reference pickers and MCP rank title, then ID, description, keywords and related-item terms; exact title and ID matches precede fuzzy ones.
- A capability, field or schema variant is not runtime-backed until an owned command/Tick path and focused behavior proof implement it.
- Item definitions have no global instance cap; use `range` Rules to control availability.

## Production

- An Item may own `production: { lines }` ([`ProductionSchema`](../production/schema/ProductionSchema.ts), [`ProductionLineSchema`](../production/schema/ProductionLineSchema.ts)).
- Each Line owns its inputs, required `outcome` plan, fixed `runtimeMs`, presentation `ui`, optional Artwork and optional `available`, `runWhile` and `visible` Conditions.
- An empty Sequence (`{ type: "sequence", outcome: [] }`) completes without effects.
- Jobs address the recipe by its Line UID as `productionUid`.
- Line inputs are passive; explicit starts and Tick-owned paid work own execution.
- Optional Line `artwork` references Artwork for display only.
- [game.md](../../../wiki/_internal/engine/game.md) owns start, payment, Job lifecycle and Board progress.

### Material inputs

- A Line input is exactly [`input.MaterialSchema`](../production-input/schema/MaterialSchema.ts): one selector, one explicit Board distance, one exact positive quantity.
- All material inputs consume. Start requires complete supply, then destroys the whole disjoint Board cohort and its owned Inventories atomically with Job creation.
- Overlapping selectors use one disjoint allocation; each identity fills at most one input.
- A source owning a Job remains eligible; consuming it aborts that work without refund or completion Outcomes.
- A Job is already paid: completion, cancellation and output retry never refund or charge again.
- There is no buffer, delivery or reserved location.

### Tools and Counter requirements

- Reusable tools are ordinary `range` Rules on Run while with `min` equal to the needed count; they are not allocated.
- Separate tool Rules may share witnesses, and busy tools count. Use `far` to exclude an owner-matching origin.
- Counter requirements belong in Available (start) or Run while (ongoing); signed changes belong in completion Outcomes.

## Outcome plans

- [`OutcomeSchema`](../outcome/schema/OutcomeSchema.ts) is the strict union of operations. Every operation may carry one optional owner-local `available` Condition UID.
- [`OutcomePlanSchema`](../outcome/schema/OutcomePlanSchema.ts) owns the forms: Sequence `{ type: "sequence", outcome }`, Rolls `{ type: "roll", roll }` and weighted sets `{ type: "roll-set", sets }`.
- Rolls and sets are nonempty. A weighted alternative is a sequence or rolls with its own `weight` and optional `available`; there is no nested weighted selection.
- Roll `chance` 1 skips the random draw.
- Production results, Intervals and interaction branches use these forms.
- All variants resolve against one pinned snapshot before ordered application; a later rejection rolls back the whole owning attempt.
- Graph and MCP report `outcomeForm` beside the complete authored JSON; a root Sequence has no alternative identity.

### Item, Replace and Remove

- [`ItemOutcomeSchema`](../outcome/schema/ItemOutcomeSchema.ts): `subject: "item"` requires an exact `itemUid` and quantity; `subject: "self"` admits neither.
- `placement` is `drop` or `random`. Optional `destination` ([`DropDestinationSchema`](../outcome/schema/DropDestinationSchema.ts)) is parent, previous, a global Space or an Inventory on Self or the interaction target.
- Spawn Drop may instead set `target: { type: "position", spaceUid, x, y }` in a global Space; `target` and `destination` are mutually exclusive.
- A positioned Drop validates the Space's initial dimensions and uses the cell as the nearest-empty anchor; the whole quantity must fit, and spawning never triggers Apply/Receive or Swap.
- Self and Random admit no target. Self cannot enter its own Inventory.
- `interaction-target` is valid only in Apply/Receive; Target Self into the receiver's Inventory rejects.
- `parent` requires an Item-owned Inventory origin; the live owner's cell is the anchor. Otherwise it fails with `DropDestinationUnavailableError` `missing-owner`.
- Explicit destinations initialize transactionally and use their geometry center as the anchor.
- `replace` requires an exact `itemUid`; it retires Self and creates a fresh identity at the released cell. Later operations on retired Self are no-ops.
- Remove addresses exact Self only, destroying it, its Inventories and its work without refunds.

### Order, Time, Playlist and Atmosphere

- Order `{ type: "order", target, productionUid }`: target is exact Self or an [`ExactItemTargetSchema`](../item-query/schema/ExactItemTargetSchema.ts) query; `productionUid` addresses a recipe on the target definition.
- Admission validates the target definition and recipe; neither can be deleted while referenced. Self is the actual execution subject. [game.md](../../../wiki/_internal/engine/game.md#order) owns the start.
- Time `{ type: "time", time }` assigns the absolute world clock; it is never a duration. [game.md](../../../wiki/_internal/engine/game.md#world-time) owns ordering.
- Playlist: see [Music and playlists](#music-and-playlists).
- Atmosphere `{ type: "atmosphere", atmosphereUid, duration }` selects an existing Atmosphere for the physical-origin Space; see [Atmosphere transitions](#atmosphere-transitions).

### Navigation destinations

- Navigation `space` uses [`SpaceDestinationSchema`](../space/schema/SpaceDestinationSchema.ts): global Space, `"previous"` or Inventory on Self.
- Inventory identity combines the exact live owner and definition; re-entry preserves it.
- Replace destroys the old owner's rooms; the successor initializes independent ones.
- Previous navigation without history skips; Previous Drop without history rejects.

## Move Outcomes

- [`MoveOutcomeSchema`](../outcome/schema/MoveOutcomeSchema.ts) owns the shape and per-invocation meaning; omitted `target` means Wander.
- Move requires actual Item Self and is available only in Production and Interval plans.
- Apply/Receive branches reject Move in every plan form; a Move contact may still trigger one ordinary Apply/Receive.
- Canonical admission validates the target selector at its exact Outcome path; referenced Items and Groups cannot be deleted.
- Move keeps no selection state in Runtime or State and has no catalogue or profile.
- [game.md](../../../wiki/_internal/engine/game.md#ordered-application-and-move) owns routing, contact and rollback.

## Interactions

- Item `interactions` ([`InteractionSchema`](../item-apply-receive/schema/InteractionSchema.ts)) is an ordered nonempty list with locally unique UIDs.
- `dragged` and `receiver` are independently optional [`InteractionBranchSchema`](../item-apply-receive/schema/InteractionBranchSchema.ts) plans with an optional participant-local `available`.
- A branch gate checks that participant as Self and rejects the whole interaction when it fails.
- The first matching Apply precedes Receive. Both plans resolve against one pinned pre-interaction snapshot and settle atomically in owner-first order.
- Conditions resolve on the binding owner's definitions; Counter reads and changes use the branch's exact live participant.

## Intervals

- Optional `interval` ([`IntervalSchema`](../item-schedule/schema/IntervalSchema.ts)) is a nonempty ordered list of direct Outcome plans with owner-local `uid`, `intervalMs` and optional `available`.
- Intervals own no Lines, inputs or saved selection. Entries repeat independently.
- Available is checked once per pulse; unavailable, blocked, success and no-op all consume the pulse.
- One-time behavior needs real authored state or explicit owner retirement.
- Runtime keeps only `schedule[uid] = { remainingMs }`.
- Replace gives a fresh identity whose intervals start at full period; Remove and Replace stop the retired identity's intervals.

## Board queries

- [`DistanceSchema`](../item-location/schema/DistanceSchema.ts) owns Chebyshev distance names.
- Every living Item occupies a Board cell. A query has one selector and one required distance ([`QuerySchema`](../item-query/schema/QuerySchema.ts)).
- Rule queries also accept `spaces`, observing every matching live Board identity across global and Inventory instances.
- Conditions count busy Items and include the origin when the distance does.
- Material selection uses Board-only queries, excludes its consumer and stays in its origin instance.
- Board-relative Rules require a physical Board origin.
- Count ranges ([`RangeSchema`](../production-condition/schema/RangeSchema.ts)) need at least one bound and `max >= min`. Item Outcome quantity requires both bounds.

## Spaces

- Required `config.spaces` stores named definitions ([`SpaceSchema`](../space/schema/SpaceSchema.ts)); a definition has no global/Inventory mode.
- UIDs and occupied cells are unique; initial Items reference existing Items and occupy enabled cells.
- `mask` lists distinct disabled cells inside the dimensions; at least one cell stays enabled.
- `meta.defaultSpaceSize` seeds new definitions only; it is never runtime geometry.
- `start.currentSpaceUid` selects the initial global instance and the home used for forced return when the viewed Inventory is destroyed. Keep home safe; return uses its active definition without reset.
- `start.initialSpaceUids` is the explicit ordered global initialization list.
- Initial references use Space UIDs; live commands use exact instance IDs.
- Navigation, Inventory, transport, Item placement, `in-space` Rules, resets and startup references are validated and guard deletion with exact provenance.
- Item deletion is blocked by definition placements unless forced.
- Each initialized cell creates one Item; authored quantities count separate Items.
- Spaces own identity, geometry, initial placements and Atmosphere; gameplay logic belongs to Items.
- [game.md](../../../wiki/_internal/engine/game.md#space-definitions) owns instances, reset and persistence.

### Geometry admission

- Readers neither migrate nor clamp dimensions.
- Shrinking removes mask coordinates beyond the bounds; out-of-bounds initial Items reject.
- Complete candidates validate dimensions, mask and placements together.
- No mutable per-instance mask exists.
- Save loading validates occupants against the active definition's current geometry and rejects invalid state without relocation. Authors must account for existing saves when changing geometry.
- Studio form Save projection of disabled-cell placements is described in [authoring-spaces.md](../../../wiki/_internal/studio/authoring-spaces.md).

## Materials

- Required `config.materials` is the reusable catalogue ([`MaterialSchema`](../artwork-material/schema/MaterialSchema.ts)) with unique immutable UIDs.
- Every Material image reference, including data maps, must identify Artwork.
- Item `artwork.materialUid` selects a Material UID, never a resource UID; Production icons, cursors, Markdown and roles reference resources directly.
- A referenced Material cannot be deleted; Material references and maps participate in Usage and guarded deletion, including unused Materials.
- Scalar maps are linear data sampled from the red channel without gamma decoding.
- Emission, bloom and Glow are visual: they stay visible in darkness and never create Engine light, change hit geometry or cast-shadow silhouettes.
- Glow draws additively above the lit world and below UI, so it can visibly brighten neighbours; it stays complete across holes and Board bounds.

### Generated bake resources

- Material Save owns `Material.baked` ([`MaterialBakeSchema`](../artwork-material/schema/MaterialBakeSchema.ts)); authors never edit it.
- `baked.resources` maps channel names (`mask`, `surface`, `transmission`, `bloom`, `glowBloom`) to generated `material` resource UIDs.
- Bodies are `material/<uid>.bin` in source and `<uid>.bin` in Build; filenames carry no channel meaning.
- Generated resources stay out of pickers and direct resource mutations; deleting the Material retires them.
- Build validation and Game admission require type `material` for each provided companion.
- Companions are best-effort like `.pack` bodies: a missing one omits its effect and keeps the base Artwork.
- A Material with translucency requires its transmission body when prepared.

## Item Artwork

- [`ArtworkSchema`](../item-definition/schema/ArtworkSchema.ts) owns base Material, shared `scale` and ordered `alternatives`.
- Each alternative's Condition belongs to the Item. The first active Condition selects the complete Material; otherwise the base.
- Board and live Item Detail share one native selection over the committed world, subject and origin; static previews use the base Material.
- Appearance Conditions never stop Production or change identity, Counters, Jobs, Inventory or lighting.
- Canonical admission and deletion guards cover every variant Material and Condition; Build preserves all variants.
- Scale changes only the drawn image: occupancy, hit geometry, reach and resolution are unchanged.
- The unscaled base canvas bottom-center sits at the projected cell front tip; scale applies around that canvas center. Transparent padding is part of the image.

## Item lighting

- Optional Item `lighting` ([`ItemLightingSchema`](../item-definition/schema/ItemLightingSchema.ts)) is independent of Material emission.
- Omitted lighting means a passive shadow caster with zero offset and `#241B30` contact shadow.
- A cast shadow blocks only its own source's light, never ambient or another source.
- The contact shadow (`occlusionColor`) is independent of `shadow`; white disables it.
- Optional `source` ([`PointLightSchema`](../lighting/schema/PointLightSchema.ts)) radius is the outer zero-light boundary; [`LightFalloffSchema`](../lighting/schema/LightFalloffSchema.ts) owns the profile.
- `intensity` is peak power, not integrated energy; changing profile can change total brightness.
- Gameplay never reads numeric light; see [Environment Rules](#environment-rules).

## Atmospheres

- Required `config.atmospheres` holds `{ uid, title, lighting }` ([`AtmosphereSchema`](../atmosphere/schema/AtmosphereSchema.ts)) with unique immutable UIDs.
- Every Space selects one through required `atmosphereUid`; Spaces may share one. Referenced Atmospheres cannot be deleted.
- Runtime uses the active definition's Atmosphere or the instance's explicit override.
- [`AtmosphereLightingSchema`](../atmosphere/schema/AtmosphereLightingSchema.ts) owns `shadowCapacity`, `phases` and `backgroundPeriod`.
- An empty timeline supplies darkness; a single phase applies all day.
- A source cannot suppress its own shadows; shadow capacity never changes exposure.
- Authored colors are sRGB hex decoded to linear light.
- Artistic boosts (item tint, saturation, bloom, ceiling) never enter shadow fill or Engine light facts.

### Timeline phases

- [`AtmospherePhaseSchema`](../atmosphere/schema/AtmospherePhaseSchema.ts): UID is immutable and unique within the Atmosphere; Rules keep the Atmosphere/phase pair when title or time changes.
- Phase times are strictly ascending daily minutes; each blend must fit between the preceding phase and its time, including across midnight.
- A phase is fully established at its time; outside a blend the preceding frame holds; duration zero cuts.
- A nonzero blend uses one linear progress across the whole scene, including Background, fog and Board AO.
- Saturation is weighted by ambient and each source's incident luminance; it never changes physical light.
- Optional `body` enables a clock-derived Sun/Moon: Sun shadows move from right at 06:00 through behind at noon to left at 18:00; the Moon repeats 18:00–06:00, crossfading over 90 minutes at 06:00 and 18:00. No direction is authored.

### Atmosphere transitions

- An Atmosphere Outcome targets the physical-origin instance, independent of navigation.
- `duration` is 0–1440 game minutes; zero applies immediately; nonzero uses a left-to-right front.
- Reapplying the current target is a no-op. A different target completes the prior one and restarts from it; there is no queue.
- Runtime keeps the sparse `atmosphereBySpace` map; only accepted simulation steps advance it. Reset clears it; destruction removes it.
- [game.md](../../../wiki/_internal/engine/game.md#space-outcomes) owns lifecycle and ordering.

### Background, fog and Board AO

- [`AtmosphereBackgroundSchema`](../atmosphere/schema/AtmosphereBackgroundSchema.ts) is a decorative layer below the Board, visible around it and through holes.
- No Item lamp, shadow or gameplay cell affects it, and its emission creates no Engine light.
- Background parallax is a quarter-depth projection of the real camera; there is no separate camera state.
- `backgroundPeriod` drift advances only with accepted simulation; Studio edits it as seconds at normal speed (160 s per game hour).
- Background Material references participate in admission, guarded deletion, Usage, Graph and Build, including hidden appearances.
- Fog ([`AtmosphereFogSchema`](../atmosphere/schema/AtmosphereFogSchema.ts)) and Board AO (`boardOcclusionColor`) are presentation only and contribute no light facts.
- Game draws Board AO only when the Shadows graphics setting is on.

## Item Counters

- Required `config.counters` ([`CounterSchema`](../counter/schema/CounterSchema.ts)) is the project `{ uid, title }` catalogue; titles need not be unique and renaming rewrites nothing.
- Item `counters` ([`InitialCounterSchema`](../counter/schema/InitialCounterSchema.ts)) is new-instance equipment only; at least one bound, `min <= max`, and the initial within the bounds.
- [`CounterNumberSchema`](../counter/schema/CounterNumberSchema.ts) owns hundredths precision; TS and C++ reject nonfinite or out-of-range input before rounding.
- Runtime `counters` ([`CounterStateSchema`](../counter/schema/CounterStateSchema.ts)) are validated against the catalogue and their own bounds, not the Item's initial set; hydration never clips or reinitializes.
- Numeric Counter Rules require present state on the actual Self for every numeric read; absence makes the complete Condition false, even beneath NOT.
- `has-counter` tests presence only and adds no prerequisite.
- Rules and Outcomes may select any catalogue Counter, declared initially or not.
- Counter Outcome applies a signed delta saturating at the actual bounds; absence and retired Self are no-ops.
- Transfer Counter copies value and bounds from the Self retired by an earlier successful Replace in the same plan to its successor; it never rebinds Self or crosses plans. [game.md](../../../wiki/_internal/engine/game.md#counters) owns ordering.
- Apply/Receive Counter uses act on the branch's exact participant, with Item, Group or Any selectors.
- Deletion guards protect catalogue references in initial equipment, Conditions and Outcomes. Project form drafts never carry Counters.

## Availability and visibility

- Missing `available`, `runWhile` or `visible` is unconditional; there is no Constant Rule or Always/Never definition.
- An invalid supplied reference is an error.
- Production Available permits only new starts; Run while must pass at start and throughout paid work, pausing while false. Visible controls presentation only.
- Interval, interaction-branch, weighted-alternative and Outcome gates are one-attempt checks.
- Gate results are never saved in Jobs.
- Graph and MCP record only supplied references; absent ones create no facts or edges.

## Reusable logic

- Each Item owns `conditions` ([`ConditionSchema`](../condition/schema/ConditionSchema.ts)): `{ uid, title, root }` where root is one Rule ([`RuleSchema`](../rule/schema/RuleSchema.ts)) or an AND/OR group with optional NOT and ordered nonempty children.
- Condition UIDs are unique on their owner; group UIDs are unique across that owner's Conditions.
- Gates resolve a Condition on their authored owner; there is no cross-Item logic lookup.
- Rule kinds: `range`, `pattern`, numeric Counter, `has-counter`, `in-space`, `time` and `atmosphere-phase`.
- Exists and exact counts are `range` Rules (`min: 1`; equal bounds); there are no separate variants.
- Each Rule has optional `not` and one optional English blocking `hint`.
- Canonical Item Save rejects missing local Condition targets and missing Rule-selected Items.
- Deleting an Item, even with Force, rejects while another Item's Rule references it; its own logic goes with it.
- Graph keeps owner-qualified references and never evaluates Conditions. Rule references are requirements, never flow sources.

### Pattern

- [`PatternRuleSchema`](../rule/schema/PatternRuleSchema.ts) owns cells and offsets; X right, Y down, with no rotation or mirroring.
- `"empty"` includes positions outside the Board or its mask; positive requirements there fail.
- Pattern observes direct occupants of the origin's exact Space instance in the pinned world.

### Environment Rules

- `time` compares the world clock with inclusive bounds; min above max crosses midnight; equal bounds match exactly.
- `in-space` compares the origin instance's active definition with `spaceUid`; global and Inventory instances of that definition both match.
- `in-space` needs an explicit valid origin and initialized instance; missing ones are errors even in short-circuited branches.
- `atmosphere-phase` targets the origin instance or a named global instance; a named instance must exist and is never initialized by observation.
- Omitted `phaseUid` compares only the effective Atmosphere; an explicit phase is the last one reached at the pinned time, cyclically.
- An Atmosphere change makes its target active for Rules immediately, even during the visual handoff.
- Rules never compare light amounts. To require an active lamp, author its lit state as an Item or Group and query it with explicit reach.

### Evaluation and hints

- A failed Condition explains itself with the first blocking Rule that has a hint; NOT reverses which outcomes explain failure.
- Missing numeric Counter state makes the Condition false before AND/OR/NOT; the explanation prefers the first such Rule with a hint.
- Static reference failures stay ordered data: earlier context failures win, and an invalid later alternative still rejects before short-circuiting.
- Time needs no Item; spatial facts need a live Space and cell; Self Counter facts need an exact subject.
- Nested interaction Outcomes may supply pre-effect `contextRuntime` for geometry, subject existence and environment; query identities and time keep the pinned snapshot.
- Runtime callers pass the authored owner's definitions explicitly; a transformation cannot switch scope to a replacement's definitions.

## Authored outcome optimization

- [`optimizeGameConfigFn`](../../../@studio/src/game-config/fn/optimizeGameConfigFn.ts) is pure and idempotent and never evaluates Runtime facts.
- Certain rolls become an ordered Sequence. An ungated singleton weighted alternative becomes its Sequence or Rolls.
- Condition groups with one child collapse, carrying NOT to the child and keeping the Condition UID and hints.
- Availability references, multiple alternatives, weights, chance below one (including zero), leaf order and failures stay intact.
- Interval plans keep their authored form.
- Studio Items **Optimize** applies it to the whole catalogue in one revision-guarded write; an optimized catalogue produces no write.
- Build validates the original config first; source diagnostics keep original paths. Build never persists the rewrite.

## Dependency shape

- `game-value` imports only Zod. It owns scalar meaning, not an aggregate, role, lifecycle or behavior.
- Config, Item, Location, Production, queries and other contracts may compose those scalars directly.
- `game-config → item-definition + artwork-material + game-start + space + group + game-value + item-location + sfx-event` because `GameConfigSchema` is the completed aggregate.
- `item-definition → production-line + production + outcome + item-schedule + item-apply-receive + game-value` because Item capabilities embed those contracts.
- `game-config` owns values only; it imports no source, validation, compiler, Studio, renderer, route or Electron behavior.
- Do not put an aggregate schema or domain policy into `game-value` to flatten a graph edge.
- Validation executes Item, location, production and start policies; the compiler executes source/resource reads; runtime consumers parse completed values. Name the layer in architecture prose.
- [`GameConfig`](type/GameConfig.ts) exposes `itemById` and prepared Spaces; catalog keys are definition UIDs. The native [Catalog](../../../@engine/src/catalog/service/catalog.hpp) owns runtime definition lookup.

## Changing this island?

Likely affected:

- Generated project JSON Schema and source admission.
- Semantic validation and diagnostic variants.
- CLI validation/build, Studio Build and game-directory admission.
- Studio authoring forms and every current-format writer.
- Runtime and Graph when the completed Config shape or semantics change.

Changing a `game-value` scalar has a wider blast radius: follow every direct schema consumer, generated JSON Schema, persisted reader and external writer.

Usually not affected:

- Game Session disposal, Tick timing or installed Game lifecycle for a source-only change.
- Studio write mechanics when the portable body path set is unchanged.
- Three.js lifecycle and interaction when completed runtime facts are unchanged.

A portable filename, persisted schema, compatibility or provenance change crosses into [`version.md`](../../../wiki/_internal/engineering/version.md) and the [Studio persistence map](../../../@studio/main/studio-project/README.md).
