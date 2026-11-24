# C++ engine

Each [`@engine`](../../@engine/README.md) instance is rooted in a [Session](../../@engine/src/session/schema/session.hpp). The [Node-API addon](../../@napi/README.md) and the [WASM reactor](#wasm-reactor) host the core. [Engine Worker](engine-worker.md) owns the SKB3 boundary ([`docs/skb3.md`](../skb3.md)) and its TypeScript side.

## Ownership

Source follows the repository's [domain layout](../../AGENTS.md#architecture). C++ uses concrete structs, RAII and closed variants. Schemas use one header per type in `src/<domain>/schema/`, including `src/<domain>-state/schema/` for state types. Session owns live gameplay data and the storage used to execute and publish commands. Domain functions take the stores they use. Operations that coordinate gameplay writes across domains take the Session. Nested savepoints record draft mutations in the [undo journal](../../@engine/src/undo/schema/journal.hpp). A pinned read temporarily rewinds the journal and replays it before handing control back to the writer.

| Owner | Responsibility |
| --- | --- |
| [Config](../../@engine/src/config/schema/config.hpp) | Immutable compiled catalogs. [Compilation](../../@engine/src/config/fn/compile.cpp) orders the phases that register definitions and bind [references](../../@engine/src/definition/schema/reference.hpp) during Construct. Conditions and Outcomes use [slices](../../@engine/src/config/schema/slice.hpp) into shared tables. |
| [Selector](../../@engine/src/selector/fn/read.hpp) and [Query](../../@engine/src/query/fn/read.hpp) | Selector binds Item and Group UIDs to definition indices and [matches Item definitions](../../@engine/src/selector/fn/matches.hpp). Query adds a search scope. The consumer owns the admission policy for unresolved references. |
| [SKB3 Tree](../../@engine/src/skb3-tree/schema/tree.hpp) | Stores the positional arrays and scalars that [Config compilation](../../@engine/src/config/fn/compile.cpp) traverses. |
| [SKB3 Reader](../../@engine/src/skb3-reader/fn/read.hpp) and [Writer](../../@engine/src/skb3-writer/fn/write.hpp) | Byte primitives operate on borrowed input and reusable output data. Message framing primitives and operation codes live in `skb3-*`. Type and projection codecs live in the owning domain's `fn/` under its `skb3` namespace, as in [CounterState](../../@engine/src/counter-state/fn/read.hpp) and [Board view](../../@engine/src/board-view/fn/write.hpp). |
| [Checkpoint reader](../../@engine/src/checkpoint/fn/read.hpp) | Decodes and validates saved state from SKB3. |
| [Session restore](../../@engine/src/session/fn/restore.hpp) | Populates an empty Session from validated state. |
| [Spaces](../../@engine/src/space/schema/spaces.hpp) | Live slots, identity and address lookup, and the lists used for checkpoint, Inventory and Atmosphere traversal. [List edits](../../@engine/src/space/fn/link.hpp) serve lifecycle writes and undo. |
| [Items](../../@engine/src/item/schema/items.hpp) | Live Item columns and their identity and traversal indexes. [List edits](../../@engine/src/item/fn/link.hpp) preserve checkpoint order and [handle checks](../../@engine/src/item-handle/fn/live.hpp) qualify deferred Interval work. |
| [Board index](../../@engine/src/board-index/fn/edit.hpp) | Maintains occupied cells, definition lookups, row bits and capacity from the active layout and live Item locations. Layout, occupancy, Routing and Placement share the [Board row representation](../../@engine/src/board/schema/rows.hpp). Lifecycle writes and journal replay use the same operations. |
| [Session index validator](../../@engine/src/session-index/fn/validate.hpp) | Checks live Board occupancy, counts and Inventory lists against the World rows. |
| [State capture](../../@engine/src/session-state/fn/capture.hpp) | Assembles the live gameplay snapshot used by inspection. |
| [State validator](../../@engine/src/session-state/fn/validate.hpp) | Shares gameplay checks between checkpoint decoding and live inspection. |
| [Move](../../@engine/src/move/fn/execute.hpp) | Applies one Move Outcome using Routing and Contact. |
| [Drop](../../@engine/src/drop/fn/execute.hpp) | Classifies and settles Board gestures and exact Drops. |
| [Contact](../../@engine/src/contact/fn/apply.hpp) | Applies both sides of an Apply/Receive rule in one transaction. |
| [Receive](../../@engine/src/receive/fn/execute.hpp) | Admits an exact Item pair and captures the result of `internal.applyReceive`. |
| [Routing](../../@engine/src/routing/fn/next.hpp) | Chooses the next Board step for a targeted Move or Wander. |
| [Placement](../../@engine/src/placement/fn/plan.hpp) | Finds free Board cells for spawns and Outcome drops. |
| [Outcome placement](../../@engine/src/outcome-placement/fn/apply.hpp) | Resolves a live target, plans its cells, and places Self or spawns Items. |
| [Space destination](../../@engine/src/space-destination/fn/ensure.hpp) | Finds or initializes a Global or Inventory Space for navigation and placement. |
| [Start](../../@engine/src/start/fn/compile.hpp) | Admits the starting clock and Global Spaces. [Execution](../../@engine/src/start/fn/execute.hpp) initializes those Spaces and selects Home. |
| [Space navigation](../../@engine/src/space-navigation/fn/apply.hpp) | Applies an Outcome destination or [selects an initialized Space](../../@engine/src/space-navigation/fn/select.hpp) by identity. |
| [Item relocation](../../@engine/src/item-relocate/fn/execute.hpp) | Places an unheld Item at an exact Board cell with a new revision. |
| [Item spawn](../../@engine/src/item-spawn/fn/execute.hpp) | Admits an explicit spawn and records the Item's planned Board placement. |
| [Item activation](../../@engine/src/item-activate/fn/ui.hpp) | Settles the authored trigger against a live Board reference. [Board Action](../../@engine/src/item-activate/fn/board.hpp) requires exactly one Recipe and starts it when visible. |
| [Item hold](../../@engine/src/item-hold/fn/acquire.hpp) | Acquires a temporary hold on a matching Item. [Release](../../@engine/src/item-hold/fn/release.hpp) serves the explicit command, gesture cleanup and Drop. |
| [Space reset](../../@engine/src/space-reset/fn/apply.hpp) | Rebuilds a target Board with the selected definition. [Exact reset](../../@engine/src/space-reset/fn/execute.hpp) takes a live identity and definition UID. |
| [Remove](../../@engine/src/item-remove/fn/execute.hpp) | Retires a referenced Item in the active Space and its owned Inventory tree. [Outcome Remove](../../@engine/src/item-remove/fn/apply.hpp) operates on captured Self. |
| [Counter write](../../@engine/src/counter/fn/apply.hpp) | Applies a selected delta to an admitted Item slot and records the changed value. |
| [Replace](../../@engine/src/item-replace/fn/apply.hpp) and [Counter Transfer](../../@engine/src/counter-transfer/fn/apply.hpp) | Replaces Self and lets later effects in the same Outcome copy its captured Counter state to the successor. |
| [Production](../../@engine/src/production/fn/start.hpp) | Admits Job start and consumes the selected material Items. [Job start](../../@engine/src/job/fn/start.hpp) uses the live owner context and captures the started Job. |
| [Jobs](../../@engine/src/job/schema/jobs.hpp) | Live Job slots and their identity, traversal and deadline indexes. [List edits](../../@engine/src/job/fn/link.hpp) serve lifecycle writes and journal traversal. |
| [Production input](../../@engine/src/production-input/fn/allocate.hpp) | Matches distinct Board Items to a Recipe's inputs for payment and readiness. |
| [Production Order](../../@engine/src/production-order/fn/apply.hpp) | Starts a Recipe on captured Self or the first available live producer from an Outcome plan. |
| [Outcome](../../@engine/src/outcome/schema/program.hpp) | [Selection](../../@engine/src/outcome-plan/fn/select.hpp) from pinned snapshots, followed by [application](../../@engine/src/outcome/fn/apply.hpp) through domain writers. |
| [Condition](../../@engine/src/condition/fn/evaluate.hpp) | Reads pinned snapshots, evaluates compiled rules, and selects the authored rule that explains a blocked gate. |
| [Simulation](../../@engine/src/simulation/fn/advance.hpp) | Fixed-step phase order, including [Job completion](../../@engine/src/job/fn/complete.hpp) and [Interval pulses](../../@engine/src/interval/fn/pulse.hpp). The [step duration](../../@engine/src/simulation/constant/step_ms.hpp) connects timeline credit, timing-wheel buckets and advance replies. |
| [Timing wheel](../../@engine/src/timing-wheel/schema/wheel.hpp) | Indexes deadlines for Jobs without Run while and the next Interval per Item. [Undo reconciliation](../../@engine/src/undo/fn/reconcile.cpp) repairs the index from authoritative deadlines. |
| [Board](../../@engine/src/board-view/fn/build.hpp) and [Detail](../../@engine/src/detail-view/fn/build.hpp) | Views of live Items and work. [Production status](../../@engine/src/production/fn/status.hpp) shares the live [Recipe gate](../../@engine/src/production/fn/gate.hpp) evaluation. |
| [Interaction](../../@engine/src/interaction/schema/state.hpp) | Active host gesture and retirement boundary. [Start](../../@engine/src/interaction/fn/start.hpp), [cancel](../../@engine/src/interaction/fn/cancel.hpp) and [Drop](../../@engine/src/interaction/fn/drop.hpp) stage [changes](../../@engine/src/interaction/schema/pending.hpp) for the Session transaction and cleanup. |
| [Presentation facts](../../@engine/src/presentation-fact/schema/fact.hpp) | Pending animation and audio facts from settled records. [Hint selection](../../@engine/src/presentation-hint/fn/select.hpp) matches them to the current observation. |
| [Presentation state](../../@engine/src/presentation/schema/state.hpp) | Host observation and pending publication. [Prepare](../../@engine/src/presentation/fn/prepare.hpp) stages the delta before commit and [apply](../../@engine/src/presentation/fn/apply.hpp) publishes it after commit. |
| [Session](../../@engine/src/session/schema/session.hpp) | Owns one instance's gameplay data, publication and working buffers. [Create](../../@engine/src/session/fn/create.hpp) opens it from `Construct`, and [command](../../@engine/src/session/fn/command.hpp) settles a transaction and publishes [selected records](../../@engine/src/record/fn/select.hpp). |

```mermaid
flowchart LR
  C[Immutable compiled Catalog] --> P[Admit and plan]
  W[Canonical World columns and local indexes] --> V[Pinned operation read fence]
  V --> P
  P --> M[Closed semantic writers]
  M --> W
  M --> F[Command records]
  F --> E[Select records for publication]
  W --> E
  E --> K[Commit sequence and outer RNG]
```

## Cross-owner rules

- There is one canonical World; no arbitrary mutable State, field-writing callback, backend adapter, fallback engine, runtime handler registry or Effect interpreter.
- Semantic writers own their invariants and update canonical values and derived indexes together, inside the caller's undo boundary. Every invariant has a named writer and a proof; command settlement never substitutes a whole-world scan.
- The checkpoint reader validates saved state before World restore. [Session inspection](../../@engine/src/session/fn/inspect.cpp) captures live state, applies the same validator, then validates the World indexes.
- An operation reads a pinned observation, then resolves, admits and plans in domain order before applying through semantic writers. Counter prerequisites are admitted before Condition evaluation.
- [Outcome compilation](../../@engine/src/outcome/fn/compile.hpp) admits every plan, branch and operand during Construct and stores them in [authored order](../../@engine/src/outcome/schema/catalog.hpp). The completed Recipe catalog supplies Order indices. The authored Item supplies Condition indices for gates, including both branches of a contact.
- [Condition compilation](../../@engine/src/condition/fn/compile.hpp) fills the [catalog](../../@engine/src/condition/schema/catalog.hpp) before Item compilation binds gates through [UID lookup](../../@engine/src/condition/fn/find.hpp). Evaluation resolves live origins and subjects against the pinned snapshot.
- [Recipe compilation](../../@engine/src/recipe/fn/compile.hpp) binds each supplied gate to a Condition index on its owning Item definition. The [catalog](../../@engine/src/recipe/schema/catalog.hpp) supplies dense Recipe indices to Items and Jobs. [UID lookup](../../@engine/src/recipe/fn/find.hpp) checks the Item owner.
- [Item declaration](../../@engine/src/item/fn/declare.hpp) prepares the catalog before Space layouts and Conditions bind Item references. [Item compilation](../../@engine/src/item/fn/compile.hpp) registers Recipes once Conditions are available, then [compiles Outcomes](../../@engine/src/item/fn/compile_outcomes.hpp) against the full catalog. [Artwork compilation](../../@engine/src/artwork/fn/compile.hpp) binds alternatives to Condition indices on the same Item.
- Config [compiles Apply/Receive rules](../../@engine/src/contact/fn/compile.hpp) for every Item before building the [contact index](../../@engine/src/contact/fn/build.hpp). Contact selection and routing share the [lookup](../../@engine/src/contact/fn/lookup.hpp) and its [precedence](../game/game.md#apply--receive).
- The [Group catalog](../../@engine/src/group/schema/catalog.hpp) assigns the bit positions used by [Item memberships](../../@engine/src/group/schema/membership.hpp). Group selectors bind to those positions at Construct and population updates visit an Item's set bits.
- [Space declaration](../../@engine/src/space/fn/declare.hpp) prepares the catalog before Start binds its initial Spaces. [Layout compilation](../../@engine/src/space/fn/compile.hpp) fills those slots. World populates each layout in authored order at initialization and reset, maintaining the Board index throughout the transaction.
- The [Atmosphere catalog](../../@engine/src/atmosphere/schema/catalog.hpp) supplies indices to Space defaults, Conditions, and live overrides. [UID lookup](../../@engine/src/atmosphere/fn/find.hpp) binds authored references and saved transitions to that catalog.
- The [Counter catalog](../../@engine/src/counter/schema/catalog.hpp) supplies indices to compiled Conditions, Initial Counters and Outcomes. Checkpoint admission and Session restore use the same [UID lookup](../../@engine/src/counter/fn/find.hpp).
- The [playlist catalog](../../@engine/src/playlist/schema/catalog.hpp) admits the default, all Playlist Outcome choices and saved selections. Compiled Outcomes carry the admitted UID into application.
- Config admits every Item's [authored Intervals](../../@engine/src/interval/fn/compile.hpp) after the Recipe catalog is available, including Items absent from the start layout. Checkpoints store the remaining phase per Item. Each pulse evaluates its available Condition against the live World.
- One world RNG is copied into the outer command; accepted nested blocked attempts keep their draws and a failed command discards the candidate. Identity issuance never rolls back; restoring equal final values does not erase an accepted write.
- Publication follows domain settlement and event projection. Read fences never escape a rejected savepoint; the byte API returns independently owned data.

## WASM reactor

[`@wasm/src/wasm.cpp`](../../@wasm/src/wasm.cpp) exposes this core through an SKB3 C ABI for Web only; its header comment owns the ABI, host requirements and WASI imports. [`createWasmGameEngineFx`](../../@web/src/engine-worker/fx/createWasmGameEngineFx.ts) is the host side.

## Adding persisted World state

A new canonical World record (like a Job, hold or schedule) touches, in order:

1. Live fields owned by the [Session](../../@engine/src/session/schema/session.hpp), their domain writers and any required [undo entries](../../@engine/src/undo/schema/entry.hpp).
2. [`session::state::State`](../../@engine/src/session-state/schema/state.hpp), [live state capture](../../@engine/src/session-state/fn/capture.cpp), [state validation](../../@engine/src/session-state/fn/validate.cpp), [checkpoint reading](../../@engine/src/checkpoint/fn/read.cpp) and [Session restore](../../@engine/src/session/fn/restore.cpp).
3. [SKB3 State serialization](../../@engine/src/session-state/fn/write.cpp) for checkpoints and world inspection.
4. The TypeScript [State](../../@game/src/game-persistence/schema/StateSchema.ts) and [Checkpoint](../../@game/src/game-persistence/schema/CheckpointSchema.ts) contracts.
5. Restore and rollback proof at the affected owner in [engine tests](../../@engine/test). See the [pre-stable policy](../engineering/version.md#pre-stable-policy).

## Impact

Likely affected: SKB3 mirrors in [engine-worker](engine-worker.md) and [`docs/skb3.md`](../skb3.md), save shapes in `game-persistence`, benchmark inputs. Not affected: authored project schemas and Studio persistence unless the Catalog projection changes.
