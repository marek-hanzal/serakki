# Item and Line authoring

## Item Diagnostics

Hint: item_diagnostics warnings advisories payment Counter live gate Production report export

Use `item_diagnostics({ itemUid })` before changing a surprising configuration. Its text report includes findings, reasons, exact source paths as JSON arrays, practical remedies, accepted project revision and a canonical-config SHA-256 snapshot. It uses the same analysis as Studio **Item → Explore → Diagnostics** and that tab's full `.txt` export. Accepted memory revision is not confirmation of disk autosave.

The checks cover Production Counter payments also read by a Line Run while Condition. Action recipe cardinality is a blocking canonical schema constraint, separate from these advisories. Live-gate advice follows Item-local Condition trees and exact Counter namespaces, preserving AND/OR/NOT uncertainty. Self/self is exact; query overlap is possible, never an assertion that the selected payer makes the complete gate fail. Visibility and immediate consumers do not control Production continuation. Remove a redundant live affordability gate only when ongoing balance is not intended; Counter Input already checks/pays at start.

Page defaults to 1, limit to 10 (1–25). When another page exists, run the text `Continue` call or pass `structuredContent.continue` directly to `callTool`. Both carry the original Item UID and limit plus the accepted `revision` and `snapshotId` to reject stale content, including same-revision external Refresh. A paged finding shows up to eight source paths with an explicit omitted count; export from Studio for all sources. Pages exceeding 32 KiB fail without partial output; lower the limit or use that export. Relevant accepted edits and Refresh produce a fresh report; gameplay and unsaved drafts are not analyzed. No supported findings means only that this catalogue found no pitfalls, not that gameplay is safe or complete. Fixes use the current authoring token; Diagnostics never fixes content, blocks Save/Build or advances the Board.

## Chaining committed Item writes

Hint: structuredContent receipt token create_item edit_item edit_items rename_item delete_item generated UID

Item writes return both readable text and `structuredContent: { status: "success", token, itemUids, lineUids? }`. This covers `create_item`, `edit_item`, `edit_items`, `rename_item` and `delete_item`. Copy the committed `token` directly into the next write; no text parsing or extra read is needed just to obtain it. Read current content when preparing replacements, and reread after a stale rejection. A receipt belongs to its completed commit, not a lock on future writers.

`itemUids` lists distinct created or addressed Item UIDs in request order. `create_item` also returns the UIDs of its owned Lines.

```js
const response = await edit_item({ input: JSON.stringify({
  itemUid, token: currentToken, patch: { title: 'New title' }
}) });
if (response.isError) throw new Error('Item edit failed');
const saved = response.structuredContent;
await edit_items({ input: JSON.stringify({
  token: saved.token,
  items: [{ itemUid: otherItemUid, patch: { description: 'Related change' } }]
}) });
```

Check `isError` on every call. Success confirms the accepted memory commit. Background persistence has its own pending/error status and retry. The receipt schema is `urn:serakki:schema:mcp:item-mutation-receipt`.

## Item identities and owned Lines

Hint: create_item edit_item edit_items rename_item Action lineUid UID token replacement

`create_item` generates the Item UID. Supply explicit immutable UIDs for each owned Line. Omitted fields use the shared Item defaults. For MCP creation, omitted Artwork selects the first Material. Omitted Production means no player-production capability. New Items use `detail` UI and `open` activation unless explicitly supplied. Action UI or activation requires exactly one Production recipe. Read `urn:serakki:schema:mcp:create-item-input` through `schema` before writing. Runtime `itemId` still identifies a live instance.

`edit_item` replaces complete supplied top-level values, retaining omitted values; `null` clears optional fields. For a small change, read only the relevant section/definition with `item_section_read` and copy its token. Read complete Item JSON when preparing broad replacements. `rename_item` changes only the title and requires the same token.

`edit_items` batches 1–20 distinct existing Items under one required `token`. Read `items_json` for the Items you will change, then send a JSON string in `input` matching `urn:serakki:schema:mcp:edit-items-input`:

```js
edit_items({ input: JSON.stringify({
  token: currentToken,
  items: [
    { itemUid: firstItemUid, patch: { title: 'New title' } },
    { itemUid: secondItemUid, patch: { description: null } }
  ]
}) });
```

Each patch uses the same top-level replacement rules as `edit_item`; nested values are complete replacements. Each Item UID appears once. All candidates are built before authoring validation, so cross-Item changes (including transferring a Line UID) are checked against the final batch state. Invalid/missing Items, invalid references, duplicate targets or a stale token write nothing and publish no Board reset. Success returns the new token and edited UIDs/fields, with one repository commit and one Studio invalidation/Board reset. The accepted snapshot is persisted by the shared background autosave.

Every changed Item requires existing resources of the correct type: `artwork.materialUid` uses a Material UID from `project_json.materials`; Line Artwork uses Artwork UIDs from `artwork_collection`; Item Music uses Music UIDs from `audio_collection({ type: "music" })`. An Item UID is not an Artwork UID. Missing or wrong-type resource references reject create, edit and Line batches before any write or Board reset, reporting the exact config path and resource UID. An unrelated edit may leave an unchanged unfinished Item; repair that Item's references before saving changes to it.

Use `edit_item_sections` with the current token to create, replace, remove or reorder Productions and direct Intervals. Supply a fresh UID when creating a Line and preserve its existing UID when replacing it. Edit a Reaction by replacing its record. Use an Item patch to change the `interactions` array.

Lines, direct Reaction and timer plans, weighted Outcome sets and individual Outcomes each support one optional `available` Condition UID. Production additionally supports optional `runWhile` and `visible` Condition UIDs. Its Available is checked only at start; Run while is checked at start and throughout work, pausing while false. Omission means true without evaluating a Condition. New drafts leave these optional references unset; assign real local Conditions where needed.

Item `ui` and `trigger` are required in canonical JSON. UI is `detail`, `action` or `production`; trigger is `open` or `action`. Action activation immediately starts the Item’s single recipe through ordinary Production and falls back to the selected UI when hidden or unavailable. Action UI or activation requires exactly one Production recipe; missing or ambiguous recipes block Save/Build. Production UI exposes explicit recipe choices. Start requires an idle owner, Available, Run while and every input; refusal retains no intent. Reference-open never runs Production. Creation seeds explicit `detail` + `open`; patches can omit unchanged fields. UI and trigger do not gate timers, Reactions, Conditions, Apply/Receive or SFX.

Item `production` owns a list of Production Lines. Each row carries one UID and its recipe fields directly, plus work duration, interface, optional Artwork, Available, Run while and Visible. Simple hides the input panel while retaining its requirements and controls. Removing a Production removes its recipe.

Item `interval` is an ordered array. Each entry owns an immutable local `uid`, `intervalMs` and direct sequence, roll or weighted-set Outcome plan with optional `available`. The Item editor uses the column Flow: Intervals → selected Interval → Outcomes. Duplicate assigns a fresh timer UID while preserving the complete plan; reordering preserves identity. Board progress displays only Production.

For movement, author `{ type: "move", target?, available? }` directly in an Outcome plan. Target uses the ordinary Item/Group/Any selector; omission is Wander. The caller owns timing, Outcome sets and rolls own probability, and exact Apply/Receive contacts express consequences. Each invocation advances actual Self by one neighboring step/contact, resolving its destination anew. Phase changes use Replace; there is no saved Line selection or Lock.

For world changes, use an Item Reaction with `{ uid, title, conditionUid }` and a direct `sequence`, `roll` or `roll-set` Outcome plan. Inspect `ReactionSchema`; its trigger and optional plan `available` Condition resolve on that Item. The Reaction UID identifies its saved activation. A true trigger opens an armed activation. An unavailable plan or blocked Outcome leaves it waiting for a later fixed step, using the same activation seed; success or no-op completes it. False cancels/rearms it, and a completed Reaction stays settled while true. Fresh instances start armed; loading restores saved state without dispatch. Outcomes settle atomically without its own Line inputs, work duration or Jobs. An Order Outcome composes the ordinary immediate paid-start operation. Use `item_section_read`/`edit_item_sections` to change one complete Reaction without resending peers; whole-array replacements must retain their peers.

## Item deletion and force cleanup

Hint: item_delete_impact delete_item force blockers cleanup interval timer token

Read `item_delete_impact` immediately before `delete_item` and copy its token. Safe deletion rejects referenced Items. The preview labels each reference `[force cleanup]` or `[blocks force delete]` and prints its exact path as a JSON array. In `structuredContent.references`, each entry contains `path` (exact object keys and zero-based array indices), `forceDeletable` and `message`. The array is empty if there are no references.

Resolve any blocking references and preview again before attempting force deletion. Force deletion removes the Item and the listed cleanup structures, including eligible Line definitions, direct Apply/Receive and Reaction plans, selector rules and Space placements. Cleanup removes the affected owned recipes. Other candidates retain their order, weights and settings. A direct Reaction is removed when its Outcome plan references the deleted Item. Cleanup omits an emptied interaction branch so it remains neutral while its rule keeps the authored selector priority. Cleanup that would leave an Action Item without its single recipe rejects atomically; update its interface/activation or recipe first. Preview still lists the references and explains why force deletion is unavailable. A stale token rejects the delete. Cleanup uses one token-guarded memory commit and persists in the same complete snapshot.

## Remove and Replace authoring

Hint: Remove Replace Exact Self Apply/Receive Target Outcome

Use `RemoveOutcomeSchema` (`type: "remove", available?`) for the captured exact Self, with no target selector, Item UID or quantity. An Interval removes its owner only through this explicit Outcome. `ReplaceOutcomeSchema` (`type: "replace", itemUid, available?`) uses ordinary removal cleanup and creates a fresh independent identity in the exact cell. Later Self operations retain the retired original ID and do nothing, including Self Order. Apply/Receive branches use these same ordinary Outcomes over their own exact Self. Drop explicitly selects `subject: "item" | "self"`. Preserve existing Item/Line UIDs and use normal token-guarded edits.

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

Schema: `urn:serakki:schema:mcp:edit-item-input`. Copy the current token and exact `itemUid` from `item_collection` or `item_read({ format: "text", itemUid })`; a complete JSON Item is unnecessary for this field-only patch.

```js
await edit_item({ input: JSON.stringify({
  itemUid,
  token: currentToken,
  patch: { description: '# Welcome\n\n> **You are the god here.** Try things together.' }
}) });
```

**Pitfall:** patches replace complete top-level values. Omitted fields stay unchanged; `null` clears optional fields. If editing `interactions` or `reactions`, preserve the entire current array and alter only the intended branch; never reconstruct unrelated behavior from memory.

## Replace one Reaction Outcome plan

Read the Reaction by its UID with `item_section_read({ itemUid, section: "reactions", uid })`. Use the returned token in `edit_item_sections` and replace the complete Reaction. Edit its direct `sequence`, `roll` or `roll-set` plan while preserving its `uid`, title, trigger `conditionUid` and optional plan `available` gate. Retain untouched Outcomes and their Conditions.
