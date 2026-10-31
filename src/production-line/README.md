# Lines, Production and execution

This map connects peer owners. [GAME.MD](../../GAME.MD) owns gameplay; [CONFIG.md](../../CONFIG.md) owns authored data; [Runtime](../game-runtime/README.md) owns publication and Tick.

## Owners

| Owner | Responsibility | Exact entrypoints |
| --- | --- | --- |
| `production-line` | Atemporal definitions, ordered candidate references and exact definition lookup | [LineSchema](schema/LineSchema.ts), [LineReferencesSchema](schema/LineReferencesSchema.ts), [readItemLineFn](fn/readItemLineFn.ts) |
| `production` | One timed use of a definition; its independent UID, duration, Default, visibility and Influences | [ProductionSchema](../production/schema/ProductionSchema.ts) |
| `line-execution` | Consumer projection, admission, queue, input commitment, work, completion and cancellation | [readItemLineExecutionsFn](../line-execution/fn/readItemLineExecutionsFn.ts), [resolveLineRunFx](../line-execution/fx/resolveLineRunFx.ts), [resolveJobQueueFx](../line-execution/fx/resolveJobQueueFx.ts), [attemptInstantLineRuntimeFx](../line-execution/fx/attemptInstantLineRuntimeFx.ts) |
| `condition` | Pinned fact evaluation, permission/veto and exact hint provenance | [evaluateConditionGateFx](../condition/fx/evaluateConditionGateFx.ts) |
| `influence` | Named compatible changes; start-time duration calculation | [resolveInfluencedDurationFx](../influence/fx/resolveInfluencedDurationFx.ts) |
| `production-input` | Materials, buffers, selection, reserve/consume and Autofill | [resolveInputRunFx](../production-input/fx/resolveInputRunFx.ts), [planLineInputAutofillFx](../production-input/fx/planLineInputAutofillFx.ts) |
| `production-delivery` | Travel, claims, reconciliation and exact input settlement | [settleItemDeliveryRuntimeFx](../production-delivery/fx/settleItemDeliveryRuntimeFx.ts) |
| `production-action` | Existing concrete Unit payments, pending their separate Counter replacement | [resolveActionUnitsInputFx](../production-action/fx/resolveActionUnitsInputFx.ts) |
| `outcome` | Resolve all rolls first; apply seven result variants and report success/noop/block | [resolveOutcomeTableFx](../outcome/fx/resolveOutcomeTableFx.ts), [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts), [applyOutcomeTableFx](../outcome/fx/applyOutcomeTableFx.ts) |
| `item-schedule` / `item-terminal` | Clock advancement and ending policy, not extra work duration | [advanceItemSchedulesFx](../item-schedule/fx/advanceItemSchedulesFx.ts), [attemptTerminalItemFx](../item-terminal/fx/attemptTerminalItemFx.ts) |
| `production-authoring` | Shared controlled Line, Production, Input and Outcome fields | [LineFields](../production-authoring/ui/LineFields.tsx), [ProductionFields](../production-authoring/ui/ProductionFields.tsx) |

## Definitions, uses and identity

`Item.lines` holds shared definitions. Optional `Item.production` owns queue capacity and `ProductionSchema` rows. A Production references a local definition by `lineUid`; copying a use gives it a fresh Production UID without copying the definition. At most one Production is authored Default. This is an engine selection, also used by player controls.

Interval and Lifetime are only duration plus an ordered unique Line-UID pool; existing Units has a depletion pool. Definition `weight` selects one eligible candidate. Definitions contain only enable/disable Conditions, inputs, Outcomes and presentation; Production additionally owns show/hide, duration and duration Influences.

[readLineExecutionUidFn](../line-execution/fn/readLineExecutionUidFn.ts) encodes source type and source UID as a JSON tuple. Production uses its own UID; each timer uses the selected definition UID. Queues, input slots and delivery targets use `executionUid`. Jobs also capture the actual `lineUid`, so accepted work can resolve its definition independently of later binding changes. The Default map stores plain Production UIDs. These identities must never be substituted for one another.

[LineExecutionDefinition](../line-execution/type/LineExecutionDefinition.ts) is an ephemeral projection, not a second catalogue or persisted runtime store. The existing `jobs` collection is the one accepted-work lifecycle.

## Temporal and transaction boundaries

Enqueue accepts intent only. Queue admission may stage partial delivery and seals the first complete material cohort. New supply cannot expand a sealed cohort. Start validates current availability, non-material requirements and concrete readiness, then commits inputs, Unit spending and work atomically.

Production captures its effective duration at start. Later availability and owned-material validity control progress; continuation does not recheck already-spent Units or new-start supply. Ready completion retains earned output and current physical origin. The ordinary frozen Tick cohort and zero-duration Production ordering remain unchanged.

Timer consumers add no work duration. Once their accepted inputs are ready, one bounded instant attempt starts and settles the exact operation atomically. A block returns the pre-start Runtime with the pending intent and material ownership intact. Stable request identity seeds retry; no live zero-time timer Job or completion drain loop is introduced. Staging and physical delivery are not bypassed.

Outcome resolution precedes application for the entire selected set, preserving seeded draw order. [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts) owns one resolved-variant dispatch. `success` and `noop` both settle accepted work. `block` exposes no candidate Runtime/effects; the caller rolls back the whole owning transition. Placement, missing destination, rejected output merge and stack-depth exhaustion are expected blocks. Invalid definitions, missing required context and unexpected defects retain their error channel.

Lifecycle decisions remain with callers. A consumer can wait, skip or diagnose unavailable evaluation according to its contract; Outcome does not remove Job/lifecycle ownership. Held-material expiry, Stack/Restore, cancellation, terminal discard policy and independent owners retain their existing transaction boundaries.

## Changing this island

Follow schema changes to Item/Config admission, generated project schemas, Studio/MCP writes, Graph and authored projects. Follow execution identity changes to Runtime, State, ownership cleanup, events, diagnostics, delivery, Game controls and Board commands. Timer changes cross Tick and terminal settlement; Outcome changes cross Merge/placement/Stack transactions and RNG ordering.

Media conversion, hosted acquisition, save transport and Pixi geometry are normally unaffected unless their explicit serialized/event contract changes. The current separation changes persisted fields, so current-format saves and runtime diagnostics are deliberately updated together; no compatibility reader is provided.
