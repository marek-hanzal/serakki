# Production recipes and paid work

[game.md](../../../wiki/_internal/engine/game.md) owns gameplay meaning;
[config.md](../../../wiki/_internal/engine/config.md) owns authored values. C++ owns
all live evaluation and mutation. Studio, Graph and UI consume authored contracts
or semantic engine projections.

| Owner | Responsibility | Entry |
| --- | --- | --- |
| `production` | Complete authored recipe values | [ProductionSchema](schema/ProductionSchema.ts), [ProductionLineSchema](schema/ProductionLineSchema.ts) |
| C++ Production | Immediate admission, disjoint material allocation, payment and cancellation | [production](../../../@engine/src/production/service/production.hpp), [material allocator](../../../@engine/src/production/service/material_allocator.hpp) |
| C++ Conditions | Pinned availability, continuation and deciding references | [conditions](../../../@engine/src/condition/service/conditions.hpp) |
| C++ Outcomes | Ordered selection, RNG and atomic application | [planner](../../../@engine/src/outcome/service/outcome_planner.hpp), [executor](../../../@engine/src/outcome/service/outcome_executor.hpp) |
| C++ Simulation | Paid Job credit/completion, step-start timers and navigation | [simulation](../../../@engine/src/simulation/service/simulation.hpp) |
| `production-job` | Portable already-paid Job value | [JobSchema](../production-job/schema/JobSchema.ts) |
| `item-schedule` | Portable per-Interval phase receipt | [ScheduleStateSchema](../item-schedule/schema/ScheduleStateSchema.ts) |
| `item-detail` | Value-only presentation contracts and bound UI | [ItemLineReference](../item-detail/type/ItemLineReference.ts), [ItemLineInput](../item-detail/type/ItemLineInput.ts) |
| `production-authoring` | Shared controlled authoring fields | [LineFields](../../../@studio/src/production-authoring/ui/LineFields.tsx), [ProductionFields](../../../@studio/src/production-authoring/ui/ProductionFields.tsx) |

A recipe UID belongs to its exact Item definition. Jobs have independent runtime
IDs and preserve captured duration/remaining work. Start atomically destroys the
complete disjoint Board material cohort and its Inventories, then creates paid
work. Failure leaves no payment, partial destruction or retained intent. Completion,
blocked retry and cancellation neither recharge nor refund. Live Run while gates
continuation; Available gates new starts. Missing tools may be replaced by any
ordinary matching witness.

The C++ World owns one transaction, RNG candidate and identity issuer. The issuer
stays outside rollback. Outcomes resolve before application, and rejected attempts
discard all candidate state and facts. Tick consumes blocked/unavailable Interval
pulses; a rejected outer command restores its RNG. Selected direct Moves share
one invocation-local allowance. No production execution or derived plan survives
in TypeScript; [GameViewSchema](../game-view/schema/GameViewSchema.ts) carries only
semantic Detail values, with immutable labels bound by `engine-worker`.
