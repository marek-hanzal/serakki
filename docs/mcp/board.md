# Live Board verification

## Board admission

- `board_command` opens the Studio Board itself, keeping its runtime and mode; don't ask the user to open it. While Studio asks Save / Discard / Cancel about unsaved drafts the batch waits; Cancel or a changed project rejects it with nothing run.
- The Board is ephemeral: nothing you do there changes saved authoring. Any saved authoring write resets it (Manual mode stays) and invalidates every live ID.
- Mutating commands and `tick` need Manual mode: start with `{ id, type: "mode", data: { mode: "manual" } }`. Restore `"default"` when done.
- Resets are destructive for anyone else using the Board; coordinate first.

## Ordered commands and exact identities

- One batch runs up to 64 commands in order, each with a unique `id`. Read results from `steps[]` (narrow by `type`; failed/skipped steps carry `error`).
- A command cannot use a result from the same batch. Split the batch, then copy `spawn_item.result.itemId` or `start_line.result.jobId` into the next one.
- A Space definition UID is not a runtime Space ID; get those from a `runtime` step's `spaces[].id` (`activeDef` is the definition, `ownerId` 0 for global or the owning `itemId`).
- `spawn_item` drops a new instance at or near the cell; the result reports the actual location. `move` is an ordinary player drop: it may move, swap or trigger Apply/Receive.
- `tick` advances time in whole 100 ms steps, up to 600000 per command.

## Production controls

- A `line_status` step reports every recipe of one live owner, hidden ones included, with its start blockers and paid `jobs[]`, without advancing time. A failing gate reports `availability-unmet` with the `conditionUid` and the failing rule.
- `start_line` starts one recipe now (same rules as a player start). Copy `productionUid` from a `line_status` step; an Interval UID is never valid.
- Success means paid work began, not that output exists. Even zero-duration work finishes on a later `tick`; `remainingMs: 0` is not completion.

## Display an exact runtime Space

```js
await board_command({ commands: [
  { id: "show-gallery", type: "show_space", data: { space: 42 } },
  { id: "capture-gallery", type: "screenshot" }
] });
```

- `space` is a runtime Space ID of an already initialized instance; this never creates, resets or ticks anything.
- A `board` step only reads a Space; it never changes what is displayed.

## Screenshots

- `screenshot` captures the visible Board canvas (no Studio controls) after artwork, drops, transitions and lighting settle. Up to four per batch. The Board page must stay visible.
- `set_time` `data: { timeOfDayMs: 43200000 }` sets the clock to noon without a Tick. Alternate `set_time` and `screenshot` to compare lighting.
- Screenshots show appearance; typed runtime results prove identity and state.

## Remove or relocate a live instance

- `remove_item` `data: { itemId }` deletes one instance and its Inventories. Cancel its active Job first.
- `relocate_item` teleports one instance into an initialized runtime Space (including an Inventory) keeping its ID, Counters, Inventories, timers and Job. No nearest-cell fallback or Space creation: the cell must be free and enabled.

## Compact live instances and snapshots

- An `instances` step lists live instances with definition, location and Interval `remainingMs`. Its filters intersect; there is no pagination, so filter large worlds.
- A `board` step draws one Space: `#` disabled, `.` empty, symbols for live instances.
- A `runtime` step returns full diagnostics (can be huge); pass `itemId` and `sections` to focus.

## Cleanup

- Clean up a fixture with `remove_item`, or finish a disposable test with `reset` then `mode: "default"`.

# Cookbook: typed live proof

## Activate a container's Action recipe and observe completion

Container values: `gameplay-spaces`. `settled` throws unless every step succeeded; on a throw, inspect the response before retrying.

```js
function settled(response) {
  const text = response.content[0].text;
  // A failed batch is its JSON receipt; an SDK input-schema rejection is plain text.
  if (response.isError) throw new Error(`Board batch needs inspection; do not blindly retry: ${text}`);
  const batch = JSON.parse(text);
  if (batch.status !== 'success' || batch.executionStatus !== 'success'
      || batch.steps.some(step => step.status !== 'success')) {
    throw new Error('Board batch needs inspection; do not blindly retry');
  }
  return batch;
}
const setup = settled(await board_command({ commands: [
  { id: 'fresh-start', type: 'reset' },
  { id: 'manual-mode', type: 'mode', data: { mode: 'manual' } },
  { id: 'find-bag', type: 'instances', data: { itemUid: bagUid } }
] }));
const bags = setup.steps.find(step => step.id === 'find-bag');
if (bags.result.instances.length !== 1) throw new Error('Select one exact bag instance');
const ownerItemId = bags.result.instances[0].itemId;
const observed = settled(await board_command({ commands: [
  { id: 'open-bag', type: 'start_line', data: { ownerItemId, productionUid: openBagProductionUid } },
  { id: 'finish-entry', type: 'tick', data: { elapsedMs: 100 } },
  { id: 'read-board', type: 'board' },
  { id: 'read-items', type: 'instances' },
  { id: 'capture', type: 'screenshot' }
] }));
```

**Pitfall:** `start_line` success proves payment, not output. Tick, then check `board.result.space` (the displayed instance) and Item locations against the intended Inventory. Offscreen owners advance on the same Tick.

## Spawn a fixture, then use its returned identity

```js
const fixture = settled(await board_command({ commands: [
  { id: 'spawn-fixture', type: 'spawn_item', data: { itemUid: sourceUid, space, x, y } }
] }));
const spawned = fixture.steps.find(step => step.id === 'spawn-fixture');
const proof = settled(await board_command({ commands: [
  { id: 'drop-fixture', type: 'move', data: { itemId: spawned.result.itemId, space: targetSpace, x: targetX, y: targetY } },
  { id: 'inspect-target', type: 'instances', data: { space: targetSpace } },
  { id: 'capture-result', type: 'screenshot' }
] }));
const interaction = proof.steps.find(step => step.id === 'drop-fixture').result;
```

**Pitfall:** a successful `move` may be a plain move or a swap. Check `interaction.kind` and its participants before claiming an Apply/Receive ran, then verify replacements, new outputs and untouched neighbors. A few random samples never prove authored weights; check those in the config.
