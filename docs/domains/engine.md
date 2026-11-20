# C++ engine

The [`@engine`](../../@engine/README.md) core owns one private World per session, scoped page transactions, compiled execution and work-driven indexes. The [Node-API addon](../../@napi/README.md) and the [WASM reactor](#wasm-reactor) host it; [engine-worker](engine-worker.md) owns the SKB2 byte boundary and its TypeScript side. Performance numbers live only in [`benchmark/engine.md`](../../benchmark/engine.md); proof policy belongs to [testing.md](../engineering/testing.md).

## Ownership

Source follows `src/<semantic-domain>/<kind>/<snake_case>.hpp/.cpp` with concrete structs, RAII and closed variants. Single-owner invariants live in the headers: [`world.hpp`](../../@engine/src/world/service/world.hpp) (representation), [`page_store.hpp`](../../@engine/src/world_memory/service/page_store.hpp) (guards and fences), [`receipt_arena.hpp`](../../@engine/src/receipt/service/receipt_arena.hpp), [`identity.hpp`](../../@engine/src/session/schema/identity.hpp) and [`simulation.hpp`](../../@engine/src/simulation/service/simulation.hpp) (fixed step).

| Owner | Responsibility |
| --- | --- |
| `space`, `work`, `atmosphere` | Small typed saved receipts, consumed by `world_admission`, `world` and `wire`. |
| `movement` | Routing and interaction commands/results; preview shares the pure movement classifier with execution. |
| `production` | Paid-work admission and material allocation. |
| `outcome` | Immutable selection and concrete application. |
| `simulation` | Fixed-step phase order. |
| `game_view` | Board, Detail, Line, material, interaction-preview and Studio query projections. |
| `session` | Binds the owners above; owns command commit/publication, presentation selection, terminal Detail capture, the interaction lease and bounded cosmetic/navigation receipts. |

```mermaid
flowchart LR
  C[Immutable compiled Catalog] --> P[Admit and plan]
  W[Canonical World columns and local indexes] --> V[Pinned operation read fence]
  V --> P
  P --> M[Closed semantic writers]
  M --> W
  M --> F[Command receipt arena]
  F --> E[Project committed receipts]
  W --> E
  E --> K[Commit sequence and outer RNG]
```

## Cross-owner rules

- There is one canonical World; no arbitrary mutable State, field-writing callback, backend adapter, fallback engine, runtime handler registry or Effect interpreter.
- Semantic writers own their invariants and update canonical values and derived indexes together, inside the caller's undo boundary. Every invariant has a named writer and a proof; command settlement never substitutes a whole-world scan.
- A provisional write that may violate checkpoint admission records a sticky World obligation; final settlement validates the complete candidate once and only then clears it. `inspectWorld` runs complete admission and independent index inspection only when explicitly called.
- An operation reads a pinned observation, then resolves, admits and plans in domain order before applying through semantic writers. Counter prerequisites are admitted before Condition evaluation.
- The Catalog owns dense references, selectors, Condition/Outcome instructions, timer addresses and the deferred-operand admission schedule. Compilation preserves authored order and error precedence and never rejects an operand the contract admits at run time. Catalog certificates cover only default Counter/timer receipts and the initial Board.
- One world RNG is copied into the outer command; accepted nested blocked attempts keep their draws and a failed command discards the candidate. Identity issuance never rolls back; restoring equal final values does not erase an accepted write.
- Publication follows domain settlement and event projection. Read fences never escape a rejected savepoint; the byte API returns independently owned data.

## WASM reactor

[`@wasm/src/wasm.cpp`](../../@wasm/src/wasm.cpp) exposes this core through an SKB2 C ABI for Web only; its header comment owns the ABI, host requirements and WASI imports. [`createWasmGameEngineFx`](../../@web/src/engine-worker/fx/createWasmGameEngineFx.ts) is the host side.

## Adding persisted World state

A new canonical World record (like a Job, hold or schedule) touches, in order:

1. Columns and closed writers in [`world.hpp`](../../@engine/src/world/service/world.hpp), inside the undo boundary.
2. The checkpoint image [`world_image.hpp`](../../@engine/src/world_admission/schema/world_image.hpp), [`import_world.cpp`](../../@engine/src/world/service/import_world.cpp) and [`world_admission.cpp`](../../@engine/src/world_admission/service/world_admission.cpp).
3. The byte boundary: [`world_encoding.cpp`](../../@engine/src/wire/service/world_encoding.cpp), [`write_values.cpp`](../../@engine/src/wire/service/write_values.cpp), [`binary_reply.cpp`](../../@engine/src/wire/service/binary_reply.cpp), [`wire_input.cpp`](../../@engine/src/wire/service/wire_input.cpp) and [`skb2.hpp`](../../@engine/src/wire/schema/skb2.hpp).
4. The TypeScript mirror: [`Skb2.ts`](../../@game/src/engine-worker/constant/Skb2.ts), [`decodeEngineMessageFn.ts`](../../@game/src/engine-worker/fn/decodeEngineMessageFn.ts), [`StateSchema.ts`](../../@game/src/game-persistence/schema/StateSchema.ts) and [`CheckpointSchema.ts`](../../@game/src/game-persistence/schema/CheckpointSchema.ts).
5. An import and admission proof in [`test/import.cpp`](../../@engine/test/import.cpp). Pre-stable saves need no migration ([version.md](../engineering/version.md#pre-stable-policy)).

## Impact

Likely affected: SKB2 mirrors in [engine-worker](engine-worker.md), save shapes in `game-persistence`, benchmark inputs. Not affected: authored project schemas and Studio persistence unless the Catalog projection changes.
