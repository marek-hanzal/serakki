# Lines, Production and execution

This map connects peer owners. [GAME.MD](../../GAME.MD) owns gameplay; [CONFIG.md](../../CONFIG.md) owns authored data; [Runtime](../game-runtime/README.md) owns publication and Tick.

## Owners

| Owner | Responsibility | Exact entrypoints |
| --- | --- | --- |
| `production-line` | Atemporal definitions and shared availability/input evaluation | [LineSchema](schema/LineSchema.ts), [LineReferencesSchema](schema/LineReferencesSchema.ts), [readItemLineFn](fn/readItemLineFn.ts), [evaluateLineFx](fx/evaluateLineFx.ts) |
| `production` | One timed use of a definition; its independent UID, duration, Default, visibility and Influences | [ProductionSchema](../production/schema/ProductionSchema.ts) |
| `item-definition` | Pure projection of each local Line use and its exact identity | [ItemLineUse](../item-definition/type/ItemLineUse.ts), [readItemLineUsesFn](../item-definition/fn/readItemLineUsesFn.ts) |
| `production-job` | Production admission, queue, input commitment, timed work, completion and cancellation | [resolveLineRunFx](../production-job/fx/resolveLineRunFx.ts), [resolveJobQueueFx](../production-job/fx/resolveJobQueueFx.ts), [startLineRuntimeFx](../production-job/fx/startLineRuntimeFx.ts) |
| `condition` | Pinned fact evaluation, permission/veto and exact hint provenance | [evaluateConditionGateFx](../condition/fx/evaluateConditionGateFx.ts) |
| `influence` | Named compatible changes; start-time duration calculation | [resolveInfluencedDurationFx](../influence/fx/resolveInfluencedDurationFx.ts) |
| `production-input` | Materials, buffers, selection, reserve/consume and Autofill | [resolveInputRunFx](../production-input/fx/resolveInputRunFx.ts), [planLineInputAutofillFx](../production-input/fx/planLineInputAutofillFx.ts) |
| `production-delivery` | Travel, claims, reconciliation and exact input settlement | [settleItemDeliveryRuntimeFx](../production-delivery/fx/settleItemDeliveryRuntimeFx.ts) |
| `production-action` | Concrete Unit payer resolution and atomic Unit/output application, separate from lifecycle reaction | [resolveActionUnitsInputFx](../production-action/fx/resolveActionUnitsInputFx.ts), [resolveActionUnitSpendsFx](../production-action/fx/resolveActionUnitSpendsFx.ts), [spendActionUnitValueFx](../production-action/fx/spendActionUnitValueFx.ts), [settleActionOutcomeFx](../production-action/fx/settleActionOutcomeFx.ts), [attemptUnitsLineFx](../production-action/fx/attemptUnitsLineFx.ts) |
| `outcome` | Resolve all rolls first; apply resolved variants and report success/noop/block | [resolveOutcomeTableFx](../outcome/fx/resolveOutcomeTableFx.ts), [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts), [applyOutcomeTableFx](../outcome/fx/applyOutcomeTableFx.ts) |
| `item-schedule` | Periodic pulses and one-shot Lifetime; atomic timer Line attempts | [advanceItemSchedulesFx](../item-schedule/fx/advanceItemSchedulesFx.ts), [attemptItemTimerLineFx](../item-schedule/fx/attemptItemTimerLineFx.ts) |
| `production-authoring` | Shared controlled Line, Production, Input and Outcome fields | [LineFields](../production-authoring/ui/LineFields.tsx), [ProductionFields](../production-authoring/ui/ProductionFields.tsx) |

## Definitions, uses and identity

`Item.lines` holds shared definitions. Optional `Item.production` owns queue capacity and `ProductionSchema` rows. A Production references a local definition by `lineUid`; copying a use gives it a fresh Production UID without copying the definition. At most one Production is authored Default. This is an engine selection, also used by player controls.

Interval and Lifetime are duration plus an ordered pool of unique `{ lineUid, weight }` references; existing Units uses the same shape at depletion. Each consumer owns selection weight, so shared definitions can have different chances in different pools. Definitions contain only enable/disable Conditions, inputs, Outcomes and presentation; Production additionally owns show/hide, duration and duration Influences.

[readItemLineUseUidFn](../item-definition/fn/readItemLineUseUidFn.ts) encodes source type and source UID as a JSON tuple. Production uses its own UID; each timer uses the selected definition UID. Production queues, input slots and delivery targets use `executionUid`. Jobs also capture the actual `lineUid`, so accepted work can resolve its definition independently of later binding changes. The Default map stores plain Production UIDs. These identities must never be substituted for one another.

[ItemLineUse](../item-definition/type/ItemLineUse.ts) is an ephemeral projection, not a second catalogue or persisted execution model. Jobs and pending requests belong only to Production.

## Shared evaluation and caller policy

[evaluateLineFx](fx/evaluateLineFx.ts) evaluates availability Conditions and resolves input readiness against one explicit Runtime snapshot. It exposes the concrete input plan without spending values, creating a Job or deciding lifecycle policy. Production and immediate reactions import that operation directly.

Unit payer resolution and spending are separate operations. Production can combine spending with its existing depletion policy at start. Immediate consumers share [settleActionOutcomeFx](../production-action/fx/settleActionOutcomeFx.ts): it applies prepared Unit values and Outcomes against one entry snapshot without owning admission, time or reactions. The caller then reacts to actual positive-to-zero changes. This lets an actor's final action finish before its own depletion reaction. A blocked Outcome discards that entire draft, including Unit spending.

Material inputs require Production's buffers and delivery lifecycle. Interval, Lifetime and existing Units-depletion bindings currently accept input-free or Units-only definitions; Item admission rejects Material bindings at the exact consumer reference. This restriction adds no alternate Board-material planner or transport path. Counters remain separate work.

## Temporal and transaction boundaries

Enqueue accepts intent only. Queue admission may stage partial delivery and seals the first complete material cohort. New supply cannot expand a sealed cohort. Start validates current availability, non-material requirements and concrete readiness, then commits inputs, Unit spending and work atomically.

Production captures its effective duration at start. Later availability and owned-material validity control progress; continuation does not recheck already-spent Units or new-start supply. Ready completion retains earned output and current physical origin. The ordinary frozen Tick cohort and zero-duration Production ordering remain unchanged.

At each Interval pulse, its caller evaluates the candidates, chooses one eligible definition, spends its concrete Unit inputs and applies Outcomes in one transaction. Unavailable input or a blocked Outcome skips that pulse with no input mutation, pending request or retry queue. The saved pulse sequence supplies deterministic randomness; a later pulse is a new attempt. Interval adds no Job or work timer.

Lifetime composes the same operations on its positive-to-zero transition, exactly once. Unit depletion is handled directly by the operation that spent the value. Unavailable or blocked immediate reactions consume the event without partial changes or a hidden retry. Zero alone neither removes the Item nor closes another capability. Only an explicit owner-changing Outcome removes, stacks or restores it. Production records its own deferred final-Unit reaction on its actual Job; successful completion or explicit cancellation owns that receipt, while nested destructive cleanup discards it. No terminal state machine or final death scan is created.

Outcome resolution precedes application for the entire selected set, preserving seeded draw order. [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts) owns one resolved-variant dispatch. `success` and `noop` both settle accepted work. `block` exposes no candidate Runtime/effects; the caller rolls back the whole owning transition. Placement, missing destination, rejected output merge and stack-depth exhaustion are expected blocks. Invalid definitions, missing required context and unexpected defects retain their error channel.

Lifecycle decisions remain with callers. Production can wait, Interval can skip a pulse, and a consumer can diagnose an invalid context. Outcome owns none of those policies. Explicit Remove, Stack/Restore, cancellation and independent owners retain their own transaction boundaries. Immediate consumers do not implement their own identity cleanup or return policy.

## Changing this island

Follow schema changes to Item/Config admission, generated project schemas, Studio/MCP writes, Graph and authored projects. Follow execution identity changes to Runtime, State, ownership cleanup, events, diagnostics, delivery, Game controls and Board commands. Timer changes cross Tick and direct Unit reactions; Outcome changes cross Merge/placement/Stack transactions and RNG ordering.

Media conversion, hosted acquisition, save transport and Pixi geometry are normally unaffected unless their explicit serialized/event contract changes. The current separation changes persisted fields, so current-format saves and runtime diagnostics are deliberately updated together; no compatibility reader is provided.
