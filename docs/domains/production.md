# Production recipes and paid work

[game.md](../game/game.md) owns gameplay meaning; [authoring.md](../game/authoring.md#production) owns authored values. C++ owns all live evaluation and mutation. Studio, Graph and UI consume authored contracts or semantic engine projections.

| Owner | Responsibility | Entry |
| --- | --- | --- |
| `production` | Complete authored recipe values | [ProductionSchema](../../@game/src/production/schema/ProductionSchema.ts), [ProductionLineSchema](../../@game/src/production/schema/ProductionLineSchema.ts) |
| C++ Production | Immediate admission, disjoint material allocation, payment and cancellation | [production](../../@engine/src/production/service/production.hpp), [material allocator](../../@engine/src/production/service/material_allocator.hpp) |
| C++ Conditions | Pinned availability, continuation and deciding references | [conditions](../../@engine/src/condition/service/conditions.hpp) |
| C++ Outcomes | Ordered selection, RNG and atomic application | [planner](../../@engine/src/outcome/service/outcome_planner.hpp), [executor](../../@engine/src/outcome/service/outcome_executor.hpp) |
| C++ Simulation | Paid Job credit/completion, step-start timers and navigation | [simulation](../../@engine/src/simulation/service/simulation.hpp) |
| `production-job` | Portable already-paid Job value | [JobSchema](../../@game/src/production-job/schema/JobSchema.ts) |
| `item-schedule` | Portable per-Interval phase receipt | [ScheduleStateSchema](../../@game/src/item-schedule/schema/ScheduleStateSchema.ts) |
| `item-detail` | Value-only presentation contracts and bound UI | [ItemLineReference](../../@game/src/item-detail/type/ItemLineReference.ts), [ItemLineInput](../../@game/src/item-detail/type/ItemLineInput.ts) |
| `production-authoring` | Shared controlled authoring fields | [LineFields](../../@studio/src/production-authoring/ui/LineFields.tsx), [ProductionFields](../../@studio/src/production-authoring/ui/ProductionFields.tsx) |

## Cross-owner invariants

- A recipe UID belongs to its exact Item definition. Jobs have independent runtime IDs and keep their captured duration and remaining work.
- Start atomically destroys the complete disjoint Board material cohort and its Inventories, then creates paid work. Failure leaves no payment, partial destruction or retained intent.
- Completion, blocked retry and cancellation neither recharge nor refund.
- Live Run while gates continuation; Available gates new starts.
- A missing tool may be replaced by any ordinary matching witness.
- Outcomes resolve before application. A rejected attempt discards all candidate state and facts, and a rejected outer command restores its RNG.
- Tick consumes blocked or unavailable Interval pulses.
- Selected direct Moves share one invocation-local allowance.
- No production execution or derived plan exists in TypeScript. [GameViewSchema](../../@game/src/game-view/schema/GameViewSchema.ts) carries only semantic Detail values; `engine-worker` binds immutable labels.

World, admission, persistence and host boundaries belong to [engine](engine.md), [engine-worker](engine-worker.md) and [game-worker](game-worker.md); portable State, Checkpoint, Job and schedule receipts are values, never a second live world.

## Changing this island

- **Start, allocation, payment, cancellation:** C++ [production](../../@engine/src/production/service/production.hpp), [material allocator](../../@engine/src/production/service/material_allocator.hpp) and [start refusals](../../@engine/src/production/schema/start_refusal.hpp); commands enter through [session engine](../../@engine/src/session/service/engine.hpp).
- **Job lifecycle or step order:** C++ [simulation](../../@engine/src/simulation/service/simulation.hpp) and `StepPhase` in [world](../../@engine/src/world/service/world.hpp).
- **New persisted state:** follow [Adding persisted World state](engine.md#adding-persisted-world-state).
- **New events:** [extending.md §3](../engineering/extending.md#3-new-committed-event--receipt).
- **Player Stop (cancel Job):** `useItemLineWorkController` sends `production.cancelJob` → [engine-worker execution](../../@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts) maps it to SKB2 `production.cancelJob` / `ui.production.cancelJob` ([Skb2.ts](../../@game/src/engine-worker/constant/Skb2.ts)) → `Engine::cancel_job` in [engine.cpp](../../@engine/src/session/service/engine.cpp).
- **Detail status shown to the player:** [GameViewSchema](../../@game/src/game-view/schema/GameViewSchema.ts) and [useItemLineWorkController](../../@game/src/item-detail/ui/useItemLineWorkController.ts).
- **Authored recipe shape:** [ProductionSchema](../../@game/src/production/schema/ProductionSchema.ts), Studio [production-authoring](../../@studio/src/production-authoring), and Studio graph/MCP readers of recipes.

Not affected by a pure rule change inside C++ Production: tile rendering, scene animation and Studio editors.
