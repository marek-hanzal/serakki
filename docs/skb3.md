# SKB3 binary protocol (`serakki-binary-3`)

Normative reference specification for the binary protocol between Serakki hosts (TypeScript Worker / Node-API / WebAssembly) and the C++ engine (`@engine`).

Every implementation (C++ engine and TypeScript host) implements directly against this specification. Neither side is a code generator or schema source for the other.

## Framing & wire primitives

All multi-byte fixed integers and floats are little-endian. Every message begins with a 4-byte magic followed by a 1-byte `MessageKind`:

| Offset | Type | Value |
| --- | --- | --- |
| 0..3 | `[u8; 4]` | `0x53 0x4b 0x42 0x33` (`"SKB3"`, LE `u32` `0x33424b53`) |
| 4 | `u8` | `MessageKind` |

`wireFormat` advertised by native bindings is `"serakki-binary-3"`.

Every reader validates complete consumption (no trailing bytes), canonical primitive encodings, UTF-8 validity, and bounded collection counts. Any violation rejects the whole message with `InvalidMessage` (`65537`) without producing a partial value or mutating engine state.

### Primitive types

| Type | Wire representation | Admission rules |
| --- | --- | --- |
| `u8` | 1 unsigned byte | — |
| `bool` | 1 byte: `0` = `false`, `1` = `true` | Values `> 1` rejected |
| `varint` | Minimal unsigned LEB128 (1..10 bytes) | 10th byte `<= 1`; trailing `0x00` byte after first byte rejected. Safe-integer fields (`id`, `revision`, `sequence`, coordinates, durations, counts) must be `<= 2^53 - 1` (`9007199254740991`). Definition UIDs (`uid`) are positive `u32` (`1 .. 2^32 - 1`) unless `0` is explicitly permitted. |
| `zigzag` | `varint((u64(v) << 1) ^ u64(v >> 63))` | Decoded as `i64(u >> 1) ^ -i64(u & 1)` |
| `f64` | Compact finite IEEE 754 `binary64` without `-0.0`: normalize `v += 0.0`. If `units = round(v * 100)` satisfies `\|units\| <= 2^50` and `units / 100 === v`, write `varint(zigzag(units) << 1)` (LSB `0`). Otherwise write `u8(1)` followed by 8-byte LE IEEE 754 `binary64`. | Rejects `NaN`, `±Infinity`, `-0.0` (`0x8000000000000000`), odd tag `!= 1`, out-of-range short units (`\|units\| > 2^50`), and non-canonical long form for values that fit the short form. |
| `text` | `varint(byteLen)` + `byteLen` UTF-8 bytes | Rejects invalid UTF-8 (overlong sequences, surrogates `U+D800..U+DFFF`, code points `> U+10FFFF`). Leading BOM is preserved as payload data. |
| `opt<T>` / `null<T>` | `u8(0)` (absent / `null`), or `u8(1)` followed by `T` | Values `> 1` rejected |
| `array<T>` | `varint(count)` followed by `count` elements of `T` | `count <= remainingBytes / minElementBytes` |
| `value` | Tagged dynamic value for `construct.config` and standalone `MessageKind::value` | Tag `u8`: `0` = `null`, `1` = `false`, `2` = `true`, `4` + `text` = string, `5` + `array<value>` = array, `6` + `varint(count)` + `(text, value)*` = object, `7` + `zigzag` = signed integer in `[-(2^53 - 1), 2^53 - 1]`. Other tags are invalid. |

## Message kinds

| Code | Name | Direction | Purpose |
| --- | --- | --- | --- |
| `0` | `construct` | Host → Engine | Create a session (`new` or `restore`) |
| `1` | `command` | Bidirectional | Execute command request / command reply |
| `2` | `query` | Bidirectional | Execute read-only query / query reply |
| `3` | `control` | Bidirectional | Execute ephemeral control / control reply |
| `5` | `inspection` | Engine → Host | World invariant inspection report |
| `6` | `failure` | Engine → Host | Out-of-band failure envelope (`nativeError` / WASM status 1) |
| `7` | `value` | Host-local | Standalone tagged `value` (rejected by engine entrypoints) |

## Shared compound layouts

All fields are positional in the exact order listed. No field names appear on the wire.

### `Location`
1. `space: varint`
2. `x: varint`
3. `y: varint`

### `CounterState`

Values and effective bounds are signed whole amounts in `[-1,000,000, 1,000,000]`.

1. `flags: u8` — bit `0`: has `min`, bit `1`: has `max` (bits `2..7` must be `0`)
2. `value: zigzag`
3. `[min: zigzag]` if bit `0`
4. `[max: zigzag]` if bit `1`

### `StateItem`
1. `id: varint`
2. `revision: varint`
3. `flags: u8` — bit `0`: has `itemHoldId`, bit `1`: has `counters`, bit `2`: has `schedule` (bits `3..7` must be `0`)
4. `[itemHoldId: varint]` if bit `0`
5. `itemUid: varint`
6. `location: Location`
7. `[counters: array<(counterUid: varint, state: CounterState)>]` if bit `1`
8. `[schedule: array<(intervalUid: varint, remainingMs: varint)>]` if bit `2`

### `JobState`
1. `id: varint`
2. `ownerItemId: varint`
3. `productionUid: varint`
4. `durationMs: varint`
5. `remainingMs: varint`

### `SpaceState`
1. `id: varint`
2. `ownerId: varint` (`0` for global Space)
3. `creatingDef: varint`
4. `activeDef: varint`

### `AtmosphereTransition`
1. `fromAtmosphereUid: varint`
2. `durationMs: varint`
3. `elapsedMs: varint`

### `SpaceAtmosphere`
1. `space: varint`
2. `atmosphereUid: varint`
3. `transition: opt<AtmosphereTransition>`

### `WorldState`
1. `flags: u8` — bit `0`: `entrySeen`, bit `1`: `cheats.everEnabled`, bit `2`: `cheats.speedUpGameplay`, bit `3`: has `previousSpace`, bit `4`: has `currentPlaylistUid`, bit `5`: has `atmosphereBySpace` (bits `6..7` must be `0`)
2. `timeOfDayMs: varint`
3. `currentSpace: varint`
4. `[previousSpace: varint]` if bit `3`
5. `[currentPlaylistUid: varint]` if bit `4`
6. `spaces: array<SpaceState>`
7. `items: array<StateItem>`
8. `jobs: array<JobState>`
9. `[atmosphereBySpace: array<SpaceAtmosphere>]` if bit `5`

### `Checkpoint`
1. `sequence: varint`
2. `identityCursor: varint`
3. `random: [varint; 4]` (each `<= 0xFFFFFFFF`)
4. `state: WorldState`

### `Failure`
1. `kind: u8`:
   - `0` (plain code): `code: varint` → `{ code }`
   - `1` (deciding references): `code: varint`, `refs: array<FailureRef>` → `[code, ...refs]`
     - `FailureRef`: `fieldId: u8`:
       - `1..17` (`itemId`, `itemUid`, `itemCount`, `entityId`, `ownerItemId`, `productionUid`, `inputIndex`, `space`, `spaceUid`, `atmosphereUid`, `phaseUid`, `counterUid`, `groupUid`, `definitionsUid`, `conditionUid`, `ruleSetUid`, `ruleIndex`): `value: varint` → `[fieldId, value]`
       - `18` (`reason`): `value: text` → `[18, value]`
       - `19` (`jobIds`): `jobId: varint` → `[19, [jobId]]`
   - `2` (interaction unavailable): `code: varint`, `interactionUid: varint`, `branch: u8` (`0` = `"dragged"`, `1` = `"target"`), `detailKind: u8`:
     - `0` (`"subject-changed"`): `itemId: varint`
     - `1` (`"availability-unmet"`): `flags: u8` (bit `0`: `active`, bit `1`: `hasHint`, bit `2`: has `conditionUid`, bit `3`: has `ruleSetUid`, bit `4`: has `ruleIndex`; bits `5..7` = `0`), `[conditionUid: varint]`, `[ruleSetUid: varint]`, `[ruleIndex: varint]`
   - `3` (runtime invalid / world issues): `code: varint`, `issues: array<WorldIssue>`:
     - `WorldIssue` tag `u8`:
       - `0` (`item:counter`): `itemId: varint`, `counterUid: varint`, `known: bool` (`true` = `"invalid"`, `false` = `"unexpected"`)
       - `1` (`item:schedule`): `itemId: varint`, `reason: u8` (`0` = `"unexpected-state"`, `1` = `"missing-state"`, `2` = `"invalid-phase"`)
       - `2` (`atmosphere:state`): `space: varint`
       - `3` (`music:playlist-missing`): `playlistUid: varint`
       - `4` (`job:owner-missing`): `jobId: varint`, `ownerItemId: varint`
       - `5` (`job:line-missing`): `jobId: varint`, `ownerItemId: varint`, `productionUid: varint`
       - `6` (`job:time-invalid`): `jobId: varint`, `durationMs: varint`, `remainingMs: varint`, `reason: u8` (`0` = `"invalid-duration"`, `1` = `"remaining-exceeds-duration"`)
       - `7` (`location:unavailable`): `itemId: varint`, `location: Location`
       - `8` (`location:occupied`): `itemIds: array<varint>`, `location: Location`

### `Event` (committed command facts)
Each event starts with `tag: u8`:

| Tag | Event type | Positional fields |
| --- | --- | --- |
| `0` | `job:started` | `space: varint`, `jobId: varint`, `ownerItemId: varint`, `itemUid: varint`, `productionUid: varint` |
| `1` | `job:completed` | `space: varint`, `jobId: varint`, `ownerItemId: varint`, `itemUid: varint`, `productionUid: varint` |
| `2` | `job:aborted` | `space: varint`, `jobId: varint`, `ownerItemId: varint`, `itemUid: varint`, `productionUid: varint`, `reason: u8` (`0` = `"owner-removed"`, `1` = `"player-cancelled"`) |
| `3` | `space:reset` | `space: varint`, `spaceUid: varint` |
| `4` | `item:moved` | `itemId: varint`, `itemUid: varint`, `previousLocation: Location`, `location: Location` |
| `5` | `item:placed` | `itemId: varint`, `itemUid: varint`, `previousLocation: Location`, `location: Location`, `originItemId: varint` |
| `6` | `item:swapped` | `sourceItemId: varint`, `sourceItemUid: varint`, `targetItemId: varint`, `targetItemUid: varint`, `sourceLocation: Location`, `targetLocation: Location` |
| `7` | `item:interacted` | `space: varint`, `sourceItemId: varint`, `sourceItemUid: varint`, `targetItemId: varint`, `targetItemUid: varint`, `interactionUid: varint`, `flags: u8` (bit `0`: `receive`, bit `1`: `via="move"`, bit `2`: has `targetLocation`), `[targetLocation: Location]` |
| `8` | `item:disappeared` | `space: varint`, `itemId: varint`, `itemUid: varint`, `location: Location` |
| `9` | `counter:changed` | `itemId: varint`, `itemUid: varint`, `counterUid: varint`, `previous: CounterState`, `state: CounterState` |
| `10` | `item:removed` | `snapshot: StateItem` |
| `11` | `item:spawned` | `itemId: varint`, `itemUid: varint`, `originItemId: varint`, `location: Location` |
| `12` | `item:consumed` | `space: varint`, `sourceItemId: varint`, `ownerItemId: varint`, `itemUid: varint`, `sourceLocation: Location` |
| `13` | `current-space:changed` | `previousSpace: varint`, `currentSpace: varint`, `destroyedSpaceUid: opt<varint>` |
| `14` | `space:init` | `space: varint`, `spaceUid: varint` |

### Reference & interaction sub-records

- **`Origin`** (`u8` tag):
  - `0` (`tool`): empty
  - `1` (`board` bare, non-UI): empty
  - `2` (`board` with epoch, UI): `boardEpoch: varint`
  - `3` (`detail`, UI): `watchId: varint`
- **`ItemRef`** (`u8` tag):
  - `0` (semantic): `itemId: varint`, `itemUid: varint`, `location: Location`
  - `1` (exact): `itemId: varint`, `revision: varint`
- **`SlotTarget`**: `location: Location`, `occupant: null<(itemId: varint, itemUid: varint)>`
- **`ExactSlotTarget`**: `location: Location`, `occupant: null<(itemId: varint, revision: varint)>`
- **`MovedActor`**: `itemId: varint`, `revision: varint`, `previousLocation: Location`, `location: Location`
- **`InteractedActor`**: `itemId: varint`, `previousRevision: varint`, `previousLocation: Location`, `current: null<(itemId: varint, itemUid: varint, revision: varint, location: Location)>`
- **`DropResult`** (`kind: u8` = `DropKind`):
  - `1` (`move`): `MovedActor`
  - `2` (`swap`): `source: MovedActor`, `target: MovedActor`
  - `3` (`interaction`): `interactionUid: varint`, `on: u8` (`0` = `"apply"`, `1` = `"receive"`), `source: InteractedActor`, `target: InteractedActor`, `targetItemUid: varint`
  - `4` (`ignored`): `itemId: varint`, `location: Location` (reason is always `"same-location"`)
  - `5` (`reject`): `reason: u8` (`1..5`: `occupied`, `blocked`, `stale_source`, `stale_target`, `invalid_target`), `itemId: varint`, `targetItemId: opt<varint>`

---

## `MessageKind::construct` (`0`, Host → Engine)

1. `config: value` (authored `CoreGameConfig`)
2. `simpleMode: bool`
3. `cheats: bool`
4. `initialKind: u8`:
   - `0` (`new`): `random: [varint; 4]`
   - `1` (`restore`): `checkpoint: Checkpoint`

---

## `MessageKind::command` (`1`)

### Request (Host → Engine)
1. `flags: u8` — bit `0`: `measure` (bits `1..7` must be `0`)
2. `op: varint`
3. `<payload for op>` (omitted for unknown ops; unknown ops fail with `UnsupportedOperation` in a `command` error reply)

| Op | Name | Request payload | Accepted result (`outcome = 0`) |
| --- | --- | --- | --- |
| `1` | `session.preferences` | `simpleMode: bool`, `cheats: bool` | *(empty → `null`)* |
| `2` | `game.acknowledgeEntry` | *(empty)* | `bool` |
| `3` | `cheat.setSpeedUp` | `enabled: bool` | `everEnabled: bool`, `speedUpGameplay: bool` |
| `4` | `cheat.setWorldTime` | `timeOfDayMs: varint` | *(empty → `null`)* |
| `5` | `game.start` | *(empty)* | *(empty → `null`)* |
| `6` | `cheat.spawnItem` | `itemUid: varint`, `origin: opt<Location>` | `StateItem` |
| `7` | `interaction.hold` | `itemId: varint`, `itemUid: varint`, `location: Location` | `opt<(itemId: varint, holdId: varint)>` (absent → `null`) |
| `8` | `interaction.release` | `itemId: varint`, `holdId: varint` | *(empty → `null`)* |
| `9` | `cheat.removeItem` | `origin: Origin`, `item: ItemRef` | `StateItem` |
| `10` | `studio.showSpace` | `space: varint` | *(empty → `null`)* |
| `11` | `studio.relocateItem` | `itemId: varint`, `location: Location` | `itemId: varint`, `itemUid: varint`, `previousLocation: Location`, `location: Location` |
| `12` | `studio.resetSpace` | `space: varint`, `spaceUid: varint` | *(empty → `null`)* |
| `13` | `production.start` | `origin: Origin`, `ownerItemId: varint`, `productionUid: varint` | `JobState` |
| `14` | `item.activate` | `origin: Origin`, `item: ItemRef` | `JobState` |
| `15` | `production.cancelJob` | `origin: Origin`, `ownerItemId: varint`, `jobId: varint` | `bool` |
| `16` | `simulation.advance` | `steps: varint` | `simulatedMs: varint` |
| `17` | `interaction.drop` | `kind: u8` (`0` = semantic: `itemHoldId: opt<varint>`, `source: (itemId: varint, itemUid: varint, location: Location)`, `target: SlotTarget`; `1` = exact: `itemHoldId: opt<varint>`, `source: (itemId: varint, revision: varint, location: Location)`, `target: ExactSlotTarget`) | `DropResult` |
| `18` | `internal.applyReceive` | `sourceItemId: varint`, `sourceRevision: varint`, `targetItemId: varint`, `targetRevision: varint` | `event: InteractionEventBody`, `sourceBefore: StateItem`, `targetBefore: StateItem`, `sourceAfter: opt<StateItem>`, `targetAfter: opt<StateItem>` |
| `19` | `ui.item.activate` | `origin: Origin`, `item: ItemRef` | `u8` (`ActivationResult`: `1` = open-detail, `2` = accepted, `3` = stale) |
| `20` | `ui.production.start` | `origin: Origin`, `ownerItemId: varint`, `ownerItemUid: varint`, `ownerLocation: Location`, `productionUid: varint` | `JobState` |
| `21` | `ui.production.cancelJob` | `origin: Origin`, `ownerItemId: varint`, `ownerItemUid: varint`, `ownerLocation: Location`, `jobId: varint` | `bool` |
| `22` | `ui.cheat.removeItem` | `origin: Origin`, `item: ItemRef` | `StateItem` |
| `23` | `ui.interaction.start` | `interactionId: varint`, `origin: Origin`, `source: ItemRef` | `bool` |
| `24` | `ui.interaction.cancel` | `interactionId: varint` | *(empty → `null`)* |
| `25` | `ui.interaction.execute` | `kind: u8` (`0` = active: `interactionId: varint`, `target: SlotTarget`; `1` = semantic: `origin: Origin`, `source: (itemId: varint, itemUid: varint, location: Location)`, `target: SlotTarget`; `2` = exact: `itemHoldId: opt<varint>`, `source: (itemId: varint, revision: varint, location: Location)`, `target: ExactSlotTarget`) | `DropResult` |

(`InteractionEventBody` in op `18` has the exact same fields as Event tag `7`: `space`, `sourceItemId`, `sourceItemUid`, `targetItemId`, `targetItemUid`, `interactionUid`, `flags`, `[targetLocation]`.)

### Reply (Engine → Host)
1. `flags: u8` — bit `0`: has `coreMs` (bits `1..7` must be `0`)
2. `op: varint` (echoed operation code; `0` if invalid message before op)
3. `sequence: varint`
4. `identityCursor: varint`
5. `events: array<Event>`
6. `outcomeKind: u8`:
   - `0` (`ok`): `<accepted result for op>`
   - `1` (`error`): `Failure`
7. `[coreMs: f64]` if bit `0` (`>= 0`)

---

## `MessageKind::query` (`2`)

### Request (Host → Engine)
1. `op: varint`
2. `<payload for op>`

### Reply (Engine → Host)
1. `op: varint`
2. `<reply for op>`

Queries `67..72` wrap their value in a `ReadReply` header (`readSequence: varint`, `identityCursor: varint`, followed by the query value).

| Op | Name | Request payload | Reply payload |
| --- | --- | --- | --- |
| `64` | `checkpoint.save` | *(empty)* | `Checkpoint` (ephemeral holds omitted) |
| `65` | `publication.context` | *(empty)* | `Context` |
| `66` | `publication.read` | `previousBoard: null<(boardEpoch: varint, space: varint, actors: array<(id: varint, itemUid: varint, materialUid: varint)>)>` | `Publication` |
| `67` | `board.read` | `space: opt<varint>` | `ReadReply<BoardRead>` |
| `68` | `studio.instances` | `itemIds: opt<array<varint>>`, `itemUid: opt<varint>`, `itemUids: opt<array<varint>>`, `space: opt<varint>` | `ReadReply<Instances>` |
| `69` | `studio.productionStatus` | `ownerItemId: varint` | `ReadReply<ProductionStatus>` |
| `70` | `studio.boardText` | `space: opt<varint>` | `ReadReply<BoardText>` |
| `71` | `studio.inspectState` | `focusKind: u8` (`0` = world, `1` = item + `itemId: varint`) | `ReadReply<InspectState>` |
| `72` | `checkpoint.validate` | `Checkpoint` | `ReadReply<Empty>` (empty object `{}`) |

### Query reply layouts

- **`Context`** (op `65`):
  - `readSequence: varint`, `identityCursor: varint`, `flags: u8` (bit `0`: `hasBoardFacts`, bit `1`: `entrySeen`, bit `2`: `cheats.enabled`, bit `3`: `cheats.everEnabled`, bit `4`: `cheats.speedUpGameplay`)
  - `timeOfDayMs: varint`, `currentSpace: varint`, `currentSpaceUid: varint`, `currentPlaylistUid: null<varint>`
  - `boardEpoch: varint`, `watchId: null<varint>`, `ownerItemId: null<varint>`
  - `items: varint`, `jobs: varint`, `initializedSpaces: varint`

- **`BoardView`**:
  - `boardEpoch: varint`, `space: varint`, `spaceUid: varint`
  - `navigationNotice: null<BoardNotice>`:
    - `sequence: varint`, `destroyed: bool`, `[destroyedSpaceUid: varint if destroyed]`, `destinationSpaceUid: varint`, `[home: bool if destroyed]`
  - `actors: array<BoardActor>`:
    - `id: varint`, `itemUid: varint`, `x: varint`, `y: varint`, `materialUid: varint`, `flags: u8` (bit `0`: `running`, bit `1`: `shortcut`, bit `2`: has Job progress), `[remainingMs: varint, durationMs: varint]` if bit `2` is set. Job progress is present for Jobs with positive duration, including paused Jobs and Jobs waiting to complete.
  - `atmosphereUid: null<varint>`
  - `transition: opt<AtmosphereTransition>`

- **`ConditionWitness`**:
  - `conditionUid: varint`, `ruleIndex: varint`, `flags: u8` (bit `0`: `hasHint`, bit `1`: has `ruleSetUid`), `[ruleSetUid: varint if bit 1]`

- **`DetailLine`**:
  - `productionUid: varint`, `flags: u8` (bit `0`: `enabled`, bit `1`: `materialVisualAvailable`, bit `2`: `playReady`, bit `3`: `canCancel`, bit `4`: has `blockingHint`)
  - `runtimeMs: varint`
  - `workStatus: u8` (`0` = `"idle"`, `1` = `"paused"`, `2` = `"running"`, `3` = `"awaiting-outcome"`), if `!= 0`: `jobId: varint`, `remainingMs: varint`, `durationMs: varint`
  - `inputs: array<DetailInput>`:
    - `inputIndex: varint`, `kind: u8` (`0` = unpaid without readiness, `1` = paid & ready, `2` = unpaid with readiness + `availableQuantity: varint` + `ready: bool`)
  - `[blockingHint: ConditionWitness if bit 4]`

- **`DetailView`**:
  - `watchId: varint`
  - `targetKind: u8`:
    - `0` (`unavailable`): *(remaining fields omitted; materialUid=`null`, counters=`[]`, actionLine=`null`, canMake=`false`, lines=`[]`)*
    - `1` (`live`): `itemId: varint`, `itemUid: varint`, `location: Location`, then detail body
    - `2` (`removed`): `itemId: varint`, `itemUid: varint`, `removedAtSequence: varint`, then detail body
  - Detail body (for `live` / `removed`):
    - `materialUid: varint`
    - `counters: array<(uid: varint, state: CounterState)>`
    - `actionLine: null<DetailLine>`
    - `canMake: bool`
    - `lines: array<DetailLine>`
    - `activeJob: opt<(jobId: varint, remainingMs: varint, durationMs: varint)>`

- **`InteractionView`**:
  - `state: u8`:
    - `0` (`invalidated`): `interactionId: varint`, `reason: u8` (`0` = `"source-moved"`, `1` = `"source-unavailable"`)
    - `1` (`active`): `interactionId: varint`, `sourceItemId: varint`, `targetRevision: varint`, `preview: null<u8>` (`DropKind`), `assistanceEnabled: bool`, `candidateItemIds: array<varint>`

- **`HintActor`**: `itemId: varint`, `location: Location`, `itemUid: varint`, `materialUid: varint`

- **`Hint`**:
  - `kind: u8`, `sequence: varint`, `space: varint`:
    - `0` (`production-started`): `ownerItemId: varint`, `productionUid: varint`
    - `1` (`audio`): `event: u8` (`0..10`: `job:started`, `job:completed`, `job:aborted`, `item:consumed`, `item:interacted`, `item:spawned`, `item:placed`, `item:moved`, `item:swapped`, `item:disappeared`, `current-space:changed`), `strengthQuarters: u8` (cue strength in quarters, `4..12`)
    - `2` (`material-consumed`): `sourceItemId: varint`, `ownerItemId: varint`
    - `3` (`move-contact`): `source: HintActor`, `target: HintActor`
    - `4` (`placement-origin`): `item: HintActor`, `origin: opt<(itemId: varint, location: Location)>`

- **`Publication`** (op `66`):
  - `readSequence: varint`, `viewRevision: varint`, `simulationStep: varint`, `reset: bool`, `resetRevision: varint`
  - `liveCurrentSpaceChanged: null<(sequence: varint, initialized: bool)>`
  - `board: null<BoardView>`, `detail: null<DetailView>`, `interaction: null<InteractionView>`, `hints: array<Hint>`

- **`BoardRead`** (op `67`): `ready: bool`, `[board: BoardView if ready]`

- **`Instances`** (op `68`):
  - `instances: array<(itemId: varint, revision: varint, itemUid: varint, location: Location, schedule: null<array<(uid: varint, remainingMs: varint)>>)>`
  - `missingItemIds: array<varint>`

- **`ProductionStatus`** (op `69`):
  - `ownerItemId: varint`, `itemUid: varint`, `location: Location`
  - `jobs: array<(jobId: varint, productionUid: varint, durationMs: varint, remainingMs: varint, status: u8 [1..3], canContinue: bool, blockers: array<ConditionWitness>)>`
  - `lines: array<(productionUid: varint, flags: u8 [bit 0: shown, bit 1: enabled, bit 2: inputsReady, bit 3: startAllowed], runtimeMs: varint, inputs: array<(inputIndex: varint, ready: bool, availableQuantity: varint, missingQuantity: varint)>, ruleBlockers: array<ConditionWitness>, startBlockers: array<StartBlocker>)>`
    - `StartBlocker`: `kind: u8` (`0` = `availability-unmet` + `ConditionWitness`, `1` = `missing-material` + `inputIndex: varint` + `missingQuantity: varint`, `2` = `owner-busy`)

- **`BoardText`** (op `70`):
  - `ready: bool`, `space: varint`
  - If `ready`: `spaceUid: varint`, `current: bool`, `width: varint`, `height: varint`, `mask: array<(x: varint, y: varint)>`, `items: array<(itemId: varint, itemUid: varint, x: varint, y: varint)>`

- **`InspectState`** (op `71`):
  - `kind: u8`:
    - `0` (`world`): `WorldState`
    - `1` (`not-found`): *(empty)*
    - `2` (`item`): `selectedItem: StateItem`, `inventoryRootItems: array<StateItem>`, `jobs: array<JobState>`, `ownedInventorySpaces: array<(ownerItemId: varint, spaceUid: varint, space: varint, activeSpaceUid: varint)>`

---

## `MessageKind::control` (`3`)

### Request (Host → Engine)
1. `op: varint`
2. `<payload for op>`

### Reply (Engine → Host)
1. `op: varint`
2. `readSequence: varint`
3. `identityCursor: varint`
4. `<value for op>`

| Op | Name | Request payload | Reply value |
| --- | --- | --- | --- |
| `128` | `view.set` | `viewRevision: varint`, `boardObservationRevision: null<varint>`, `detail: null<(watchId: varint, itemId: varint)>` | `viewRevision: varint` → `{ viewRevision }` |
| `129` | `interaction.target` | `interactionId: varint`, `targetRevision: varint`, `target: null<SlotTarget>` | *(empty → `{}`)* |
| `130` | `publication.consume` | `throughSequence: varint`, `viewRevision: varint`, `resetRevision: varint`, `navigationSequence: null<varint>` | `pending: bool` → `{ pending }` |
| `131` | `publication.reset` | *(empty)* | *(empty → `{}`)* |

---

## `MessageKind::inspection` (`5`, Engine → Host)
1. `engine: text`
2. `worldIntegrity: bool`
3. `worldIntegrityError: opt<Failure>`

## `MessageKind::failure` (`6`, Engine → Host)
1. `Failure`
