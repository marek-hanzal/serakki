# SKB3 binary protocol (`serakki-binary-3`)

Normative reference specification for the binary protocol between Serakki hosts (TypeScript Worker / Node-API / WebAssembly) and the C++ engine (`@engine`).

Every implementation (C++ engine and TypeScript host) implements directly against this specification. Neither side is a code generator or schema source for the other.

## Framing & wire primitives

Fixed-width multi-byte integers are little-endian. Every message begins with a 4-byte magic followed by a 1-byte `MessageKind`:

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
| `text` | `varint(byteLen)` + `byteLen` UTF-8 bytes | Rejects invalid UTF-8 (overlong sequences, surrogates `U+D800..U+DFFF`, code points `> U+10FFFF`). Leading BOM is preserved as payload data. |
| `opt<T>` / `null<T>` | `u8(0)` (absent / `null`), or `u8(1)` followed by `T` | Values `> 1` rejected |
| `array<T>` | `varint(count)` followed by `count` elements of `T` | `count <= remainingBytes / minElementBytes` |
| `configValue` | Scalar or positional array inside `Construct.config` | Tag `u8`: `0` = `null`, `1` = `false`, `2` = `true`, `3` = absent field, `4` + `text` = string, `5` + `array<configValue>` = array, `7` + `zigzag` = signed integer in `[-(2^53 - 1), 2^53 - 1]`. Other tags are invalid. |

## Message kinds

| Code | Name | Direction | Purpose |
| --- | --- | --- | --- |
| `0` | `construct` | Host → Engine | Create a session (`new` or `restore`) |
| `1` | `command` | Bidirectional | Execute command request / command reply |
| `2` | `query` | Bidirectional | Execute read-only query / query reply |
| `3` | `control` | Bidirectional | Execute ephemeral control / control reply |
| `5` | `inspection` | Engine → Host | World invariant inspection report |
| `6` | `failure` | Engine → Host | Out-of-band failure envelope (`nativeError` / WASM status 1) |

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

### `State`
1. `flags: u8` — bit `0`: has `previousSpace`, bit `1`: has `currentPlaylistUid`, bit `2`: has `atmosphereBySpace` (bits `3..7` must be `0`)
2. `timeOfDayMs: varint`
3. `currentSpace: varint`
4. `[previousSpace: varint]` if bit `0`
5. `[currentPlaylistUid: varint]` if bit `1`
6. `spaces: array<SpaceState>`
7. `items: array<StateItem>`
8. `jobs: array<JobState>`
9. `[atmosphereBySpace: array<SpaceAtmosphere>]` if bit `2`

### `Checkpoint`
1. `sequence: varint`
2. `identityCursor: varint`
3. `random: [varint; 4]` (each `<= 0xFFFFFFFF`)
4. `state: State`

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
| `11` | `item:spawned` | `itemId: varint`, `itemUid: varint`, `originItemId: varint` (`0` = no originating Item), `location: Location` |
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

1. `config: Config` (positions below)
2. `simpleMode: bool`
3. `initialKind: u8`:
   - `0` (`new`): `random: [varint; 4]`
   - `1` (`restore`): `checkpoint: Checkpoint`

### `Construct.config` records

Every record below is a `configValue` array with exactly the listed positions. `*` denotes a list encoded as a `configValue` array and `?` permits the absent tag. An explicit `null` is a distinct value. The only text payloads in valid configuration are authored variant and option tags. UIDs, including the Item keys and playlist keys, are integers. Host field names in this specification label positions.

| Record | Positions in order |
| --- | --- |
| `Config` | `counters?`, `groups?`, `atmospheres?`, `music?`, `items`, `spaces`, `start` |
| `counters*`, `groups*` | One `[uid]` per definition |
| `atmospheres*` | `[uid, lighting?]`, where lighting is `[phases?]` and each phase is `[uid, timeOfDayMs]` |
| `music` | `[playlistUids?, defaultPlaylistUid?]`, with a list of playlist UIDs |
| `items*` | `[keyUid, Item]`, with matching key and Item UIDs |
| `Item` | `[uid, ui, trigger, artwork, groups?, counters?, conditions?, production?, intervals?, interactions?]` |
| `artwork` | `[materialUid, alternatives?]`, each alternative `[conditionUid, materialUid]` |
| Item `groups*`, `counters*` | Group UIDs and `[uid, initial, min?, max?]` Counter records |
| `conditions*` | `[uid, Rule]` |
| `production` | `[recipes?]`, each Recipe `[uid, runtimeMs, available?, runWhile?, visible?, ui?, inputs, plan]` |
| `inputs*` | `[type, quantity, Query]` with type `materials` |
| `intervals*` | `[uid, intervalMs]` followed by the six positions of `Plan` in that same record |
| `interactions*` | `[uid, on, Selector, draggedPlan?, receiverPlan?]` |
| `spaces*` | `[uid, width, height, mask?, atmosphereUid?, board?]` with mask entries `[x, y]` and Board entries `[x, y, itemUid]` |
| `start` | `[timeOfDayMs, currentSpaceUid, initialSpaceUids]` |
| `Selector`, `Query` | `[type, itemUid?, groupUid?]` and `[Selector, distance]` |
| `SpaceTarget` | `[type, spaceUid?, owner?]` or the text `previous` where allowed |

`Rule` is `[type, not?, hasHint?, operands]`. Group children are a list of Rules. Pattern cells are `[dx, dy, expect]` with a Selector or the text `empty` for `expect`.

| Rule type | Operand positions |
| --- | --- |
| `group` | `[uid, operator, children]` |
| `has-counter` | `[counterUid]` |
| `counter` | `[counterUid, min?, max?, minInclusive?, maxInclusive?]` |
| `time` | `[min, max]` |
| `range` | `[Query, min?, max?]` |
| `pattern` | `[cells]` |
| `in-space` | `[spaceUid]` |
| `atmosphere-phase` | `[SpaceTarget, atmosphereUid, phaseUid?]` |

`Plan` is `[type, available?, weight?, effects?, rolls?, sets?]`. Sequence, Roll and weighted plans consume `effects`, `rolls` and `sets` respectively. Rolls are `[chance?, effects]`. Sets contain Plans in authored order with the branch availability and weight. The gameplay compiler owns the permitted plan forms and values.

`Effect` is `[type, available?, operands]`.

| Effect type | Operand positions |
| --- | --- |
| `counter` | `[counterUid, delta]` |
| `counter-transfer` | `[counterUid]` |
| `time` | `[timeOfDayMs]` |
| `atmosphere` | `[atmosphereUid, durationMs]` |
| `playlist` | `[playlistUid]` |
| `remove` | `[]` |
| `replace` | `[itemUid]` |
| `space` | `[SpaceTarget]` |
| `space-reset` | `[spaceUid, targetSpaceUid?]` |
| `move` | `[Selector?]` |
| `order` | `[productionUid, target]`, with target `[type, itemUid?, distance?]` |
| `item` | `[subject, placement?, target?, destination?, itemUid?, quantity?]`, where target is `[type, spaceUid, x, y]`, destination is a `SpaceTarget` and quantity is `[min, max]` |

---

## `MessageKind::command` (`1`)

### Request (Host → Engine)
1. `op: varint`
2. `<payload for op>` (empty for unknown operations)

A complete request for an unknown operation in `0..255` returns `UnsupportedOperation`. Codes above `255` and extra payload on unknown operations return `InvalidMessage`. A malformed header or op varint produces a `failure` frame.

| Op | Name | Request payload | Accepted result (`outcome = 0`) |
| --- | --- | --- | --- |
| `1` | `session.preferences` | `simpleMode: bool` | *(empty → `null`)* |
| `2` | `world.setTime` | `timeOfDayMs: varint` | *(empty → `null`)* |
| `3` | `game.start` | *(empty)* | *(empty → `null`)* |
| `4` | `item.spawn` | `itemUid: varint`, `origin: opt<Location>` | `StateItem` |
| `5` | `interaction.hold` | `itemId: varint`, `itemUid: varint`, `location: Location` | `opt<(itemId: varint, holdId: varint)>` (absent → `null`) |
| `6` | `interaction.release` | `itemId: varint`, `holdId: varint` | *(empty → `null`)* |
| `7` | `item.remove` | `origin: Origin`, `item: ItemRef` | `StateItem` |
| `8` | `space.select` | `space: varint` | *(empty → `null`)* |
| `9` | `item.relocate` | `itemId: varint`, `location: Location` | `itemId: varint`, `itemUid: varint`, `previousLocation: Location`, `location: Location` |
| `10` | `space.reset` | `space: varint`, `spaceUid: varint` | *(empty → `null`)* |
| `11` | `production.start` | `origin: Origin`, `ownerItemId: varint`, `productionUid: varint` | `JobState` |
| `12` | `item.activate` | `origin: Origin`, `item: ItemRef` | `JobState` |
| `13` | `production.cancelJob` | `origin: Origin`, `ownerItemId: varint`, `jobId: varint` | `bool` |
| `14` | `simulation.advance` | `steps: varint` | `simulatedMs: varint` |
| `15` | `interaction.drop` | `kind: u8` (`0` = semantic: `itemHoldId: opt<varint>`, `source: (itemId: varint, itemUid: varint, location: Location)`, `target: SlotTarget`; `1` = exact: `itemHoldId: opt<varint>`, `source: (itemId: varint, revision: varint, location: Location)`, `target: ExactSlotTarget`) | `DropResult` |
| `16` | `internal.applyReceive` | `sourceItemId: varint`, `sourceRevision: varint`, `targetItemId: varint`, `targetRevision: varint` | `event: InteractionEventBody`, `sourceBefore: StateItem`, `targetBefore: StateItem`, `sourceAfter: opt<StateItem>`, `targetAfter: opt<StateItem>` |
| `17` | `ui.item.activate` | `origin: Origin`, `item: ItemRef` | `u8` (`ActivationResult`: `1` = open-detail, `2` = accepted, `3` = stale) |
| `18` | `ui.production.start` | `origin: Origin`, `ownerItemId: varint`, `ownerItemUid: varint`, `ownerLocation: Location`, `productionUid: varint` | `JobState` |
| `19` | `ui.production.cancelJob` | `origin: Origin`, `ownerItemId: varint`, `ownerItemUid: varint`, `ownerLocation: Location`, `jobId: varint` | `bool` |
| `20` | `ui.interaction.start` | `interactionId: varint`, `origin: Origin`, `source: ItemRef` | `bool` |
| `21` | `ui.interaction.cancel` | `interactionId: varint` | *(empty → `null`)* |
| `22` | `ui.interaction.execute` | `kind: u8` (`0` = active: `interactionId: varint`, `target: SlotTarget`; `1` = semantic: `origin: Origin`, `source: (itemId: varint, itemUid: varint, location: Location)`, `target: SlotTarget`; `2` = exact: `itemHoldId: opt<varint>`, `source: (itemId: varint, revision: varint, location: Location)`, `target: ExactSlotTarget`) | `DropResult` |

(`InteractionEventBody` in op `16` has the exact same fields as Event tag `7`: `space`, `sourceItemId`, `sourceItemUid`, `targetItemId`, `targetItemUid`, `interactionUid`, `flags`, `[targetLocation]`.)

- `world.setTime` admits `timeOfDayMs` with the same clock rule as the `time` Outcome.
- `item.spawn` places one Item with canonical Drop placement around `origin`, or around the centre of the active Space when `origin` is absent, and publishes `item:spawned`.
- `item.remove` accepts `tool` with an exact `ItemRef`, or `board` with epoch and a semantic `ItemRef`; other origin and reference pairs return `InvalidMessage`. For every origin the Item must be in the active Space, otherwise `ItemOutsideActiveSpaceError`.
- No operation carries a permission gate; which surfaces send them is host UI policy.

### Reply (Engine → Host)
1. `op: varint` (echoed operation code)
2. `sequence: varint`
3. `identityCursor: varint`
4. `events: array<Event>`
5. `outcomeKind: u8`:
   - `0` (`ok`): `<accepted result for op>`
   - `1` (`error`): `Failure`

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
| `68` | `item.instances` | `itemIds: opt<array<varint>>`, `itemUid: opt<varint>`, `itemUids: opt<array<varint>>`, `space: opt<varint>` | `ReadReply<Instances>` |
| `69` | `production.status` | `ownerItemId: varint` | `ReadReply<ProductionStatus>` |
| `70` | `board.layout` | `space: opt<varint>` | `ReadReply<BoardLayout>` |
| `71` | `state.inspect` | `focusKind: u8` (`0` = world, `1` = item + `itemId: varint`) | `ReadReply<InspectState>` |
| `72` | `checkpoint.validate` | `Checkpoint` | `ReadReply<Empty>` (empty object `{}`) |

### Query reply layouts

- **`Context`** (op `65`):
  - `readSequence: varint`, `identityCursor: varint`, `flags: u8` (bit `0`: `hasBoardFacts`; bits `1..7` must be `0`)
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

- **`BoardLayout`** (op `70`):
  - `ready: bool`, `space: varint`
  - If `ready`: `spaceUid: varint`, `current: bool`, `width: varint`, `height: varint`, `mask: array<(x: varint, y: varint)>`, `items: array<(itemId: varint, itemUid: varint, x: varint, y: varint)>`

- **`InspectState`** (op `71`):
  - `kind: u8`:
    - `0` (`world`): `State`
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

---

## `MessageKind::inspection` (`5`, Engine → Host)
1. `engine: text`
2. `worldIntegrity: bool`
3. `worldIntegrityError: opt<Failure>`

## `MessageKind::failure` (`6`, Engine → Host)
1. `Failure`
