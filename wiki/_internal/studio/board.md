# Live Board verification

## Board admission

Use `board_command` to operate the ephemeral Studio Board. Before executing the batch, the tool automatically opens the Board page of the currently open project without resetting its runtime or changing mode; an already open Board is reused. You do not need to ask the user to open Board first. Unsaved drafts require the existing Save / Discard / Cancel decision in the Studio; the batch waits for that decision. Cancel, blocked or failed navigation, an already pending route transition, or a project that is no longer open returns an admission error and runs no steps. The tool does not open another project or automatically save/discard drafts. If a draft prompt is unanswered, execution remains pending until a decision, cancellation, or request timeout.

## Ordered commands and exact identities

Run up to 64 commands. Once Board is open, use them to: switch the visible Studio Board to Manual, rebuild an exact instance with `reset_space` and `data: { spaceUid, space }`, cheat one Item onto an exact free Space/x/y cell with `spawn_item`, enqueue one production request with `enqueue_line`, drop a live Item instance onto a Space/x/y cell with `move`, advance simulation time with `tick` (up to 600000 ms per command in whole 100 ms steps), reset to the authored start state with `reset`, and request Board text, full Runtime data, or compact live instances in one ordered batch. Give every command a unique top-level `id`. Read successful data from `structuredContent.steps[].result`, narrowed by step `type`; failed/skipped steps contain `error`. Use `spawn_item.result.itemId` and `enqueue_line.result.requestId` directly for subsequent calls. Each result describes its exact step, before later commands change the runtime. Full runtime data is in the structured result; the Markdown log remains concise. Read `schema({ format: "json",id: "BoardCommandStepSchema"})` for exact result shapes.

## Request settlement and cancellation

Request-level failures still have structuredContent: status failed, executionStatus not_started (no commands admitted) or unknown (execution settlement unconfirmed), empty steps, and failure with code, message, optional native requestId and cancellation state. Read BoardCommandRequestFailureSchema for that shape. Native requests time out after 120 seconds. cancellation requested only means cancel was sent; confirmed requires a renderer response after its operation stopped. Unknown execution may have committed effects, so do not blindly retry or assume the runtime mutation slot is free. Late renderer responses are recorded in diagnostics separately.

## Spawning, queue admission and movement

`spawn_item` rejects an occupied, reserved, or out-of-bounds cell without moving or removing another Item. `enqueue_line` takes `ownerItemId` from a Runtime snapshot and optionally `executionUid` for one Production use; copy it from `line_status.lines`, rather than passing a raw Line or Production UID. Omit `executionUid` to use the owner's current Default Production. It calls the same queue admission as a player click and reports the request ID plus current material and Autofill source coverage. This click does not advance time, run Autofill, or start a Job; follow it with `tick` to dispatch and inspect the Runtime afterward. An accepted request may wait when material is missing. `move` takes an instance ID from `spawn_item` or a Runtime snapshot and follows the player's drop rules: move into a free cell, interaction or swap with an occupied cell, or reject an invalid drop.

## Screenshots

`screenshot` waits for artwork loading, submitted drops and finite state-change feedback (interaction travel, artwork crossfade and Board transitions), then captures the visible Three.js Board canvas after a rendered frame; the automatically opened Board page must remain visible during capture. It includes the Board viewport without Studio controls, accepts no crop coordinates, and returns a PNG image block plus a public download URL paired with the command ID. Hover and recurring pulses do not block capture. The step fails if the scene or artwork is unavailable or capture does not finish within 15 seconds. You may request up to four screenshots in a batch; each image can make the response large. The URL is available while the MCP listener runs and the same project remains open.

## Runtime refresh and partial execution

Commands after `reset` use the fresh Board. A failed step stops the batch without undoing prior steps. Authoring writes through other MCP tools refresh the Board from the new project revision and reset its runtime; Manual mode stays selected. Full snapshots are not cropped, so requesting several can produce a very large response.

## Remove a live instance

`remove_item` takes `data: { itemId }` with an exact live instance ID, including IDs returned by `spawn_item`, and requires Manual mode. It uses canonical cheat removal, returning the removed `itemId`, `itemUid` and `previousLocation` only after the runtime transition commits. Ordinary active or queued Jobs block removal; use `cancel_job` and `clear_queue` first. Explicit removal does not run ending Lines. Buffered inputs return through ordinary placement, and owned Inventory Spaces and their contents are destroyed. Reserved material cannot be targeted; consumed identities no longer exist. A missing identity or blocked input return fails the step without changing the runtime. Removal neither advances time, resets the Board nor changes authored project data.

## Production controls

For production, use read-only `line_status({ ownerItemId })` with an exact live Board owner. It returns readable text and compact `structuredContent` matching `BoardLineStatusSchema`, without Item definitions. The same projection is the `result` of an ordered `line_status` step in `board_command`. Read `schema({ format: "json", id: "BoardLineStatusSchema" })` for the exact shape.

- `defaultProductionUid` is the raw authored UID of the effective Default Production, or null. It is distinct from the encoded `executionUid` used by execution commands.
- `queue` reports `used`, `capacity` and `available`; an owner without Production has `queue: null`, even if it owns Reactions or timers. Both active Jobs and pending Production requests occupy slots.
- `lines` evaluates Production bindings, including hidden ones: `executionUid`, `shown`, `enabled`, nullable resolved `runtimeMs`, `inputsReady`, zero-based input summaries, `ruleBlockers`, and separate `enqueue`/`start` objects with `allowed` and typed `blockers`. A failed Available Condition reports `availability-unmet` with `conditionUid`, `ruleSetUid` and the selected zero-based `ruleIndex`, even without a hint. An omitted Available Condition produces no rule blocker.
- `enqueue.allowed` describes accepting a **new request**. Missing concrete material may wait; Conditions, owner admission and queue capacity can reject it. `start.allowed` describes a **new direct start**, accounting also for busy owner, missing material and pending deliveries. It is not dispatch readiness of an existing request: dispatch releases that request's own slot and preserves already accepted work. `autofill` reports separate Board-source coverage for a new start.
- `jobs` contains active Production work, including hidden bindings: `jobId`, `executionUid`, captured `durationMs`, real work `remainingMs`, canonical `status: running | paused | awaiting-outcome`, `canContinue`, typed continuation `blockers`, and `materials.reserved`, the count of living reservations. Line gates and living Reserve validity control continuation; new-start supplies are not required again. Consume identities were destroyed at start, so their absence is normal, not a blocker. `remainingMs: 0` still means an active Job until settlement removes it, and its queue slot remains occupied.
- `requests` contains accepted `requestId` and `executionUid` identities, without claiming active work or payment. Missing inputs for another start do not imply that a running Job is unpaid. Use focused `runtime_snapshot` when exact living reserved-material identities are needed; there is no live consumed cohort to inspect.

Status is one pinned current read, not a reservation or a prediction that placement/outcome settlement will succeed; every action rechecks admission. `autofill_input` targets one `ownerItemId`, `executionUid`, and `inputIndex`: it schedules ordinary delivery without enqueueing a Job. `withdraw_input` returns one buffered material Item by default (`amount: "all"` returns all), and also clears pending requests for that Production use. `clear_queue` removes pending requests for the owner, optionally narrowed by `executionUid` or exact `requestId`; active Jobs stay. `cancel_job` requires an exact active `jobId` and its `ownerItemId`; committed consumed material is not refunded. These four mutations require Manual mode. Use a later `tick` and snapshot to observe delivery or Job progress.

Interval and Lifetime do not appear as Production requests or Jobs. Item and Space timer Lines can Consume direct Board materials, check Reserve presence and pay Counter costs immediately; Item timers also support exact Self Counter costs. Neither uses `autofill_input`, buffered material or delivery. Inspect the owner and resulting Items with `runtime_instances_json` or a focused Runtime snapshot after advancing time.

## Address one Production use

Copy an exact `executionUid` from `line_status.lines`. Each Production has its own recipe and execution identity. Board commands take the returned execution UID. The following uses an observed `executionUid`; `settled` is the cookbook response check below.

```js
const result = settled(await board_command({ commands: [
  { id: 'queue-recipe', type: 'enqueue_line', data: { ownerItemId, executionUid } },
  { id: 'inspect-recipe', type: 'line_status', data: { ownerItemId } }
] }));
```

This accepts a Production request without advancing time. Copy its `requestId` from the successful `enqueue_line` step when cancelling that exact request later. A timer's raw Line UID is not an enqueue target.

## Compact live instances

Use `runtime_instances_json` for compact live identities, definition UIDs/titles, real locations and remaining Lifetime duration, without repeating Item definitions. Optional `itemIds`, `itemUid` and Board `space` filters intersect. `missingItemIds` lists requested identities absent from runtime; filtered-out existing identities are not missing. Space includes only current Board locations, excluding held material and deliveries. A null duration means no Lifetime schedule. A remaining Lifetime of zero means its one-shot event has been reached, not that the owner has been removed. Interval and Production remain independent; inspect explicit Outcomes and the actual instance list for removal. Use an ordered `instances` batch step for the same projection between mutations.

## Full Board and runtime snapshots

Use the read-only `board_snapshot` and `runtime_snapshot` tools when no simulation action or ordered intermediate snapshot is needed. `board_snapshot` shows the current Space by default or a requested Space; it distinguishes an active Board, a Space defined in project references but not yet created, and an unknown Space. Disabled Board cells are absent receiving surface, reject placement and reservations, and appear as `#` in the ASCII map; `.` is an enabled empty cell. Its complete ASCII grid labels x/y axes and maps each symbol to an exact live item instance or delivery reservation. `runtime_snapshot` without arguments returns the complete canonical runtime, including every live Item and Job field and exact `spaceExecutionByInstance` generations, schedule phases and Reaction states. Pass a live instance `itemId` to inspect that Item's full state with its inputs, jobs, reserved materials, queued work, inbound deliveries, and owned Inventory Spaces. Consumed roots and their destroyed Inventories are absent. The `runtime` step in `board_command` also accepts `data.itemId` for this focused view. These outputs can be very large.

# Cookbook: typed live proof

Input schema: `urn:serakki:schema:mcp:board-command-input`, published directly as `board_command.inputSchema` in `tools/list`.

Schemas: `BoardCommandStepSchema` (per-step result), `BoardCommandRequestFailureSchema` (request failure), read through `schema({ format: "json" })`. MCP `structuredContent` includes `executionStatus` and `screenshotPublicationErrors` alongside those steps. Tool arguments are direct objects, not serialized `input`. Bind definition UIDs from project reads and live instance IDs from successful steps. Cookbook resets are deliberate fresh-start tests: coordinate with anyone sharing this Board before running them.

## Activate a container's Default Production and observe completion

Read `knowledge({ topic: 'gameplay-spaces' })` for the container authoring values. This helper requires a fully successful batch; when it throws, inspect the original structured response before deciding what to retry.

```js
function settled(response) {
  const batch = response.structuredContent;
  if (!batch || response.isError || batch.status !== 'success'
      || batch.executionStatus !== 'success'
      || batch.steps.some(step => step.status !== 'success')
      || batch.screenshotPublicationErrors.length) {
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
if (bags?.status !== 'success' || bags.type !== 'instances'
    || bags.result.instances.length !== 1) throw new Error('Select one exact bag instance');
const ownerItemId = bags.result.instances[0].itemId;
const observed = settled(await board_command({ commands: [
  { id: 'open-bag', type: 'enqueue_line', data: { ownerItemId } },
  { id: 'dispatch', type: 'tick', data: { elapsedMs: 100 } },
  { id: 'read-board', type: 'board', data: {} },
  { id: 'read-items', type: 'instances', data: {} },
  { id: 'capture', type: 'screenshot' }
] }));
```

**Pitfall:** omitting `executionUid` uses the live owner's Default Production, which must exist and be available. `enqueue_line.result.requestId` proves queue admission, rather than completion. Even a zero-duration Production needs dispatch. The 100 ms Tick is one canonical step; timed Production, deliveries or missing materials may need further observation with `line_status` and additional whole 100 ms steps. With no explicit Space filter, the `board` step's `result.space` identifies the current Board; compare it and instance locations with the intended Inventory, rather than merely accepting the helper's execution success. `instances` filters intersect; use singular `itemUid`. Authoring writes/reset invalidate previously observed runtime identities. Every command has a unique ID; `board` requires `data: {}`.

## Spawn an adaptive fixture, then use its returned identity

Select a genuinely free, unreserved, in-bounds cell for `{ space, x, y }` and an intentional drop destination `{ targetSpace, targetX, targetY }`. This assumes Manual mode was selected. Reuse `settled` from the preceding example.

```js
const fixture = settled(await board_command({ commands: [
  { id: 'spawn-fixture', type: 'spawn_item', data: { itemUid: sourceUid, space, x, y } }
] }));
const spawned = fixture.steps.find(step => step.id === 'spawn-fixture');
if (spawned?.status !== 'success' || spawned.type !== 'spawn_item') {
  throw new Error('Spawn did not return an instance identity');
}
const proof = settled(await board_command({ commands: [
  { id: 'drop-fixture', type: 'move', data: {
    itemId: spawned.result.itemId, space: targetSpace, x: targetX, y: targetY
  } },
  { id: 'inspect-target', type: 'instances', data: { space: targetSpace } },
  { id: 'capture-result', type: 'screenshot' }
] }));
const dropped = proof.steps.find(step => step.id === 'drop-fixture');
if (dropped?.status !== 'success' || dropped.type !== 'move') throw new Error('Drop failed');
const interaction = dropped.result;
```

**Pitfall:** a command cannot refer to a future result symbol inside the same submitted batch. Split after spawn and copy its `result.itemId`. A successful `move` can be a free-cell move or swap: narrow `interaction.kind` and inspect exact participants/effects in the result schema before claiming an Apply/Receive happened. Then verify receiver replacement, expected output identities/locations and preserved unrelated Items. Screenshots show appearance; typed runtime proves identity and state. A random movement sample does not prove authored 70/25/5 weights—verify those in canonical Line config. Inspect encoded PNG content independently if the client preview contradicts runtime or appears stale.

## Failure and cleanup

A step failure leaves earlier successful steps committed and later ones skipped; even a failing step may have applied effects. Read the runtime before recovery. Screenshot publication errors are separate from execution and do not turn successful steps into failed execution. Request `executionStatus: 'not_started'` proves no command execution was admitted; `'unknown'` leaves settlement unconfirmed. Cancellation `requested` is not `confirmed`. Do not retry unknown execution or assume another mutation can safely run yet.

To clean up one surviving fixture in Manual mode, use `{ id: 'remove-fixture', type: 'remove_item', data: { itemId } }` with its exact live identity. Ordinary queued/active work blocks removal: clear its queue and cancel exact Jobs first. Destroying a container also destroys its owned rooms and contents. For an intentionally disposable whole-Board test, finish with reset and restore Default mode:

```js
await board_command({ commands: [
  { id: 'restore-start', type: 'reset' },
  { id: 'restore-mode', type: 'mode', data: { mode: 'default' } }
] });
```

Automatic Board opening preserves runtime and mode. The existing draft Save / Discard / Cancel decision can hold admission pending; Cancel, blocked navigation, a pending route transition or a changed open project rejects it. Screenshots need the opened Board page to stay visible during capture. No authoring write is needed to test or clean up ephemeral runtime.
