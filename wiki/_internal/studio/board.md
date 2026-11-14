# Live Board verification

## Board admission

Use `board_command` to operate the ephemeral Studio Board. Before executing the batch, the tool automatically opens the Board page of the currently open project without resetting its runtime or changing mode; an already open Board is reused. You do not need to ask the user to open Board first. Unsaved drafts require the existing Save / Discard / Cancel decision in the Studio; the batch waits for that decision. Cancel, blocked or failed navigation, an already pending route transition, or a project that is no longer open returns an admission error and runs no steps. The tool does not open another project or automatically save/discard drafts. If a draft prompt is unanswered, execution remains pending until a decision, cancellation, or request timeout.

## Ordered commands and exact identities

Run up to 64 commands. Once Board is open, use them to: switch the visible Studio Board to Manual, rebuild an exact instance with `reset_space` and `data: { spaceUid, space }`, cheat one Item near a Space/x/y placement anchor with `spawn_item`, immediately start one Production with `start_line`, drop a live Item instance onto a Space/x/y cell with `move`, advance simulation time with `tick` (up to 600000 ms per command in whole 100 ms steps), reset to the authored start state with `reset`, and request Board text, full Runtime data, or compact live instances in one ordered batch. Give every command a unique top-level `id`. Read successful data from `structuredContent.steps[].result`, narrowed by step `type`; failed/skipped steps contain `error`. Use `spawn_item.result.itemId` and `start_line.result.jobId` directly for subsequent calls. Each result describes its exact step, before later commands change the runtime. Full runtime data is in the structured result; the Markdown log remains concise. Read `schema({ format: "json",id: "BoardCommandStepSchema"})` for exact result shapes.

## Display an exact runtime Space

Hint: show_space switch visible displayed Board screenshot gallery navigation runtime Space ID

`board` and `board_snapshot` only read the requested Space; they never navigate. Their map labels distinguish initialized instances from the current runtime selection. To change the visible Board, use:

```js
await board_command({ commands: [
  { id: "show-gallery", type: "show_space", data: { space: '["global","uid"]' } },
  { id: "capture-gallery", type: "screenshot" }
] });
```

Replace `space` with an exact initialized runtime Space ID copied from `runtime_snapshot.spaceUidByInstance` (the map values are authored Space UIDs). An Inventory instance includes its exact owner ID. A definition UID alone is not a runtime ID. Unknown or uninitialized targets fail with a hint; this command never creates a Space. It works in Manual mode and changes the canonical displayed selection and ordinary previous-Space navigation history only: no reset, Tick, time assignment, Item movement or inventory change. Automatic playback continues normally. Success returns `{space,spaceUid}`, confirming the rendered runtime target and its authored definition separately. The command waits for the target scene and finite transitions, and for settled lighting while playback is stopped, before the next step runs. Cancellation or render failure never claims success; an already committed selection can remain. Existing draft admission and partial-batch settlement still apply.

## Request settlement and cancellation

Request-level failures still have structuredContent: status failed, executionStatus not_started (no commands admitted) or unknown (execution settlement unconfirmed), empty steps, and failure with code, message, optional native requestId and cancellation state. Read BoardCommandRequestFailureSchema for that shape. Native requests time out after 120 seconds. cancellation requested only means cancel was sent; confirmed requires a renderer response after its operation stopped. Unknown execution may have committed effects, so do not blindly retry or assume the runtime mutation slot is free. Late renderer responses are recorded in diagnostics separately.

## Spawning, immediate Production starts and movement

`spawn_item` uses ordinary Drop from its Space/x/y anchor: occupied, disabled or out-of-bounds anchors select the nearest free enabled cell. Only insufficient capacity rejects placement atomically; the result reports the actual location. `start_line` takes `ownerItemId` and a required `productionUid` copied from `line_status.lines`. The owner must be idle, Available and Run while must pass and the complete material recipe must be ready. Success pays once and returns jobId, ownerItemId and the exact recipe UID; refusal changes nothing and retains no request. Zero-duration work also waits for a later eligible Tick. Blocked output keeps paid work. `move` follows ordinary drop, interaction and swap rules.

## Screenshots

Use `set_time` in Manual mode to set the live clock without a Tick. Pass `data: { time: 720 }` for noon or `data: { time: 0 }` for midnight. `time` is a number in game minutes from 0 inclusive to 1440 exclusive. The step returns the committed `result.time` and leaves Jobs, Interval timers and the authored start time intact. To compare light on the same Board, alternate `set_time` and `screenshot` in one ordered batch.

`screenshot` waits for artwork loading, submitted drops and finite state-change feedback (interaction travel, artwork crossfade and Board transitions). When playback is stopped, it also waits for the rendered lighting to settle at the current game time, including after a `tick` or `set_time` in the same batch. It captures the visible Three.js Board canvas without Studio controls. The automatically opened Board page must remain visible. The step accepts no crop coordinates and returns a PNG image block plus a public download URL paired with the command ID. Hover and recurring pulses do not block capture. The step fails if the scene or artwork is unavailable or capture does not finish within 15 seconds. You may request up to four screenshots in a batch. The URL is available while the MCP listener runs and the same project remains open.

## Runtime refresh and partial execution

Commands after `reset` use the fresh Board. A failed step stops the batch without undoing prior steps. Authoring writes through other MCP tools refresh the Board from the new project revision and reset its runtime; Manual mode stays selected. Full snapshots are not cropped, so requesting several can produce a very large response.

## Remove a live instance

`remove_item` takes `data: { itemId }` with an exact live Board identity and requires Manual mode. It uses canonical cheat removal and returns `itemId`, `itemUid` and `previousLocation` only after commit. Ordinary active work blocks removal; use `cancel_job` first. Removal destroys the owner’s Inventory Spaces and their contents/work without timer or completion Outcomes. Consumed identities no longer exist, and no buffer or reserved tool must be returned. Removal does not advance time, reset the Board or edit authored data.

## Production controls

For production, use read-only `line_status({ ownerItemId })` with an exact live Board owner. It returns readable text and compact `structuredContent` matching `BoardLineStatusSchema`, without Item definitions. The same projection is the `result` of an ordered `line_status` step in `board_command`. Read `schema({ format: "json", id: "BoardLineStatusSchema" })` for the exact shape.

- Commands, Jobs and status rows use the exact authored recipe UID as `productionUid`, qualified by the runtime owner. Every start names it explicitly.
- `lines` evaluates Production recipes, including hidden ones: `productionUid`, `shown`, `enabled`, fixed `runtimeMs`, `inputsReady`, zero-based input summaries, `ruleBlockers`, and a `start` object with `allowed` and typed `blockers`. A failed Available or Run while Condition reports `availability-unmet` with `conditionUid`, `ruleSetUid` and the selected zero-based `ruleIndex`, even without a hint. An omitted Condition produces no rule blocker.
- `start.allowed` describes a new immediate start, accounting for Available and Run while, complete inputs and a busy owner. Material input summaries expose availableQuantity from current Board supply without claiming it.
- `jobs` contains already-paid active work: `jobId`, `productionUid`, captured `durationMs`, `remainingMs`, canonical `status: running | paused | awaiting-outcome`, `canContinue` and continuation `blockers`. Live Run while controls ongoing work; spent materials are not required again. Tool Conditions can pause and resume with any matching replacement. Zero remaining time still owns a Job until successful settlement; blocked output does not refund or charge again.

Status is one pinned read, not a claim or output-success prediction. `cancel_job` requires the exact active `jobId` and `ownerItemId`, requires Manual mode and discards paid work without refunds or return placement. Use `tick` and a subsequent pinned read to observe progression.

Intervals own no Production Jobs. Their direct atomic Outcome plans may use Order to start ordinary paid Production. Ordinary Run while Conditions express reusable tools. Inspect live instances or a focused Runtime snapshot after advancing time.

## Address one Production recipe

Copy an exact `productionUid` from `line_status.lines`. Each recipe has one authored UID. Board commands use that returned UID directly alongside its exact runtime owner. The following uses an observed `productionUid`; `settled` is the cookbook response check below.

```js
const result = settled(await board_command({ commands: [
  { id: 'start-recipe', type: 'start_line', data: { ownerItemId, productionUid } },
  { id: 'inspect-recipe', type: 'line_status', data: { ownerItemId } }
] }));
```

This attempts an immediate Production start without advancing the world clock. Copy `jobId` from the successful `start_line` step when cancelling work that still exists. Every Job waits for a later eligible Tick, including zero duration; Manual mode requires explicit Tick advancement. An Interval UID is not a Production target.

## Exact fixture relocation

Hint: relocate_item debug transfer cross-Space Inventory runtime instance preserve Job Counter schedule

Use `board_command({ commands: [{ id: "fixture-transfer", type: "relocate_item", data: { itemId, targetSpace, x, y } }] })` to transfer one exact living instance between already initialized Spaces. `targetSpace` is an exact runtime key from live state, including the selected owner's Inventory key; a Space definition UID does not select an Inventory instance. The command requires Manual mode and an ephemeral Studio session. It rejects save-backed sessions.

This debug command preserves `itemId`, Counter values and bounds, Inventory bindings and their complete contents, Interval phases, interaction sequence and the owner's paid Job/progress. Only location and the optimistic revision change. Current/previous Board and world time remain unchanged; no Tick, Apply, Receive, Swap, consumption, nearest-empty fallback or Space initialization runs. The next eligible Tick evaluates Run while and other physical queries in the destination. An interaction-held Item, occupied cell, masked/out-of-bounds cell, missing instance or placement in the owner's own Inventory/descendant rejects atomically. Relocating to the same currently occupied source cell is allowed and revises that surviving identity.

The compact success result is `{ itemId, itemUid, previousLocation, location }`. An entire Board batch retains its ordinary ordered partial-commit contract; this individual command admits its exact transfer atomically. `move` remains an ordinary player drop with gameplay contact rules.

## Compact live instances

Use `runtime_instances_json` for compact live identities, definition UIDs/titles, Board locations and saved per-Interval phases without repeating definitions. Optional `itemIds`, `itemUid`, `itemUids` and Board `space` filters intersect. `itemUids` matches any of up to 200 exact definition UIDs, allowing one selected actor cohort across rooms. These reads return every match without pagination or silent truncation; filter large worlds before requesting them. `missingItemIds` distinguishes absent identities from existing ones excluded by filters. Null schedule means no intervals; otherwise it maps each Interval UID to `{ remainingMs, pulseSequence }`. All living Items have Board locations. The ordered `instances` batch step returns the same projection between mutations.

## Full Board and runtime snapshots

Use read-only `board_snapshot` and `runtime_snapshot` when no simulation mutation or ordered intermediate read is needed. Board reads distinguish initialized (selected or not selected), defined-but-uninitialized and unknown Spaces. Disabled cells appear as `#`, enabled empty cells as `.`, and occupied symbols name exact live Board identities. Runtime reads include live Items, Jobs, Item timer state with exact initialized Space instances. A focused `itemId` read includes that owner, its work and owned Inventory Spaces. Consumed identities and destroyed rooms are absent. No buffers, reserved identities or deliveries are serialized. The ordered `runtime` batch step accepts the same focused owner.

# Cookbook: typed live proof

Input schema: `urn:serakki:schema:mcp:board-command-input`, published directly as `board_command.inputSchema` in `tools/list`.

Schemas: `BoardCommandStepSchema` (per-step result), `BoardCommandRequestFailureSchema` (request failure), read through `schema({ format: "json" })`. MCP `structuredContent` includes `executionStatus` and `screenshotPublicationErrors` alongside those steps. Tool arguments are direct objects, not serialized `input`. Bind definition UIDs from project reads and live instance IDs from successful steps. Cookbook resets are deliberate fresh-start tests: coordinate with anyone sharing this Board before running them.

Pass `publishEvidence: true` to share the original batch as an MCP resource at `structuredContent.evidenceUri`. Its JSON captures the project ID, submitted commands and structured receipt, including any failed or skipped steps. PNG bytes and download URLs stay in the immediate tool response. A Board reset or a later command does not change a captured receipt. Each MCP listener retains up to 16 distinct Board captures of up to 256 KiB each. Eviction, leaving the project or disabling Local MCP expires the URI. If the capture exceeds the limit or the project changes during the batch, `structuredContent.evidenceUnavailable` explains why and the command receipt still describes execution.

## Activate a container's Action recipe and observe completion

Hint: board verify production completion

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
  { id: 'viewed-board', type: 'board', data: {} },
  { id: 'find-bag', type: 'instances', data: { itemUid: bagUid } }
] }));
const bags = setup.steps.find(step => step.id === 'find-bag');
if (bags?.status !== 'success' || bags.type !== 'instances'
    || bags.result.instances.length !== 1) throw new Error('Select one exact bag instance');
const viewedBoard = setup.steps.find(step => step.id === 'viewed-board');
const bag = bags.result.instances[0];
if (viewedBoard?.status !== 'success' || viewedBoard.type !== 'board'
    || bag.location.space !== viewedBoard.result.space) {
  throw new Error('Select a bag on the viewed Board for this one-step example');
}
const ownerItemId = bag.itemId;
const observed = settled(await board_command({ commands: [
  { id: 'open-bag', type: 'start_line', data: { ownerItemId, productionUid: enterBagProduction.uid } },
  { id: 'finish-entry', type: 'tick', data: { elapsedMs: 100 } },
  { id: 'read-board', type: 'board', data: {} },
  { id: 'read-items', type: 'instances', data: {} },
  { id: 'capture', type: 'screenshot' }
] }));
```

**Pitfall:** `productionUid` is required. Copy the exact portal recipe UID from the authored `enterBagProduction` or discover it through `line_status`; never substitute an Interval UID. `start_line.result.jobId` proves accepted paid start, not completed output. Every Job, including zero duration, waits for a later eligible Tick; blocked output retains the ready Job. Missing material refuses the command, so a later retry is explicit. The one-step example selects an owner on the viewed Board. A background owner waits for its normal rotation visit; inspect Job and Board status rather than assuming a 100 ms advance completed it. Further Tick steps advance already running timed work. With no explicit Space filter, board.result.space identifies the viewed instance; compare it and Item locations with the intended Inventory. Instance filters intersect; use `itemUid` for one definition or `itemUids` for any of several exact definitions. Authoring writes/reset invalidate previous live identities. Every command has a unique ID and board requires data: {}.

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

To clean up one surviving fixture in Manual mode, use `{ id: 'remove-fixture', type: 'remove_item', data: { itemId } }` with its exact live identity. Ordinary active work blocks removal: cancel exact Jobs first. Destroying a container also destroys its owned rooms and contents. For an intentionally disposable whole-Board test, finish with reset and restore Default mode:

```js
await board_command({ commands: [
  { id: 'restore-start', type: 'reset' },
  { id: 'restore-mode', type: 'mode', data: { mode: 'default' } }
] });
```

Automatic Board opening preserves runtime and mode. The existing draft Save / Discard / Cancel decision can hold admission pending; Cancel, blocked navigation, a pending route transition or a changed open project rejects it. Screenshots need the opened Board page to stay visible during capture. No authoring write is needed to test or clean up ephemeral runtime.
