# Saved project authoring

Read the current project revision before editing, use focused Item, Line, and Space tools, and use `schema` with `format: "text"` for compact write shapes or `format: "json"` for exact JSON. Use `knowledge_search` to find a workflow, then request its authoring topic excerpts. For Board authoring, find a Space with `space_collection`, inspect its map and free cells with `space_read({ format: "text" })`, edit individual placements with `edit_space_cells`, and assign a starting Space with `set_start_space`. A stale revision requires a fresh read.

## Item Diagnostics

Hint: item_diagnostics warnings advisories payment Counter live gate Default Production bounds report export

Use `item_diagnostics({ itemUid })` before changing a surprising configuration. It returns readable text only: findings, reasons, exact source JSON Pointers, practical remedies, accepted project revision and a canonical-config SHA-256 snapshot. No JSON report or `structuredContent` is provided. It uses the same analysis as Studio **Item → Explore → Diagnostics** and that tab's full `.txt` export. Accepted memory revision is not confirmation of disk autosave.

The checks cover missing authored Default for Simple Production UI / Default Production trigger, Production Counter payments also read by a live Line Enable/Disable gate, and invalid Counter bounds under explicit assumed activations. A configured but temporarily hidden/unavailable/running/unaffordable Default is not missing. Full Production UI with Open needs no Default. Live-gate advice follows Item-local Conditions/RuleSets/Rules and exact Counter namespaces, preserving AND/OR/NOT/veto uncertainty. Self/self is exact; query overlap is possible, never an assertion that the selected payer makes the complete gate fail. Show/Hide and immediate consumers do not control Production continuation. Remove a redundant live affordability gate only when ongoing balance is not intended; Counter Input already checks/pays at start.

Bounds advice reuses canonical arithmetic for the first 32 distinct selected Conditions alone (UID order) and all selected Conditions together; Influences sharing a Condition switch together. Each finding states its assumed activation and selected changes. Conditions, dependency triggers and other combinations are not evaluated, and contradictory/equivalent Conditions are not solved. The assumed state may be unreachable. Valid feedback, saturation and ordinary insufficient funds are not errors. This report does not establish release safety for every used bound combination.

Page defaults to 1, limit to 10 (1–25). Copy both `revision` and `snapshotId` into later page requests to reject stale content, including same-revision external Refresh. Read the displayed range/total and next-page instruction. A paged finding shows up to eight source paths with an explicit omitted count; export from Studio for all sources. Pages exceeding 32 KiB fail without partial output; lower the limit or use that export. Relevant accepted edits and Refresh produce a fresh report; gameplay and unsaved drafts are not analyzed. No supported findings means only that this catalogue found no pitfalls, not that gameplay is safe or complete. Fixes use normal revision-guarded authoring; Diagnostics never fixes content, blocks Save/Build or advances the Board.

## Reusable logic catalogues

Hint: item_section_read edit_item_sections ruleSets conditions embedded influences local owner UID

Start a small change with `item_section_read({ itemUid, section: "conditions", uid })`; omit `uid` to discover that section's definitions. It returns only `{ itemUid, revision, section, uid?, value }`. Inspect registered `RuleSchema`, `RuleSetSchema`, `ConditionSchema` and `InfluenceSchema` with `schema`, then use `edit_item_sections` to change one local definition and its uses together; replace `counters` or `production.lines` records to edit their embedded Influences. Peers stay without being read or resubmitted. These are Item-local catalogs; `edit_project` does not author them and there are no global logic catalogs. Full `item_read` and whole-array patches remain available for broad work.

Anonymous Rules combine with AND inside a named RuleSet. A named Condition embeds complete RuleSets with OR; each group has independent whole-group NOT after primitive NOT and AND. There is no Item/Space root RuleSet catalogue. Group UIDs are unique across the owner's Conditions, preserving existing Graph and hint identity. An Influence references a Condition on that same Item. Every gate resolves on its owning Item. Influence objects live inside one Production row or Counter, with UIDs local to that exact consumer; equal UIDs elsewhere are unrelated. Primitive/group NOT preserves the hint selected before negation. Rule queries may reference other Items. Missing local references reject before publication. A RuleSet on another Item blocks deletion of its queried Item, including Force; remove that authored Rule reference first. An Item's own logic is removed with it and does not block its deletion. Production consumes duration multipliers or signed millisecond adjustments; Counters consume bound multipliers/adjustments. Each consumer validates compatible change types.

## Focused Item sections and atomic bindings

Hint: item_section_read edit_item_sections Counter RuleSet Condition Influence Reaction Production Interval Lifetime Default bind-line atomic batch ordering clear preserve

Read `urn:serakki:schema:mcp:edit-item-sections-input` through `schema` before writing. Both tools require exact `itemUid`; equal Counter/Logic UIDs on different Items are independent. Read sections are `counters`, `conditions`, `reactions`, `production`, `production.lines`, `interval`, `interval.lines`, `lifetime`, `lifetime.lines`. A missing optional section returns `value: null`; a requested unknown UID fails. On collections, `uid` selects one definition, including a Production's own UID. Timer pool entries use their local `lineUid` as identity. Singleton capabilities do not accept `uid`. Standalone Lines retain `item_lines`/`item_line_json` and their existing write tools.

`edit_item_sections({ input: JSON.stringify({ itemUid, revision, operations }) })` accepts 1–20 operations on one Item:

| Operation | Payload and meaning |
| --- | --- |
| `create` / `replace` | `{ operation, section, value }` for one collection definition. `value` is the complete canonical definition with its UID, or `{ lineUid, weight }` for a timer pool. Create appends an unused caller-supplied stable identity; replace requires the existing identity and retains its position. |
| `delete` | `{ operation: "delete", section, uid }` removes exactly one existing definition/reference; it does not cascade. |
| `order` | `{ operation: "order", section, uids }` supplies every current identity exactly once. It preserves definitions and rejects incomplete, duplicate or unknown identities. |
| `configure` | `{ operation: "configure", section: "production", maxQueueSize }`, or `section: "interval", intervalMs`, or `section: "lifetime", durationMs`. Changes only that scalar and preserves the pool; an absent capability is created with an empty pool. Configure it before adding its first reference in the same batch. |
| `clear` | `{ operation: "clear", section: "production" | "interval" | "lifetime" }` removes the existing capability and its bindings, preserving standalone Lines. An absent target rejects. |
| `bind-line` | `{ operation: "bind-line", lineUid, enable?, disable? }` changes the supplied local Conditions on an existing Line; at least one is required. Omitted bindings, inputs and Outcomes stay exactly as authored. |

Omitted sections and peer definitions are preserved. A `replace.value` replaces the **entire selected definition**: omitted optional fields are removed, and canonical defaults apply (for example Production `default` becomes false when omitted). Nested arrays/objects in that definition are complete values. `null` is not a field patch here; use `delete`/`clear` for explicit removal. Deleting the final optional collection entry leaves `[]`. Use ordinary `edit_item` when intentionally replacing/clearing a whole top-level field.

Read/change one Counter without echoing its peers:

```js
const current = jsonDocument(await item_section_read({ itemUid, section: 'counters', uid: counterUid }));
const response = await edit_item_sections({ input: JSON.stringify({
  itemUid, revision: current.revision,
  operations: [{ operation: 'replace', section: 'counters', value: { ...current.value, title: 'Energy' } }]
}) });
if (response.isError) throw new Error('Counter edit failed');
const revision = response.structuredContent.revision;
```

Create a Condition and its RuleSet and attach an existing Line in one commit. Caller-chosen new UIDs allow forward references; choose unused identities inside this Item. Production UIDs still follow canonical project uniqueness.

```js
await edit_item_sections({ input: JSON.stringify({ itemUid, revision, operations: [
  { operation: 'bind-line', lineUid, enable: 'condition:ready' },
  { operation: 'create', section: 'conditions', value: {
    uid: 'condition:ready', title: 'Ready', ruleSets: [{
      uid: 'ruleset:ready', title: 'Ready', not: false,
      rules: [{ type: 'constant', value: true, not: false }]
    }]
  } }
] }) });
```

Operations build one final candidate; intermediate dangling references and temporary duplicate Defaults are not published or semantically validated. Transfer Default by replacing its old and new Production rows in the same batch; update one timer reference without resending its pool; remove an embedded Influence and its now-unused Condition in one batch. Final Item schemas, local references/deletion checks, Counter constraints and consumer capabilities remain authoritative. The repository rechecks revision under its existing lock and publishes once, followed by one Studio invalidation/Board reset and normal autosave. Invalid/stale input publishes nothing. Reads use accepted state, never an unsaved draft; a concurrent writer can overtake a receipt.

Success is readable text plus `structuredContent: { status: "success", revision, itemUids, changes }`. Each `changes` row contains `operation`, `section`, and exact addressed `uids` in operation order (empty for singleton capability changes); deleted identities remain included. This describes accepted request targets, not a net-diff or full Item dump. Errors have no success receipt. See `urn:serakki:schema:mcp:item-section-mutation-receipt`. For a multi-Item change or simultaneous creation/removal of standalone Line definitions and their consumers, keep using the existing broad `edit_items` candidate workflow; focused Line tools are unchanged.

### Pattern cells

Hint: Pattern PatternRuleSchema cells dx dy neighbors offsets arrangement

Use `PatternRuleSchema` for `{ type: 'pattern', cells: [{ dx: -1, dy: 0, expect: { type: 'item', itemUid: expectedItemUid } }], not: false }`. Author one to eight filled neighboring cells: `dx` and `dy` are integers from -1 to 1, (0,0) is forbidden, and offsets must be unique. X increases right and Y increases down. Each `expect` is one Item/Group/Any selector, `'empty'` or `'occupied'`; omit unconstrained cells. Selectors describe the expected definition at that exact offset, never a collection to deliver or consume. All authored cells must match direct Board occupancy in the operation's pinned origin Space; an off-board or masked cell is empty; whole-Rule NOT reverses the final result. Optional `hintTrue`/`hintFalse` explain the result before NOT.

Replace the owning Condition through `edit_item_sections`, retaining its other groups and Rules. Missing expected Items or empty referenced Groups reject publication. An exact Item expectation in another Item's Pattern blocks ordinary and Force deletion of that Item; edit those cells first. A Group expectation blocks removal of its final member, while retaining another member permits deletion. Repeating the same Item at several offsets is valid and retains separate graph/SQL source occurrences. Occupancy literals reference no Item. Inspect `RuleSchema` for the common fields and `PatternRuleSchema` for canonical cell validation.

## Item groups and selectors

Hint: groups GroupNameSchema SelectorSchema item_groups edit_items membership materials Apply Receive Any

Each Item may have optional `groups: ['Colored Orbs', 'Glass']`. Names are trimmed, nonempty, case-sensitive strings of at most 80 characters, unique within that Item. Current memberships are the complete source of the project group list; there is no group UID or separate mutable catalog. Discover membership through Item JSON or `sql_schema` and `item_groups`. Read complete Items before replacing their group arrays, preserve unrelated memberships, and use ordinary revision-guarded `edit_item` or `edit_items`.

`SelectorSchema` accepts `{ type: 'item', itemUid: exactItemUid }`, `{ type: 'group', group: 'Colored Orbs' }` or explicit `{ type: 'any' }`. The same selector is available to ordinary presence/count/range Queries, Pattern cells, material inputs, Drop targeting and both Apply/Receive directions. Any matches a present Item in the consumer-selected population; it changes no reach, held-material, visibility, order, actionable or self-exclusion policy, and never matches an empty Pattern cell. Counter queries still select one exact Item because `counterUid` belongs to that definition. Spawn/Replace results also require one exact Item UID. No selector accepts a list, group intersection, nesting or boolean expression.

Removing the final member of a referenced group rejects canonical publication. A coordinated rename must update all memberships and references together through one `edit_items` batch at the current revision; changing one string has no implicit cascade. Groups are definition membership, not runtime identity merging. Existing distance, direct-Board material eligibility and deterministic allocation rules still apply. Separate Condition facts may be witnessed by different runtime Items.

## Atmospheres and Space assignment

Hint: atmosphere_collection atmosphere_read create_atmosphere edit_atmosphere delete_atmosphere atmosphereUid Space

Atmospheres are reusable named definitions with immutable UIDs. Use `atmosphere_collection` to discover them, `atmosphere_read({ atmosphereUid, format: "text" })` for their Space assignments and exact Item/Space time-fact Rule uses or `format: "json"` for the complete definition and current revision. `create_atmosphere({ revision, title, lighting? })`, `edit_atmosphere({ revision, atmosphereUid, title?, lighting? })` and `delete_atmosphere({ revision, atmosphereUid })` use the normal revision guard. Creation without `lighting` constructs the outdoor day/night preset; edit preserves omitted fields and replaces a supplied lighting object completely. Read the full current definition before replacing it. Deletion rejects while any Space assignment or time-fact Rule references the definition.

Every Space requires an existing `atmosphereUid`; discover it before `create_space` or `edit_space`. Space replacement resets any temporary runtime atmosphere override. Definitions require strict `off`, `fixed` or `cycle` lighting with `shadowCapacity` (0.05–64); Off also requires `maxBrightness` (0–1). Fixed requires `frame`; Cycle requires `day`, `night`, `dawn`, `noon`, `dusk`, `midnight`, `timing` and `sweep`. All frames require `maxBrightness` (0–1, surface ceiling) and independent `board`/`items` color and intensity, `bloom` (0–4: optical world glow, 0 disables it) and `saturation` (0–2: grayscale/original/vivid at 0/1/2). Saturation grades the visible Board and Item artwork along both clock and command fronts. Local sources supply their own required `saturation` (0–2), blended with ambient by incident linear luminance. This lets lamps restore color to night or desaturate daylight; incident energy stays unchanged. Day/Night/Fixed may also supply `body: { angle, strength }`; peaks cannot. Read `AtmosphereLightingSchema` before complete replacement. A fixed interior example is `{ type: "fixed", shadowCapacity: 1, frame: { maxBrightness: 0.7, bloom: 0, saturation: 0.8, board: { color: "#7674A8", intensity: 0.2 }, items: { color: "#7674A8", intensity: 0.08 } } }`.

Cycle Timing sets four ordered non-overlapping windows in game minutes. Each point follows night→dawn→day, day→noon→day, day→dusk→night or night→midnight→night. `timing.{midnight,dawn,noon,dusk}` each requires `{ time, duration, width }`: time/duration are game minutes and width is 0.05–1, independently sizing that phase’s peak band. Width 1 spans the Board, 0.5 is half as wide; smooth entry/exit ramps surround the peak. The complete passage stays within the phase duration at every width. `sweep: { angle, irregularity }` sets the common Board-relative direction: null angle is uniform (width ignored), 0° left-to-right, 90° top-to-bottom; irregularity is 0–0.5. Angle uses physical Board proportions, including wide Boards. Night lowers ambient; each frame’s maxBrightness bounds combined surface highlights before Atmosphere bloom and interpolates with the same clock and command fronts. Bloom follows each frame and travelling front, affects lit ground/artwork without badges/progress, preserves original alpha and adds no incident light. Sun/Moon shadows remove ambient light only; local lights fill them. Shadow capacity suppresses local shadows without changing source power or tint. Studio exposes every phase and front parameter directly. Engine environment commands persist target/progress per Space and advance with simulation; they do not rewrite project definitions. Weather particles remain separate work. Illumination Rules read incident light; time-fact Rules explicitly select a calendar definition.

Atmosphere Background: use optional `background` on Off, `frame.background` on Fixed, or one on each Cycle phase (`day`, `night`, `dawn`, `noon`, `dusk`, `midnight`). Read `AtmosphereBackgroundSchema`: `{ visible, color?, materialUid?, scale, illumination: { color, intensity }, maxBrightness, saturation }`. Omission is intentional black; hidden is black including emission/Glow; Material alpha reveals color or black. `scale` is tile width 0.5–16 Board cells at camera zoom 1; repeat is automatic. Phase timing and command transitions reuse existing owners. Background illumination is independent of Board/Items/Off, uses actual Material maps plus a decorative periodic material-space key field, and receives no local Item lamps/shadows or Engine light. Background-only Materials count as used and block deletion; their map resources remain guarded and built. `atmosphere_read` text lists each phase appearance, while JSON and ordinary guarded Atmosphere edits round-trip the complete value. Graph `background-material` retains each exact phase assignment to `material:<uid>` as a reference, never gameplay consumption.

## Artwork discovery and import

Hint: artwork_collection artwork_preview artwork_atlas artwork_import rename_artwork transparent alpha resource metadata

To inspect authored visuals, find exact Artwork UIDs with `artwork_collection`, then call `artwork_preview` for one image (at most 512 × 512 px) or `artwork_atlas` for up to nine images in input order. Previews fit their size limit without enlarging smaller Artwork. The atlas has at most three columns of 256 px transparent cells with visible outlines; set `showArtworkId` on any cell that needs its ID burned into the image. Both tools return a real PNG image block and a direct browser URL if your MCP client cannot show image content. Multiple atlas images can make the response large. The image URLs need no OAuth, contain no project ID, and always resolve against the project currently open in the Studio while the MCP listener runs. To add a ChatGPT-uploaded square image, call `artwork_import` with the host-provided top-level `file` object and the latest project `revision`. The tool downloads the temporary HTTPS URL, uses the ordinary Studio Artwork import (only square dimensions are checked; inputs are converted once to lossless AVIF, while AVIF filenames preserve their source bytes), and returns the new Artwork UID and project revision. The supplied filename determines the initial title; use a meaningful filename or rename afterward. Use that Artwork UID in a Material, then assign the Material UID to Item `artwork.materialUid`. To give imported or existing Artwork a meaningful title, call `rename_artwork({ artworkId, title, revision })` with its exact UID and the latest revision from `project` or `artwork_collection`. It trims whitespace, requires a non-empty title, and writes only resource metadata; image bytes, UID and references stay unchanged. Missing or non-Artwork resources and stale revisions fail without a write. The result returns the UID, saved title and new revision. This authoring write refreshes the Studio and resets an existing Board runtime. Other resource imports and Artwork image replacement remain Studio/CLI operations; use `delete_resource` for deletion.

When a new game image is needed and you can use an image generator, generate it directly at the generator's native output resolution with a genuine transparent alpha channel. Keep that source resolution for import; the later game build applies its own Artwork size limit. Verify the actual output has transparency, not a painted checkerboard or opaque background. If native alpha is unavailable, report the limitation rather than treating a painted or extracted background as equivalent. Do not search Google or the web for images to copy or download into the game: their rights are not under the project's control, and borrowed visuals undermine a coherent game style. If generation is unavailable, reuse a suitable project-owned image or ask for one the author has the rights to use; do not substitute a web find.

## Materials

Required `materials` is a catalogue of `{ uid, title, artworkUid, normal?, roughness?, metallic?, specular?, emissive?, glow? }`. Discover its exact UIDs with `project_json`; write a complete replacement with revision-pinned `edit_project.patch.materials`, retaining unchanged peers. All seven image slots reference Artwork, not Image or Material. The optional normal slot is `{ artworkUid, strength: 0..2, influence: 0..1 }` and requires +X right, +Y up, +Z toward the viewer. The three optional scalar slots are `{ factor: 0..1, artworkUid?: UID }`: absent map means a constant; assigned map means linear red-channel data multiplied by the factor. Omitting any of the six channels disables it and removes its settings. New Studio Materials omit all six. Enable starts scalar values at roughness 0.65, metallic 0, specular 1; disabled scalar values resolve to 1/0/0. Without Normal/Roughness/Metallic/Specular, ordinary rendering uses flat lighting and still supports emission/bloom. Use factor 1 when first assigning a complete scalar map. Metallic colors reflection from the base Artwork; Specular weights dielectric reflection only. Base alpha owns the silhouette; map canvases must stay aligned. Optional `emissive` is `{ artworkUid?: UID, color: "#RRGGBB", intensity: 0..64, bloom: { intensity: 0..4, radius: 0..1 } }`. Its map supplies sRGB emission color and alpha masks emission intensity; black or transparent pixels emit nothing. Without a map, the constant color covers the base silhouette. Bloom radius is relative to the full original Artwork width. Emission and bloom remain visible in complete darkness and do not illuminate the Board or nearby Items; Item Lighting independently owns Engine light. Studio exposes Artwork, Normals, Roughness, Metallic, Specular, Emissive and Glow tabs. Optional `glow` is `{ artworkUid, color, intensity, offset: { x, y }, bloom }`, with the same color/intensity/bloom ranges as Emissive but a required map and offset axes -100..100 percent of one full tile. It emits independently of base alpha, surface Emissive and lighting, above world Items and below UI. Positive X moves right, positive Y down; 100 means exactly one tile independently of Artwork scale. Glow participates in neither shadow masks nor Engine light. Its map canvas aligns before this offset; grayscale white/gray/black provides full/partial/zero energy. Item `artwork.materialUid` selects one Material UID; cursors and Line icons remain ordinary Artwork references. Material references participate in typed validation, resource Usage, Build and guarded deletion even when no Item currently uses the Material.

Item `artwork` keeps the base appearance's `materialUid` and shared `scale`, with optional ordered variants stored as `alternatives: { conditionUid, materialUid }[]`. Pick Conditions from that same Item's local catalogue. For each live instance, the first active Condition selects the complete Material; otherwise the base Material. Static catalogue/reference previews use the base Material. Studio calls the base Material **Appearance**, the ordered collection **Variants**, each entry **Variant N**, and the common scale **Scale**. Standard Material and Condition pickers edit each Variant side by side. Move up/down changes the top-to-bottom selection order; edit predicates in the existing Logic sections. Use the ordinary revision-pinned Item artwork patch, preserving the base Material and scale. Appearance changes no identity, Counters, Jobs, Production, Inventory or physical lighting; Production has independent Conditions. All variant Material and Condition references are admitted and guarded. `item_collection` reports Appearance and ordered Variants as readable text; Graph `item-material` and `artwork-condition` preserve exact alternative source paths without runtime evaluation.

## Resource deletion and external-file Refresh

Hint: delete_resource refresh_project resourceUid revision Artwork Image Music SFX external files stale cache Refresh disk drafts Board

`delete_resource({ resourceUid, revision })` uses the exact resource UID and latest revision from `project`, `artwork_collection` or `audio_collection`. It removes the inventory entry in the accepted memory commit; autosave publishes the complete snapshot before deleting the obsolete body. Artwork and Image references must first be cleared explicitly; deletion rejects while they are used. Music deletion clears Item Music assignments and global playlist entries; SFX deletion clears matching events. Linked Notes are reconciled. Missing UIDs and stale revisions reject. Success reports UID, type and new revision, publishes the change and resets an existing Board. Prefer this tool to removing resource files externally.

For unavoidable external file edits, stop all Studio/MCP/CLI writes and finish the edits before calling `refresh_project({})`. Close/reopen alone does not guarantee that the process-owned repository catalog was reread. Refresh drains accepted writes, then loads source, resources and Notes from disk, discards **all unsaved Studio drafts** and save errors, and resets Board runtime even if `project.json` revision did not change. It does not merge concurrent edits. Keep the project identity (`meta.id`) unchanged. Navigation, another replacement, invalid disk source or unavailable renderer reject; timeout/cancellation can leave the outcome uncertain, so inspect current source/runtime before retrying. After success, reread `project` and relevant Item/resource discovery before any write or Board command.

## Project sections, audio and initial Spaces

Hint: project_json edit_project edit_project_layout audio_collection music sfx set_start_space remove_start_space playlist sfx events fallback dimensions revision

`project_json` returns the current revision and non-item config: metadata, resource roles, Materials, Music, SFX, Spaces and start assignments. Items, translation dictionaries and the file-schema reference are excluded; unconfigured optional audio sections are absent. Read complete Items through `item_read({ format: "json" })`, individual Spaces through `space_read({ format: "json" })`, and translations through `export_translations`.

`edit_project` accepts serialized input matching `urn:serakki:schema:mcp:edit-project-input`. Copy the revision from `project_json`. Supplied top-level sections replace their complete values; omitted sections stay unchanged. Preserve every unchanged value within a replaced section. There is no nested merge; `null` clears optional Music/SFX. The stable `meta.id` cannot change. Prefer focused Space and initial-Space tools to replacing whole `spaces` or `start` sections.

Find exact audio UIDs with `audio_collection({ type: "music" })` or `audio_collection({ type: "sfx" })`; both support pagination and Studio fuzzy search. Global Music uses `edit_project.patch.music.playlist`; named playlists use `edit_project.patch.music.playlists[playlistUid] = { title, tracks }` with exact Music UIDs. The Music patch replaces the complete Music configuration, so retain the global pool and peer named playlists when editing one entry. A Playlist outcome selects a named playlist by `playlistUid`, or restores the global pool when omitted. Editing playlist definitions does not itself issue a playback command. Item Music uses `edit_item.patch.music`; SFX assignments use `edit_project.patch.sfx.events`. Audio import and preview remain manual Studio operations; use `delete_resource` for deletion.

`edit_project_layout` changes only defaults for creating new Space definitions. `set_start_space({ spaceUid, revision })` enables eager global initialization for that named definition. `remove_start_space({ spaceUid, revision })` removes it from eager startup initialization; it cannot remove the current starting Space. `edit_project` replaces `start` as `{ time, currentSpaceUid, initialSpaceUids }`. These operations do not add a mode to the Space definition.

`validate_project` checks accepted gameplay semantics and resource references using Studio Build rules, returning readable diagnostics; `includeWarnings: false` returns only errors. It does not re-decode stored AVIF bytes. Authoring commits validate and publish canonical memory under the revision guard. Autosave writes the complete project snapshot in the background; desktop atomically replaces the JSON, while media operations have no aggregate rollback.

## Serapack translation exchange

Hint: export_translations missing patch_translations import_translations delete_translations JSON English cs zh-Hans translation language source fields

Studio authoring remains English. `export_translations({ language: "cs", format: "json" })` exports a complete translation document for Czech or Simplified Chinese (`zh-Hans`). `format: "text"` presents the same full sources for reading. Each entry addresses a Game field, Item UID, globally unique Line UID or Item-owned RuleSet UID; `ref` is human-readable context, `value` is the complete English source, and `translation` is the externally editable value. RuleSet hints use target `{ type: "ruleset", ownerItemUid, ruleSetUid, field: "hint" }` and their exact English value, independent of Rule order or true/false placement. The owner Item is required because the same local RuleSet UID may occur on different Items. Both hint fields from every embedded group are exported, including Conditions unused by behavior. Missing or stale translations export as blank.

Translate the complete document externally, read the current revision from `project_json`, then call `import_translations({ input: JSON.stringify({ revision, document }) })`. Resolve `urn:serakki:schema:mcp:import-translations-input` for the exact shape. Import validates project identity, exact source values and duplicate targets before replacing the entire imported language; other languages are preserved. Blank translations use English. Omitted rows remove previous translations, so never import a partial batch as a complete language. A fresh export omits deleted source fields; importing it removes those dead translations. Invalid or stale-source documents reject without a write. Large projects can use the same JSON file import/export on Project → Translations in Studio; there is no translation editor, extraction pipeline or automatic catalog synchronization.

For incremental MCP work, use `export_translations({ language: "cs", missing: true, limit: 20, format: "json" })`. JSON returns `{ revision, total, missing, returned, document }`: total live fields, total missing/stale-source fields, and a first batch of at most 20 entries (default 20; limit 1–20). Whitespace-only translations count as missing; a nonblank translation equal to English is valid. Full source and Markdown remain intact. Text format reports the same revision/counts and batch. Omitting `missing` retains the complete exchange format; `limit` requires `missing: true`.

Translate only that `document` and submit `patch_translations({ input: JSON.stringify({ revision, document }) })`. Resolve `urn:serakki:schema:mcp:patch-translations-input` first. A patch requires 1–20 nonblank entries and validates project, target, exact English source, duplicate slots and revision before one commit. Only supplied slots are replaced; omitted translations (including inert stale/dead entries) and other languages stay unchanged. Blank entries reject rather than delete. Never submit a partial batch to `import_translations`, which replaces the entire language. After each successful patch, request missing translations again from the beginning using its fresh revision; completed slots drop out, so no offset or cursor is needed. Stop when `missing` is zero. If a source or revision changed, reread and reconcile before retrying; patches can also correct selected existing translations.

`delete_translations({ language: "cs", revision })` removes that entire translated language through one guarded project commit. Other languages and English source fields are preserved. English cannot be deleted; missing languages and stale revisions reject without a write. Removing the last language also removes the optional translations section. Success reports the new revision and publishes the usual authoring change, including Board reset.

## Chaining committed Item and Line writes

Hint: structuredContent receipt revision create_item edit_item edit_items rename_item delete_item create_item_line replace_item_line delete_item_line edit_item_lines item_line_order generated UID

Item/Line writes return both readable text and `structuredContent: { status: "success", revision, itemUids, lineUids? }`. This covers `create_item`, `edit_item`, `edit_items`, `rename_item`, `delete_item`, all three focused Line writes, `edit_item_lines` and `item_line_order`. Copy the committed `revision` directly into the next write; no text parsing or extra read is needed just to obtain it. Read current content when preparing replacements, and reread after a stale rejection. A receipt belongs to its completed commit, not a lock on future writers.

`itemUids` contains distinct created/addressed Items in first-request order; deletion includes its target. `lineUids` is present for Line tools and Item creation. Focused writes return their exact target, without changing Production defaults. Batches preserve operation order with duplicate result UIDs removed. Item creation preserves supplied definition UIDs in authored order. Whole-Item patches, rename and deletion omit `lineUids`.

```js
const response = await edit_item({ input: JSON.stringify({
  itemUid, revision: currentRevision, patch: { title: 'New title' }
}) });
if (response.isError) throw new Error('Item edit failed');
const saved = response.structuredContent;
await edit_items({ input: JSON.stringify({
  revision: saved.revision,
  items: [{ itemUid: otherItemUid, patch: { description: 'Related change' } }]
}) });
```

Check `isError` on every call. Errors have no success receipt or revision to chain; success confirms the accepted memory commit; background persistence has its own pending/error status and retry. The receipt schema is `urn:serakki:schema:mcp:item-mutation-receipt`. Other saved-write tools retain their current text/timestamp acknowledgement.

## Item identities, shared Lines and Production

Hint: create_item edit_item edit_items rename_item create_item_line replace_item_line delete_item_line edit_item_lines item_line_order Default lineUid UID revision replacement

`create_item` generates the Item UID. Supplied Line definitions require explicit immutable UIDs, preserved so Production and timer references within the same request stay exact. Omitted fields use Studio draft defaults; Artwork selects the first Material. Omitted Production means no player-production capability. Production queue capacity defaults to one, and only one Production row may be Default. Read `urn:serakki:schema:mcp:create-item-input` through `schema` before writing. Runtime `itemId` still identifies a live instance.

`edit_item` replaces complete supplied top-level values, retaining omitted values; `null` clears optional fields. For a small change, read only the relevant section/definition with `item_section_read` and use its revision. Read complete Item JSON when preparing broad replacements. `rename_item` changes only title, preserving UID; its optional revision rejects stale reads when supplied, and the repository still guards the commit.

`edit_items` batches 1–20 distinct existing Items under one required `revision`. Read `items_json` for the Items you will change, then send a JSON string in `input` matching `urn:serakki:schema:mcp:edit-items-input`:

```js
edit_items({ input: JSON.stringify({
  revision: currentRevision,
  items: [
    { itemUid: firstItemUid, patch: { title: 'New title' } },
    { itemUid: secondItemUid, patch: { description: null } }
  ]
}) });
```

Each patch uses the same top-level replacement rules as `edit_item`; nested values are complete replacements. Each Item UID appears once. All candidates are built before authoring validation, so cross-Item changes (including transferring a Line UID) are checked against the final batch state. Invalid/missing Items, invalid references, duplicate targets or stale revisions write nothing and publish no Board reset. Success returns the single new revision and edited UIDs/fields, with one repository commit and one Studio invalidation/Board reset. The accepted snapshot is persisted by the shared background autosave.

Every changed Item requires existing resources of the correct type: `artwork.materialUid` uses a Material UID from `project_json.materials`; Line Artwork uses Artwork UIDs from `artwork_collection`; Item Music uses Music UIDs from `audio_collection({ type: "music" })`. An Item UID is not an Artwork UID. Missing or wrong-type resource references reject create, edit and Line batches before any write or Board reset, reporting the exact config path and resource UID. An unrelated edit may leave an unchanged unfinished Item; repair that Item's references before saving changes to it.

Every focused Line write requires the current revision. Creation accepts a complete UID-free definition, generates a fresh UID and appends it. Replacement preserves the addressed UID and position but replaces the complete definition. Delete removes that definition and rejects if a Production or timer still references it. Focused Line writes never create Production or transfer Default. Use a whole-Item patch when changing consumer assignments together with definitions.

Every Line requires `enable` and `disable` Condition UIDs. Production requires `show` and `hide`. Ordinary constants can express always/never; their titles alone do not establish their truth. A new Studio draft uses matching authored constants when present and otherwise leaves references for the author. No catalogues are silently created. Every Outcome set and leaf also has its own enable/disable pair.

Item `ui` and `trigger` are required in canonical JSON. UI is `detail`, `reaction`, `simple-production` or `production`; trigger is `open` or `default-production`. The latter enqueues the effective Default through ordinary Production and falls back to the selected UI if missing or unavailable. Accepted queued work can wait for material/Autofill. Reference-open never runs Production. Creation can seed explicit `simple-production` + `open`; patches can omit unchanged fields. Missing authored Default warns for Simple Production UI and Default Production trigger, never blocks Save/Build. Full Production UI with Open needs no Default. UI and trigger do not gate timers, Reactions, Conditions, Apply/Receive or SFX.

Item `production` is optional and owns `maxQueueSize` plus its `lines` binding array. Each row owns `uid`, local `lineUid`, `runtimeMs`, `default`, `ui: "default" | "simple"`, required `show`/`hide` Condition UIDs and optional `influences`. Give each binding its own immutable UID; it is not the referenced definition UID. Simple hides the input panel while retaining its requirements and work controls. None of these settings belongs to the standalone Line definition. Disabling Production removes its settings and bindings while preserving the definitions.

`interval: { intervalMs, lines: [{ lineUid, weight }, ...] }` and `lifetime: { durationMs, lines: [{ lineUid, weight }, ...] }` contain only duration and a unique ordered pool of local Line references. Each consumer owns its selection weights. Referenced Lines may pay immediate Board Material and Counter inputs; staging, held reservations and delivery remain Production capabilities. An Interval pulse executes one eligible Line atomically or skips that pulse if it is unavailable or blocked. It creates no request, Job, material buffer or delivery. Lifetime is a one-shot positive-to-zero event, not automatic death: it attempts its pool once, then remains at zero without retrying or closing Production/Interval. A blocked timer attempt consumes the event without partially applying that Line. Add `{ type: "remove", enable, disable }` to a reaction when the exact owner should disappear. There are no termination modes, initial Lifetime enable flag, inline rules or conditional pause.

For movement, author `{ type: "move", target?, enable, disable }` directly in a Line Outcome. Target uses the ordinary Item/Group/Any selector; omission is Wander. The calling Line owns inputs and timing; Outcome sets and rolls own weights and chance. Each invocation advances actual Self by one neighboring step/contact. Apply/Receive counterparty Self remains the explicit participant. Each invocation uses its own authored destination and finds a concrete candidate anew. Add `{ type: "lock", unlock, enable, disable }` to keep the selected Line in this weighted pool until its local unlock Condition passes; other pools remain independent. Production cannot use Lock. There is no Move catalogue or profile UID. Target references use the ordinary guarded Item/Group admission and deletion rules.

For world changes, use Item `reactions: [{ uid, title, conditionUid, lines: [{ lineUid, weight }] }, ...]` instead of a polling Interval. Inspect `ReactionSchema`; the Condition and every candidate Line must resolve on that same Item. Give the pool at least one unique Line reference. Its own UID identifies the stimulus, and each candidate use combines that UID with its Line UID. The Condition opens an armed activation; each candidate still checks its enable/disable and inputs before weighted selection. Success or no-op completes it. Missing candidates or a blocked Outcome leave it waiting for a later fixed step, using the same activation seed. False cancels/rearms it; a completed Reaction stays settled while true. Fresh instances start armed, and loading restores saved state without dispatch. Reactions can consume eligible direct Board materials, check Reserve presence and pay Counter costs atomically, without Production buffers, delivery, queue, work duration or Jobs. Use `item_section_read`/`edit_item_sections` to change one Reaction without resending peers; whole-array replacements must retain their peers.

`edit_item_lines` applies 1–20 create/replace/delete operations from one snapshot. Each addressed Item/Line pair appears once; creation generates a new definition UID. Completed Items validate before one revision-guarded commit. Definitions, their uses and Default remain separate: transfer Default by replacing the affected `production.lines` rows in one `edit_item_sections` batch.

`item_line_order` requires the complete exact permutation of current Line UIDs and current revision. Unknown, duplicate or missing UIDs reject before writing. It changes order while preserving identities and configs.

## Item deletion and force cleanup

Hint: item_delete_impact delete_item force blockers cleanup lifetime timer revision

Read `item_delete_impact` immediately before `delete_item` and copy its exact revision. Safe deletion rejects referenced Items. Force deletion removes the Item and referencing structures listed by that impact: Line definitions, Apply/Receive selector rules and Space placements. When cleanup removes a Line definition, it also removes its candidate references from both Apply/Receive branches, Reactions, Production and Lifetime/Interval pools, retaining other candidates, weights and settings. Cleanup omits an emptied interaction branch so it remains neutral while its rule keeps the authored selector priority. The preview lists exact reference paths and affected identities; force never infers cleanup from stale state. Cleanup uses one revision-guarded memory commit and persists in the same complete snapshot.

## Space cells, replacement and deletion

Hint: space_collection space_read text json create_space edit_space edit_space_cells delete_space coordinates occupancy board Inventory destinations deletion blockers

Discover exact Space UIDs and the current revision with `space_collection`, using UID/title search and pagination. `space_read({ format: "text" })` includes occupied/free counts, zero-based ASCII axes (X right, Y down), a per-placement Item/coordinate legend and deletion blockers. Board dimensions are limited to 64 cells per axis. `space_read({ format: "json" })` returns complete canonical JSON `{ revision, space }`, including `uid`, `title`, `width`, `height`, `mask` and `board: [{ itemUid, x, y }]`. `mask: [{ x, y }]` lists disabled cells; `[]` is the full rectangle. Text maps show disabled cells as `#` and exclude them from capacity.

Create, edit and cell edits use serialized input; their exact schemas are `urn:serakki:schema:mcp:create-space-input`, `urn:serakki:schema:mcp:edit-space-input` and `urn:serakki:schema:mcp:edit-space-cells-input`. All mutations require a current project revision. Creation generates the immutable UID, defaults omitted dimensions to project authoring defaults and omitted board to empty, then returns UID/new revision. Enable startup through `set_start_space`; select the UID in Space/Inventory operations.

`edit_space` patches title, dimensions, complete mask or complete board. Omitted fields stay unchanged; read `space_read({ format: "json" })` and preserve unchanged cells before replacing board. Shrinking trims retained mask coordinates outside the new dimensions and rejects stranded Items. New cells start enabled. A completely disabled Space is invalid. Initial Items must occupy enabled cells; replace mask and board in the same guarded patch when both change. Focused Space writes preserve sibling Spaces and start assignments.

`edit_space_cells` accepts 1–100 ordered changes with zero-based coordinates. `place` requires an empty cell; `replace`/`remove` an occupied cell; `move` an occupied source and an empty destination. Every step, Item reference and enabled destination validates before any write; invalid input rejects the whole batch. The single-Space batch uses one accepted memory commit and snapshot autosave. Across Spaces, separate writes can leave the earlier one committed if a later write fails.

`delete_space` accepts `{ spaceUid, revision }`. Read `space_read({ format: "text" })` first; initial-Space assignments, Space outcomes and Inventory destinations block deletion with exact reference paths. Remove or reassign those references explicitly. There is no cascading cleanup or reassignment.

## Note discovery and freshness

Hint: note_collection note_detail create_note edit_note delete_note expectedUpdatedAtMs updatedAtMs Markdown links resourceUids itemUids

Notes live in the authoring snapshot and are excluded from compiled game directories; Note writes do not reset Board runtime. `note_collection` lists newest first without a query, or by canonical Fuse relevance when searching complete content, with bounded previews, exact IDs and freshness timestamps. Exact Item/resource relationship filters intersect with content search before pagination. Linked Items show immutable UIDs and titles; linked resources show IDs and semantic types. `note_detail` returns complete Markdown, all links and timestamps as formatted text.

Creation supplies Markdown and both complete unique lists of existing Item/resource UIDs; use `[]` for no links. Editing replaces content and both entire link lists, so a previously linked UID omitted from its list becomes unlinked. Editing/deletion require `expectedUpdatedAtMs` copied exactly from the preceding `note_detail` or `note_collection` read. Stale timestamps reject; reread before merging an update. Successful creation/edit reports identity and the new timestamp.

## Cookbook: guarded saved edits

These JavaScript examples use callable MCP tools. `jsonDocument` below decodes one `_json` response; formatted text readers, including Notes, are not JSON. Stop on tool errors. Bind symbolic UIDs and line selections from discovery in the current project; coordinates are examples to adapt to its actual layout.

```js
function jsonDocument(response) {
  if (response.isError) throw new Error('MCP read failed');
  const text = response.content.find(block => block.type === 'text');
  if (!text) throw new Error('Missing JSON document');
  return JSON.parse(text.text);
}
```

### Change one Item description without replacing its behavior

Schema: `urn:serakki:schema:mcp:edit-item-input`. Copy the current revision and exact `itemUid` from `item_collection` or `item_read({ format: "text", itemUid })`; a complete JSON Item is unnecessary for this field-only patch.

```js
await edit_item({ input: JSON.stringify({
  itemUid,
  revision: currentRevision,
  patch: { description: '# Welcome\n\n> **You are the god here.** Try things together.' }
}) });
```

**Pitfall:** patches replace complete top-level values. Omitted fields stay unchanged; `null` clears optional fields. If editing `interactions` or `lines`, preserve the entire current array and alter only the intended branch; never reconstruct unrelated behavior from memory.

### Move a placement between Spaces

Schema: `urn:serakki:schema:mcp:edit-space-cells-input`. Discover Space UIDs, inspect `space_read({ format: "text" })` for occupied/free cells, then read `space_read({ format: "json" })` for a guarded write.

```js
const source = jsonDocument(await space_read({ format: "json", spaceUid: bagSpaceUid }));
const removed = await edit_space_cells({ input: JSON.stringify({
  revision: source.revision, spaceUid: bagSpaceUid,
  changes: [{ type: 'remove', x: 5, y: 1 }]
}) });
if (removed.isError) throw new Error('Source removal failed; reread before continuing');
const destination = jsonDocument(await space_read({ format: "json", spaceUid: startSpaceUid }));
await edit_space_cells({ input: JSON.stringify({
  revision: destination.revision, spaceUid: startSpaceUid,
  changes: [{ type: 'place', x: 4, y: 3, itemUid: noteUid }]
}) });
```

**Pitfall:** coordinates are zero-based; place requires an empty cell, remove an occupied one. Across Spaces these are two serialized writes, without aggregate rollback: failure of the second can leave the first committed. Reread both before recovery. Within one Space, use one change `{ type: 'move', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } }`; ordered changes validate together before one commit.

### Replace several Lines from one revision snapshot

Schema: `urn:serakki:schema:mcp:edit-item-lines-input`; complete replacement config: `CompleteItemLineSchema`. Let `selections` contain the exact `{ itemUid, lineUid }` pairs discovered from the intended Interval pools. The referenced definitions may use immediate inputs; preserve their existing requirements.

```js
const snapshot = jsonDocument(await items_json({
  itemUids: [...new Set(selections.map(selection => selection.itemUid))]
}));
if (snapshot.missingItemUids.length) throw new Error('Missing selected Item');
const operations = selections.map(({ itemUid, lineUid }) => {
  const oldLine = snapshot.items.find(item => item.uid === itemUid)
    ?.lines.find(line => line.uid === lineUid);
  if (!oldLine) throw new Error('Missing selected Line');
  const { uid, ...line } = oldLine;
  return {
    operation: 'replace', itemUid, lineUid: uid,
    line: {
      ...line,
      outcome: [[70, 'close'], [25, 'near'], [5, 'far']].map(([weight, distance]) => ({
        weight, enable: alwaysConditionUid, disable: neverConditionUid,
        roll: [{ type: 'guaranteed', outcome: [{ type: 'move', distance, enable: alwaysConditionUid, disable: neverConditionUid }] }]
      }))
    }
  };
});
await edit_item_lines({ input: JSON.stringify({ revision: snapshot.revision, operations }) });
```

**Pitfall:** each item/line pair may appear only once; the batch accepts 1–20 operations. Preserve the complete old Line and replace only `outcome`; every use of that definition sees this change. Production settings and timer reference lists are unchanged. Focused creation and replacement omit config `uid`: creation assigns it, replacement preserves the addressed `lineUid`. Admission validates the batch before one revision-guarded memory commit; autosave persists the accepted snapshot.

### Replace a Note without losing links

Input schema: `urn:serakki:schema:mcp:edit-note-input`, published directly as `edit_note.inputSchema` in `tools/list`. Read `note_detail({ noteId })`, copy its exact **Updated at ms** token into `expectedUpdatedAtMs`, and bind both complete linked UID lists as `existingItemUids` and `existingResourceUids`. This read returns formatted text.

```js
await edit_note({
  noteId, expectedUpdatedAtMs,
  content: replacementMarkdown,
  itemUids: existingItemUids,
  resourceUids: existingResourceUids
});
```

**Pitfall:** Markdown and both link lists are complete replacements. A previous UID missing from its list is unlinked. A stale timestamp requires a fresh read before merging the intended update. Notes live in the authoring snapshot and are excluded from compiled game directories; editing a Note does not reset Board runtime.

Cursor overrides use the required config `cursors` section. Call `edit_project` with a revision-pinned replacement such as `patch: { cursors: { default: { artwork: "<Artwork UID>", hotspotX: 8, hotspotY: 4 } } }`. Hotspot values are percentages from the square image’s left/top edge. The optional `grab` and `action` overrides use the same shape for grabbable Board hover and a currently available Direct Default action. An unavailable Direct action still uses Grab when the Item remains grabbable. Shift reuses `action` when the effective Default can be admitted. The optional `queue` override uses the same shape for Ctrl-hover over an Item whose Default queue can accept work; Ctrl+Shift also selects Queue. These cues follow actual click precedence and update without moving the mouse. The optional `wait` slot uses the same Artwork/hotspot shape for pending UI commands, save-slot lookups and Board hover over an Item with a running job. Running-job hover takes precedence over ordinary Grab/Action; an available explicit Shift/Ctrl shortcut instead previews Action/Queue. These cues change no click or drag admission. The optional `back` slot uses the same Artwork/hotspot shape for exact dismissible Item Detail and Board cheat-picker backdrops; panel contents do not inherit it. Pending drop confirmation also uses Wait only over its canvas until all released generations settle. Its whole artwork pauses and flips by 180 degrees in a repeating CSS cycle while selected and visible, around the authored hotspot. Custom Wait artwork receives the same rotation. The optional `pan` override uses the same shape with a centered hotspot such as 50/50; it is displayed only during an admitted right-button Board pan. The optional `drag` override uses the same shape for ordinary Item dragging. `drag-apply-receive` and `drag-swap` use the authoritative drop-preview kind. The shared `blocked` slot supplies the full-size prohibition symbol for rejected drops and disabled shell controls; enabled shell controls reuse `action`. Only current cursor keys are admitted. `edge-left`, `edge-right`, `edge-up` and `edge-down` represent active edge navigation. Drag/drop takes priority over edge navigation and ends at release or cancellation even when the drop is still settling. Replace with `cursors: {}` to restore all application-owned cursors. The tool replaces the complete cursor map, so include every override you want to retain. The cursor is ordinary Artwork: use the existing catalog/import tools and clear the assignment before deleting it. All cursor slots have the same 48px display size and crossfade briefly without delaying interaction.

Item Lighting also requires `occlusionColor` (`#RRGGBB`) whenever the optional `lighting` capability is authored. It colors a soft contact shadow (fake SSAO) just beneath the picture, independent of the directional `shadow` toggle. It multiplies the already-lit ground, so it never brightens darkness. White removes the darkening. Omitted Item Lighting uses the passive preset with `#241B30`; retrieve `ItemLightingSchema` before authoring the complete capability.

## Remove and Replace authoring

Hint: Remove Replace Exact Self Apply/Receive Target Outcome

Use `RemoveOutcomeSchema` (`type: "remove", enable, disable`) for the captured exact Self, with no target selector, Item UID or quantity. A one-shot Lifetime response removes its owner only through this explicit Outcome. `ReplaceOutcomeSchema` (`type: "replace", itemUid, enable, disable`) uses ordinary removal cleanup and creates a fresh independent identity in the exact cell. Later Self operations retain the retired original ID and do nothing, including Self Order. Apply/Receive branches use these same ordinary Outcomes over their own exact Self. Drop explicitly selects `subject: "item" | "self"`. Preserve existing Item/Line UIDs and use normal revision-guarded edits.

## Space Lines and consumers

Hint: create_space edit_space space_read Lines Reactions Interval Lifetime origin

Read `space_read({spaceUid, format: "json"})` and its revision before authoring behavior. `create_space` and `edit_space.patch` accept the canonical Space-local `lines`, `conditions`, `reactions`, `interval`, `lifetime` and optional `origin`. Collections replace their complete field, omitted keys preserve peers. Optional origin/reactions/interval/lifetime accept `null` in an edit to clear them. Keep Line UIDs when editing; Line UIDs remain project-unique while RuleSet, Condition and Reaction UIDs are local to their authored Item/Space. Bind consumer pools only to this Space's Lines. Shape, supported operations, usable origin and changed Space references are admitted before one revision-guarded publication.

Space Lines may Consume Board materials or pay queried Item Counters through every immediate consumer. They have no Self Item or Inventory owner: Item-only operations and Self Counter facts reject, even in unused Lines/RuleSets. A masked default center needs explicit enabled `origin: {x,y}`. Space Lifetime never implicitly resets or deletes the room. `space_read` text summarizes origin and behavior; use complete JSON before replacing a collection. Graph owner IDs are `space:<UID>`; SQL shared logic joins use namespaced `owner_id`, with `owner_space_uid` instead of a fabricated `owner_item_uid`.

Atmosphere Outcomes use the ordinary Line Outcome editor and existing Atmosphere picker for both Item and Space owners. The required `atmosphereUid` is a guarded reference; replace it with another valid choice before deleting the definition. Save does not clear it automatically. Schema discovery exposes `AtmosphereOutcomeSchema`; Graph discovery exposes `atmosphere-outcome` as a reference, and SQL exposes `outcomes.atmosphere_uid`. Read the gameplay handbook for captured-instance targeting, smooth free retargeting and reset semantics.
