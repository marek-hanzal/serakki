# Production recipes and paid work

[game.md](../game/game.md) owns gameplay meaning; [authoring.md](../game/authoring.md#production) owns authored values. C++ owns all live evaluation and mutation. Studio and UI consume authored contracts or semantic engine projections.

| Owner | Responsibility | Entry |
| --- | --- | --- |
| `production` | Complete authored recipe values | [ProductionSchema](../../@game/src/production/schema/ProductionSchema.ts), [ProductionLineSchema](../../@game/src/production/schema/ProductionLineSchema.ts) |
| C++ Production | Immediate Job admission, payment and cancellation | [start](../../@engine/src/production/fn/start.hpp), [cancel](../../@engine/src/job/fn/cancel.hpp) |
| C++ Production controls | Live owner and UI admission for starting and stopping work | [start](../../@engine/src/production-control/fn/start.hpp), [cancel](../../@engine/src/production-control/fn/cancel.hpp) |
| C++ Production input | Disjoint material allocation and input readiness | [allocation](../../@engine/src/production-input/fn/allocate.hpp), [inspection](../../@engine/src/production-input/fn/inspect.hpp) |
| C++ Conditions | Pinned availability, continuation and deciding references | [evaluate](../../@engine/src/condition/fn/evaluate.hpp) |
| C++ Outcomes | Ordered selection, RNG and atomic application | [selection](../../@engine/src/outcome-plan/fn/select.hpp), [application](../../@engine/src/outcome/fn/apply.hpp) |
| C++ Simulation | Paid Job credit/completion, step-start timers and navigation | [simulation](../../@engine/src/simulation/fn/advance.hpp) |
| `production-job` | Portable already-paid Job value | [JobSchema](../../@game/src/production-job/schema/JobSchema.ts) |
| `item-schedule` | Portable per-Interval phase receipt | [ScheduleStateSchema](../../@game/src/item-schedule/schema/ScheduleStateSchema.ts) |
| `item-detail` | Value-only presentation contracts and bound UI | [ItemLineReference](../../@game/src/item-detail/type/ItemLineReference.ts), [ItemLineInput](../../@game/src/item-detail/type/ItemLineInput.ts) |
| `production-authoring` | Studio Production Line and Outcome plan fields | [ProductionFields](../../@studio/src/production-authoring/ui/ProductionFields.tsx), [OutcomeControl](../../@studio/src/production-authoring/ui/OutcomeControl.tsx) |

## Cross-owner invariants

- A recipe UID belongs to its exact Item definition. Jobs have independent runtime IDs and keep their captured duration and remaining work.
- Config binds named material selectors to Item or Group indices. Material allocation matches those indices against live Board Items.
- Start creates paid work and destroys the complete disjoint Board material cohort and its Inventories in one transaction. Failure leaves no payment, partial destruction or retained intent.
- Completion, blocked retry and cancellation neither recharge nor refund.
- Live Run while gates continuation; Available gates new starts.
- A missing tool may be replaced by any ordinary matching witness.
- Outcomes resolve before application. A rejected attempt discards all candidate state and facts, and a rejected outer command restores its RNG.
- Tick consumes blocked or unavailable Interval pulses.
- Selected direct Moves share one invocation-local allowance.
- No production execution or derived plan exists in TypeScript. [GameViewSchema](../../@game/src/game-view/schema/GameViewSchema.ts) carries only semantic Detail values; `engine-worker` binds immutable labels.

World, admission, persistence and host boundaries belong to [engine](engine.md), [engine-worker](engine-worker.md) and [game-worker](game-worker.md); portable State, Checkpoint, Job and schedule receipts are values, never a second live world.

## Changing this island

- Start, payment and cancellation enter through Session. Production owns typed start refusals, and input allocation identifies the first shortage. [Session command](../../@engine/src/session/fn/command.hpp), [start refusal](../../@engine/src/production/schema/start_refusal.hpp), [allocation](../../@engine/src/production-input/fn/allocate.hpp)
- **Job lifecycle or step order:** C++ [Job completion](../../@engine/src/job/fn/complete.hpp), [simulation](../../@engine/src/simulation/fn/advance.hpp) and the Runtime's [phase writers](../../@engine/src/runtime-step/fn/step.cpp).
- **New persisted state:** follow [Adding persisted World state](engine.md#adding-persisted-world-state).
- **New events:** [extending.md §3](../engineering/extending.md#3-new-committed-event).
- **Player Stop (cancel Job):** `useItemLineWorkController` sends `production.cancelJob` → [engine-worker execution](../../@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts) maps it to SKB3 `ui.production.cancelJob` → [`production::control::cancel`](../../@engine/src/production-control/fn/cancel.hpp) → [`job::cancel`](../../@engine/src/job/fn/cancel.hpp).
- **Detail status shown to the player:** [GameViewSchema](../../@game/src/game-view/schema/GameViewSchema.ts) and [useItemLineWorkController](../../@game/src/item-detail/ui/useItemLineWorkController.ts).
- **Authored recipe shape:** [ProductionSchema](../../@game/src/production/schema/ProductionSchema.ts), Studio [production-authoring](../../@studio/src/production-authoring), and Studio MCP readers of recipes.

Not affected by a pure rule change inside C++ Production: tile rendering, scene animation and Studio editors.
