# Item and Line authoring

## Item Diagnostics

Hint: item_diagnostics warnings advisories payment Counter live gate Default Production bounds report export

Use `item_diagnostics({ itemUid })` before changing a surprising configuration. It returns readable text only: findings, reasons, exact source JSON Pointers, practical remedies, accepted project revision and a canonical-config SHA-256 snapshot. No JSON report or `structuredContent` is provided. It uses the same analysis as Studio **Item → Explore → Diagnostics** and that tab's full `.txt` export. Accepted memory revision is not confirmation of disk autosave.

The checks cover missing authored Default for Simple Production UI / Default Production trigger, Production Counter payments also read by a live Line availability Condition, and invalid Counter bounds under explicit assumed activations. A configured but temporarily hidden/unavailable/running/unaffordable Default is not missing. Full Production UI with Open needs no Default. Live-gate advice follows Item-local Conditions/RuleSets/Rules and exact Counter namespaces, preserving AND/OR/NOT uncertainty. Self/self is exact; query overlap is possible, never an assertion that the selected payer makes the complete gate fail. Visibility and immediate consumers do not control Production continuation. Remove a redundant live affordability gate only when ongoing balance is not intended; Counter Input already checks/pays at start.

Bounds advice reuses canonical arithmetic for the first 32 distinct selected Conditions alone (UID order) and all selected Conditions together; Influences sharing a Condition switch together. Each finding states its assumed activation and selected changes. Conditions, dependency triggers and other combinations are not evaluated, and contradictory/equivalent Conditions are not solved. The assumed state may be unreachable. Valid feedback, saturation and ordinary insufficient funds are not errors. This report does not establish release safety for every used bound combination.

Page defaults to 1, limit to 10 (1–25). Copy both `revision` and `snapshotId` into later page requests to reject stale content, including same-revision external Refresh. Read the displayed range/total and next-page instruction. A paged finding shows up to eight source paths with an explicit omitted count; export from Studio for all sources. Pages exceeding 32 KiB fail without partial output; lower the limit or use that export. Relevant accepted edits and Refresh produce a fresh report; gameplay and unsaved drafts are not analyzed. No supported findings means only that this catalogue found no pitfalls, not that gameplay is safe or complete. Fixes use normal revision-guarded authoring; Diagnostics never fixes content, blocks Save/Build or advances the Board.

## Chaining committed Item writes

Hint: structuredContent receipt revision create_item edit_item edit_items rename_item delete_item generated UID

Item/Line writes return both readable text and `structuredContent: { status: "success", revision, itemUids, lineUids? }`. This covers `create_item`, `edit_item`, `edit_items`, `rename_item` and `delete_item`. Copy the committed `revision` directly into the next write; no text parsing or extra read is needed just to obtain it. Read current content when preparing replacements, and reread after a stale rejection. A receipt belongs to its completed commit, not a lock on future writers.

`itemUids` lists distinct created or addressed Item UIDs in request order. `create_item` also returns the UIDs of its owned Lines.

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

## Item identities and owned Lines

Hint: create_item edit_item edit_items rename_item Default lineUid UID revision replacement

`create_item` generates the Item UID. Supply explicit immutable UIDs for each owned Line. Omitted fields use Studio draft defaults; Artwork selects the first Material. Omitted Production means no player-production capability. Production queue capacity defaults to one. Set `production.defaultLineUid` to select an owned Line. Read `urn:serakki:schema:mcp:create-item-input` through `schema` before writing. Runtime `itemId` still identifies a live instance.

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

Lines, root Rolls, weighted Outcome sets and individual Outcomes each support one optional `available` Condition UID. Production supports one optional `visible` Condition UID. Omission means true without evaluating a Condition. New drafts leave these optional references unset; assign real local Conditions where needed.

Item `ui` and `trigger` are required in canonical JSON. UI is `detail`, `reaction`, `simple-production` or `production`; trigger is `open` or `default-production`. The latter enqueues the effective Default through ordinary Production and falls back to the selected UI if missing or unavailable. Accepted queued work can wait for material/Autofill. Reference-open never runs Production. Creation can seed explicit `simple-production` + `open`; patches can omit unchanged fields. Missing authored Default warns for Simple Production UI and Default Production trigger, never blocks Save/Build. Full Production UI with Open needs no Default. UI and trigger do not gate timers, Reactions, Conditions, Apply/Receive or SFX.

Item `production` owns queue capacity, optional `defaultLineUid` and a list of Production Lines. Each has its own UID and complete `line`, plus work duration, interface, optional Artwork, Available, Visible and Influences. Simple hides the input panel while retaining its requirements and controls. Removing a Production removes its recipe.

`interval: { intervalMs, lines: [{ uid, title, description?, input, outcome?, weight, available? }, ...] }` and `lifetime: { durationMs, lines: [{ uid, title, description?, input, outcome?, weight, available? }, ...] }` each own a duration and an ordered pool of embedded Lines. Each candidate owns its weight and optional Available Condition. Timer Lines may pay immediate Board Material and Counter inputs; staging, held reservations and delivery remain Production capabilities. An Interval pulse executes one eligible Line atomically or skips that pulse if it is unavailable or blocked. It creates no request, Job, material buffer or delivery. Lifetime is a one-shot positive-to-zero event, not automatic death: it attempts its pool once, then remains at zero without retrying or closing Production/Interval. A blocked timer attempt consumes the event without partially applying that Line. Add `{ type: "remove", available? }` to a reaction when the exact owner should disappear. There are no termination modes, initial Lifetime enable flag, inline rules or conditional pause.

For movement, author `{ type: "move", target?, available? }` directly in a Line Outcome. Target uses the ordinary Item/Group/Any selector; omission is Wander. The calling Line owns inputs and timing; Outcome sets and rolls own weights and chance. Each invocation advances actual Self by one neighboring step/contact. Apply/Receive counterparty Self remains the explicit participant. Each invocation uses its own authored destination and finds a concrete candidate anew. Add `{ type: "lock", unlock?, available? }` to keep the selected Line in this weighted pool until its optional local unlock Condition passes; omission makes the Lock permanent. Other pools remain independent. Production cannot use Lock. There is no Move catalogue or profile UID. Target references use the ordinary guarded Item/Group admission and deletion rules.

For world changes, use Item `reactions: [{ uid, title, conditionUid, lines: [{ uid, title, description?, input, outcome?, weight, available? }] }, ...]` instead of a polling Interval. Inspect `ReactionSchema`; the Condition resolves on that Item. Author at least one candidate recipe in the pool. Its own UID identifies the stimulus, and each candidate use combines that UID with its Line UID. The Condition opens an armed activation; each candidate still checks its optional availability Condition and inputs before weighted selection. Success or no-op completes it. Missing candidates or a blocked Outcome leave it waiting for a later fixed step, using the same activation seed. False cancels/rearms it; a completed Reaction stays settled while true. Fresh instances start armed, and loading restores saved state without dispatch. Reactions can consume eligible direct Board materials, check Reserve presence and pay Counter costs atomically, without Production buffers, delivery, queue, work duration or Jobs. Use `item_section_read`/`edit_item_sections` to change one Reaction without resending peers; whole-array replacements must retain their peers.

## Item deletion and force cleanup

Hint: item_delete_impact delete_item force blockers cleanup lifetime timer revision

Read `item_delete_impact` immediately before `delete_item` and copy its exact revision. Safe deletion rejects referenced Items. Force deletion removes the Item and referencing structures listed by that impact: Line definitions, Apply/Receive selector rules and Space placements. Cleanup removes the affected owned recipes. Other candidates retain their order, weights and settings. A Reaction is removed if cleanup removes its final candidate. Cleanup omits an emptied interaction branch so it remains neutral while its rule keeps the authored selector priority. The preview lists exact reference paths and affected identities; force never infers cleanup from stale state. Cleanup uses one revision-guarded memory commit and persists in the same complete snapshot.

## Remove and Replace authoring

Hint: Remove Replace Exact Self Apply/Receive Target Outcome

Use `RemoveOutcomeSchema` (`type: "remove", available?`) for the captured exact Self, with no target selector, Item UID or quantity. A one-shot Lifetime response removes its owner only through this explicit Outcome. `ReplaceOutcomeSchema` (`type: "replace", itemUid, available?`) uses ordinary removal cleanup and creates a fresh independent identity in the exact cell. Later Self operations retain the retired original ID and do nothing, including Self Order. Apply/Receive branches use these same ordinary Outcomes over their own exact Self. Drop explicitly selects `subject: "item" | "self"`. Preserve existing Item/Line UIDs and use normal revision-guarded edits.

## Reading JSON for the examples

These JavaScript examples use callable MCP tools. `jsonDocument` below decodes one `_json` response; formatted text readers, including Notes, are not JSON. Stop on tool errors. Bind symbolic UIDs and line selections from discovery in the current project; coordinates are examples to adapt to its actual layout.

```js
function jsonDocument(response) {
  if (response.isError) throw new Error('MCP read failed');
  const text = response.content.find(block => block.type === 'text');
  if (!text) throw new Error('Missing JSON document');
  return JSON.parse(text.text);
}
```

## Change one Item description without replacing its behavior

Schema: `urn:serakki:schema:mcp:edit-item-input`. Copy the current revision and exact `itemUid` from `item_collection` or `item_read({ format: "text", itemUid })`; a complete JSON Item is unnecessary for this field-only patch.

```js
await edit_item({ input: JSON.stringify({
  itemUid,
  revision: currentRevision,
  patch: { description: '# Welcome\n\n> **You are the god here.** Try things together.' }
}) });
```

**Pitfall:** patches replace complete top-level values. Omitted fields stay unchanged; `null` clears optional fields. If editing `interactions` or `reactions`, preserve the entire current array and alter only the intended branch; never reconstruct unrelated behavior from memory.

## Replace one Reaction recipe

Read the Reaction by its UID with `item_section_read({ itemUid, section: "reactions", uid })`. Use the returned revision in `edit_item_sections` and replace the complete Reaction. Edit only the intended `lines[index].line` within that record, preserving other candidates, conditions, weights and UIDs.
