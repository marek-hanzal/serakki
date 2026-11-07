# Live Board verification

## Board admission

Use `board_command` to operate the ephemeral Studio Board. Before executing the batch, the tool automatically opens the Board page of the currently open project without resetting its runtime or changing mode; an already open Board is reused. You do not need to ask the user to open Board first. Unsaved drafts require the existing Save / Discard / Cancel decision in the Studio; the batch waits for that decision. Cancel, blocked or failed navigation, an already pending route transition, or a project that is no longer open returns an admission error and runs no steps. The tool does not open another project or automatically save/discard drafts. If a draft prompt is unanswered, execution remains pending until a decision, cancellation, or request timeout.

## Ordered commands and exact identities

Run up to 64 commands. Once Board is open, use them to: switch the visible Studio Board to Manual, rebuild an exact instance with `reset_space` and `data: { spaceUid, space }`, cheat one Item onto an exact free Space/x/y cell with `spawn_item`, enqueue one production request with `enqueue_line`, drop a live Item instance onto a Space/x/y cell with `move`, advance simulation time with `tick` (up to 600000 ms per command in whole 100 ms steps), reset to the authored start state with `reset`, and request Board text, full Runtime data, or compact live instances in one ordered batch. Give every command a unique top-level `id`. Read successful data from `structuredContent.steps[].result`, narrowed by step `type`; failed/skipped steps contain `error`. Use `spawn_item.result.itemId` and `enqueue_line.result.requestId` directly for subsequent calls. Each result describes its exact step, before later commands change the runtime. Full runtime data is in the structured result; the Markdown log remains concise. Read `schema({ format: "json",id: "BoardCommandStepSchema"})` for exact result shapes.

## Request settlement and cancellation

Request-level failures still have structuredContent: status failed, executionStatus not_started (no commands admitted) or unknown (execution settlement unconfirmed), empty steps, and failure with code, message, optional native requestId and cancellation state. Read BoardCommandRequestFailureSchema for that shape. Native requests time out after 120 seconds. cancellation requested only means cancel was sent; confirmed requires a renderer response after its operation stopped. Unknown execution may have committed effects, so do not blindly retry or assume the runtime mutation slot is free. Late renderer responses are recorded in diagnostics separately.

## Spawning, queue admission and movement

`spawn_item` rejects occupied, disabled or out-of-bounds cells atomically. `enqueue_line` takes `ownerItemId` and optionally a `productionUid` copied from `line_status.lines`; omission selects the current Default Production. Acceptance returns the request ID, runtime owner ID and exact authored Production recipe UID. Input coverage is read separately. It neither advances time nor starts a Job. Use `tick` to dispatch, then `line_status` or a Runtime read for current Board input readiness. Missing supply can wait without claiming partial materials. `move` follows ordinary drop, interaction and swap rules.

## Screenshots

`screenshot` waits for artwork loading, submitted drops and finite state-change feedback (interaction travel, artwork crossfade and Board transitions), then captures the visible Three.js Board canvas after a rendered frame; the automatically opened Board page must remain visible during capture. It includes the Board viewport without Studio controls, accepts no crop coordinates, and returns a PNG image block plus a public download URL paired with the command ID. Hover and recurring pulses do not block capture. The step fails if the scene or artwork is unavailable or capture does not finish within 15 seconds. You may request up to four screenshots in a batch; each image can make the response large. The URL is available while the MCP listener runs and the same project remains open.

## Runtime refresh and partial execution

Commands after `reset` use the fresh Board. A failed step stops the batch without undoing prior steps. Authoring writes through other MCP tools refresh the Board from the new project revision and reset its runtime; Manual mode stays selected. Full snapshots are not cropped, so requesting several can produce a very large response.

## Remove a live instance

`remove_item` takes `data: { itemId }` with an exact live Board identity and requires Manual mode. It uses canonical cheat removal and returns `itemId`, `itemUid` and `previousLocation` only after commit. Ordinary active or queued work blocks removal; use `cancel_job` and `clear_queue` first. Removal destroys the owner’s Inventory Spaces and their contents/work without expiry or completion reactions. Consumed identities no longer exist, and no buffer or reserved tool must be returned. Removal does not advance time, reset the Board or edit authored data.

## Production controls

For production, use read-only `line_status({ ownerItemId })` with an exact live Board owner. It returns readable text and compact `structuredContent` matching `BoardLineStatusSchema`, without Item definitions. The same projection is the `result` of an ordered `line_status` step in `board_command`. Read `schema({ format: "json", id: "BoardLineStatusSchema" })` for the exact shape.

- `defaultProductionUid` is the effective Default recipe UID, or null. Commands, requests, Jobs and status rows use that same raw authored UID as `productionUid`, qualified by the runtime owner.
- `queue` reports `used`, `capacity` and `available`; an owner without Production has `queue: null`, even if it owns Reactions or timers. Both active Jobs and pending Production requests occupy slots.
- `lines` evaluates Production recipes, including hidden ones: `productionUid`, `shown`, `enabled`, fixed `runtimeMs`, `inputsReady`, zero-based input summaries, `ruleBlockers`, and separate `enqueue`/`start` objects with `allowed` and typed `blockers`. A failed Available Condition reports `availability-unmet` with `conditionUid`, `ruleSetUid` and the selected zero-based `ruleIndex`, even without a hint. An omitted Available Condition produces no rule blocker.
- `enqueue.allowed` describes admission of a new request. Missing material may wait; Conditions, Counter affordability and queue capacity can reject it. `start.allowed` describes a new start, also accounting for a busy owner and missing material. Existing-request dispatch releases that request’s own queue slot. Material input summaries expose `availableQuantity` from current Board supply, not stored or incoming stock.
- `jobs` contains already-paid active work: `jobId`, `productionUid`, captured `durationMs`, `remainingMs`, canonical `status: running | paused | awaiting-outcome`, `canContinue` and continuation `blockers`. Live Available controls ongoing work; spent material and Counter costs are not rechecked. Tool Conditions can pause and resume with any matching replacement. Zero remaining time still owns a Job and queue slot until successful settlement; blocked output does not refund or charge again.
- `requests` contains accepted `requestId` and `productionUid` identities only. Waiting intent has no payment, selected material plan or partial claim. Missing supply for another start never means a running Job is unpaid.

Status is one pinned read, not a claim or output-success prediction. `clear_queue` removes pending intent, optionally narrowed by `productionUid` or exact `requestId`, leaving active work alone. `cancel_job` requires the exact active `jobId` and `ownerItemId` and discards paid work without refund or return placement. Both mutations require Manual mode. There are no autofill/withdraw commands. Use `tick` and a subsequent pinned read to observe progression.

Intervals do not appear as Production requests or Jobs. Item timers run direct atomic Outcome plans without input payments. Ordinary Available Conditions express reusable tools. Inspect live instances or a focused Runtime snapshot after advancing time.

## Address one Production recipe

Copy an exact `productionUid` from `line_status.lines`. Each recipe has one authored UID. Board commands use that returned UID directly alongside its exact runtime owner. The following uses an observed `productionUid`; `settled` is the cookbook response check below.

```js
const result = settled(await board_command({ commands: [
  { id: 'queue-recipe', type: 'enqueue_line', data: { ownerItemId, productionUid } },
  { id: 'inspect-recipe', type: 'line_status', data: { ownerItemId } }
] }));
```

This accepts a Production request without advancing time. Copy its `requestId` from the successful `enqueue_line` step when cancelling that exact request later. A timer's raw Line UID is not an enqueue target.

## Compact live instances

Use `runtime_instances_json` for compact live identities, definition UIDs/titles, Board locations and saved per-Interval phases without repeating definitions. Optional `itemIds`, `itemUid` and Board `space` filters intersect. `missingItemIds` distinguishes absent identities from existing ones excluded by filters. Null schedule means no intervals; otherwise it maps each Interval UID to `{ remainingMs, pulseSequence }`. All living Items have Board locations. The ordered `instances` batch step returns the same projection between mutations.

## Full Board and runtime snapshots

Use read-only `board_snapshot` and `runtime_snapshot` when no simulation mutation or ordered intermediate read is needed. Board reads distinguish active, defined-but-uninitialized and unknown Spaces. Disabled cells appear as `#`, enabled empty cells as `.`, and occupied symbols name exact live Board identities. Runtime reads include live Items, Jobs, queues, Item Reaction and timer state with exact initialized Space instances. A focused `itemId` read includes that owner, its work and owned Inventory Spaces. Consumed identities and destroyed rooms are absent. No buffers, reserved identities or deliveries are serialized. The ordered `runtime` batch step accepts the same focused owner.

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

**Pitfall:** omitting `productionUid` uses the live owner's Default Production, which must exist and be available. `enqueue_line.result.requestId` proves queue admission, rather than completion. Even a zero-duration Production needs dispatch. The 100 ms Tick is one canonical step; timed Production or missing materials may need further observation with `line_status` and additional whole 100 ms steps. With no explicit Space filter, the `board` step's `result.space` identifies the current Board; compare it and instance locations with the intended Inventory, rather than merely accepting the helper's execution success. `instances` filters intersect; use singular `itemUid`. Authoring writes/reset invalidate previously observed runtime identities. Every command has a unique ID; `board` requires `data: {}`.

## Spawn an adaptive fixture, then use its returned identity

Select a genuinely free, enabled, in-bounds cell for `{ space, x, y }` and an intentional drop destination `{ targetSpace, targetX, targetY }`. This assumes Manual mode was selected. Reuse `settled` from the preceding example.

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
