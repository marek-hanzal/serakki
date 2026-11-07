# Lines, Production and execution

This map connects peer owners. [GAME.MD](../../wiki/_internal/engine/game.md) owns gameplay; [CONFIG.md](../../wiki/_internal/engine/config.md) owns authored data; [Runtime](../game-runtime/README.md) owns publication and Tick.

## Owners

| Owner | Responsibility | Exact entrypoints |
| --- | --- | --- |
| `production-line` | Atemporal definitions and shared availability/input evaluation | [LineSchema](schema/LineSchema.ts), [evaluateLineFx](fx/evaluateLineFx.ts) |
| `production` | The Item capability owns the queue and authored Default UID. Each timed Line owns its recipe, UID, fixed duration, Artwork, availability and visibility | [ProductionSchema](../production/schema/ProductionSchema.ts), [ProductionLineSchema](../production/schema/ProductionLineSchema.ts) |
| `item-definition` | Pure projection of each local Line use and its exact identity | [ItemLineUse](../item-definition/type/ItemLineUse.ts), [readItemLineUsesFn](../item-definition/fn/readItemLineUsesFn.ts) |
| `production-job` | Production admission, queue, input commitment, timed work, completion and cancellation | [resolveLineRunFx](../production-job/fx/resolveLineRunFx.ts), [resolveJobQueueFx](../production-job/fx/resolveJobQueueFx.ts), [startLineRuntimeFx](../production-job/fx/startLineRuntimeFx.ts) |
| `condition` | Pinned optional Condition evaluation and exact blocking-hint provenance | [evaluateConditionGateFx](../condition/fx/evaluateConditionGateFx.ts) |
| `production-input` | Complete disjoint Board material planning and Counter-first atomic payment | [resolveLineInputsFx](../production-input/fx/resolveLineInputsFx.ts), [applyLineInputsFx](../production-input/fx/applyLineInputsFx.ts) |
| `outcome` | Resolve the selected Sequence or rolls first; apply resolved variants and report success/noop/block | [resolveOutcomeTableFx](../outcome/fx/resolveOutcomeTableFx.ts), [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts), [applyOutcomeTableFx](../outcome/fx/applyOutcomeTableFx.ts) |
| `item-move` | Pure adjacent routing and expected movement refusal; no selection memory, catalogue or scheduler | [readMovePathFn](../item-move/fn/readMovePathFn.ts), [MoveBlockedError](../item-move/error/MoveBlockedError.ts) |
| `item-schedule` | Independent UID-addressed periodic pulses; direct atomic Outcomes | [advanceItemSchedulesFx](../item-schedule/fx/advanceItemSchedulesFx.ts) |
| `item-apply-receive` | Ordered atomic interaction of exact Dragged/Target subjects through direct Outcomes | [InteractionSchema](../item-apply-receive/schema/InteractionSchema.ts), [applyInteractionRuntimeFx](../item-apply-receive/fx/applyInteractionRuntimeFx.ts) |
| `reaction` | Condition-triggered direct Outcomes and exact-instance activation windows | [ReactionSchema](../reaction/schema/ReactionSchema.ts) |
| `production-authoring` | Shared controlled Line, Production, Input and Outcome fields | [LineFields](../production-authoring/ui/LineFields.tsx), [ProductionFields](../production-authoring/ui/ProductionFields.tsx) |

## Definitions, uses and identity

Optional `Item.production` is a `ProductionSchema` with shared queue capacity and ordered `ProductionLineSchema` rows. Each row carries the Line fields and its timing and presentation settings directly. Copying a row assigns one fresh UID. The optional `defaultLineUid` selects a row in that Production. Copies get fresh UIDs and the selection follows the original row. Engine and player controls use that selection.

Each Item and Space interval owns an immutable local UID, period and direct sequence, ordered rolls or weighted Outcome sets. Intervals always repeat; phase transitions use explicit owner-changing Outcomes. Conditions remain owner-local. Lines belong only to Production.

Item and Space Reactions own a local UID, title, trigger Condition and a direct sequence, ordered rolls or weighted Outcome sets. A fresh instance starts armed; a saved instance resumes its exact activation state without dispatch during load. They own no Lines or inputs.

The Item owns its local Condition trees, each rooted at a Rule or an ordered AND/OR group. Production durations and Counter bounds are fixed numbers on the exact Item definition. Runtime callers supply the authored Item for Condition and Outcome resolution, independently of the physical origin or subject. Apply/Receive uses that same authored owner through replacement. Studio opens Rules directly from the field using the Condition. Editing a shared Condition retains its UID and updates every use in the same draft.

[readItemLineUseUidFn](../item-definition/fn/readItemLineUseUidFn.ts) encodes `["production", line.uid]`. Queued requests and paid Jobs address the same immutable Production row through `executionUid`. The runtime override map stores plain Production Line UIDs; a missing override uses the authored Default and explicit `null` disables it.

[ItemLineUse](../item-definition/type/ItemLineUse.ts) is an ephemeral projection, not a second catalogue or persisted execution model. Jobs and pending requests belong only to Production.

Reactions and Intervals have no `ItemLineUse`. Their owner-qualified Graph operations preserve exact local UIDs and direct Outcome occurrences.

Each Apply/Receive branch owns a direct sequence, Chance rolls or weighted Outcome sets. Both branches resolve before mutation and settle in owner-first order within one transaction. [readInteractionSubjectsFn](../item-definition/fn/readInteractionSubjectsFn.ts) and [readItemConditionSubjectsFn](../item-definition/fn/readItemConditionSubjectsFn.ts) project exact Self namespaces for canonical admission and authored inspection. Conditions stay local to the author. Counterparty Self follows the explicit Item/Group/Any selector.

## Shared evaluation and caller policy

[evaluateLineFx](fx/evaluateLineFx.ts) evaluates Production availability and complete input readiness against one explicit Runtime snapshot. It exposes the concrete input plan without moving material, creating a Job or deciding lifecycle policy.

Immediate consumers resolve and apply Outcomes directly against one pinned snapshot. A blocked Outcome discards the complete unpublished candidate. Outcome execution owns no timer, Job or lifecycle policy.

Production plans materials directly from eligible Board instances, with one disjoint allocation across overlapping selectors. Counter inputs require exact payment by one eligible instance. [resolveLineInputsFx](../production-input/fx/resolveLineInputsFx.ts) plans against pinned facts and [applyLineInputsFx](../production-input/fx/applyLineInputsFx.ts) pays Counters before destructive material cleanup. Payment commits with Job start. Reusable tools use Available Conditions.

[readMaterialStockFn](../production-input/fn/readMaterialStockFn.ts) prepares ordered Board stock for one explicit owner and snapshot. [readMaterialSourcesFn](../production-input/fn/readMaterialSourcesFn.ts) applies each material query. Readiness and Detail use complete disjoint coverage from those same Board facts, without buffering or incoming claims.

## Temporal and transaction boundaries

Enqueue accepts intent only, checking Counter affordability without payment or reservation. Queue dispatch waits for a complete Board cohort and makes no partial material claims. Start validates live Available and complete input readiness, reads the fixed duration, pays every Counter cost first, consumes the selected identities and their Inventories, and creates the Job atomically. A consumed material may itself be a payer. Any rejection discards the complete unpublished draft, including payments and destructive cleanup.

Successful start permanently destroys every selected material identity and its Inventories. Runtime/State retain no input storage, delivery, reservation, consumed cohort or payment journal. Jobs are already-paid work: completion, cancellation and blocked output retry do not repeat payment, restore identities or refund. Other surviving Items remain on the Board with ordinary schedules and query visibility. Start gates retain pre-start facts; later operations observe consumed absence.

Production duration is a plain `runtimeMs` number admitted by TimeSchema. Start copies it exactly into `Job.durationMs` and `remainingMs` inside the existing paid-start transaction. **Live Available remains the ongoing pause/resume gate**; already paid inputs are never required again. Tool-presence Rules use ordinary Condition semantics: busy tools count, separate Rules may share one witness, disappearance pauses and any matching replacement resumes without retained identity. Ready output blocks retain the same Job, duration, earned work and deterministic retry without charging again.

Tick advances world time, freezes and credits active Jobs, settles ready outputs, attempts step-start Item and Space timers, and makes one ordered queue pass. Only successful start claims an owner for that pass. Timed work earns time from the next step; zero-duration work settles immediately. Atmosphere progress, bounded Reactions and navigation settlement follow. Every admitted Outcome finishes inside its existing unpublished attempt; no consumer defers it to presentation.

At each Interval pulse, [attemptDirectOutcomePlanFx](../outcome/fx/attemptDirectOutcomePlanFx.ts) resolves and settles one direct plan atomically against pinned facts. A blocked Outcome rolls back all siblings. The saved pulse ordinal supplies deterministic randomness; the next period is a fresh attempt. Weighted idle alternatives are empty Sequences, preserving their selection weight without a dummy operation.

Each interval consumes its pulse before its atomic attempt and repeats after success, no-op, unavailable or blocked work. Its exact owner identity/generation and UID bind saved phase and randomness. Remove/Replace/reset retires later due work from that owner. There is no Line selection, input payment or saved choice.

An armed Item or Space Reaction opens one waiting activation while its Condition is true. Its direct plan shares Outcome resolution with direct timers. Unavailability or blocked Outcomes leave it waiting; success/no-op completes it. Each waiting activation tries at most once per fixed step with the same Outcome seed. False cancels/rearms it. Cascades share the Reaction owner’s finite work bound. Exact live identity/generation and Reaction UID own activation history independently of Production work.

Outcome resolution precedes application for the entire selected Sequence or rolls, preserving seeded draw order. A direct sequence can gate its own availability. Weighted Outcome alternatives own optional eligibility and relative weight. A Sequence resolves directly without a Roll. [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts) owns one resolved-variant dispatch. One outermost Outcome table shares the bounded cascade allowance across its rolls and all nested Move/positioned-Item interactions. Rejection or interruption discards that allowance with the unpublished attempt; another independent attempt starts fresh. `success` and `noop` both settle accepted work. `block` exposes no candidate Runtime/effects; the caller rolls back the whole owning transition. Placement, missing destination, a living blocked/held Move and rejected output interaction are expected blocks. Ready paid Jobs keep their existing work without charging again; timers consume their event. Invalid definitions, missing required context and unexpected defects retain their error channel.

Lifecycle decisions remain with callers. Production can wait, Interval can skip a pulse, and a consumer can diagnose an invalid context. Outcome owns none of those policies. Explicit Remove, Replace, cancellation and independent owners retain their own transaction boundaries. Immediate consumers do not implement their own identity cleanup or return policy.

Drop Item creates fresh identities; Drop Self relocates one existing identity via the same canonical placement policy. [resolveDropPlacementFx](../outcome/fx/resolveDropPlacementFx.ts) owns explicit destination admission, and [replaceOutcomeSelfFx](../outcome/fx/replaceOutcomeSelfFx.ts) composes ordinary removal cleanup and a fresh exact-cell spawn; subsequent Self operations retain the retired original ID. These are ordinary Outcomes; Apply/Receive owns only participant admission, branch ordering and atomicity.

Order captures an exact Production UID and pinned target identities through [resolveOrderOutcomeFx](../outcome/fx/resolveOrderOutcomeFx.ts). [applyOrderOutcomeFx](../outcome/fx/applyOrderOutcomeFx.ts) tries live same-definition Board candidates in stable nearest order using [enqueueLineRuntimeFx](../production-job/fx/enqueueLineRuntimeFx.ts), stopping at the first acceptance. Retired Self is a no-op; Query targets keep their exact candidate policy. Only expected queue/admission refusal continues; reference/configuration failures remain typed errors. Capacity and input affordability see the current draft; Conditions retain the outer snapshot and captured target origin. Acceptance contributes one request and queue facts to the outer transaction, without payment, starting a Job or another queue pass. All-refused and later sibling rejection roll the entire attempt back. Production alone owns later Board start/payment/completion and persistence; Order adds no lifecycle or saved planner.

Atmosphere Outcomes capture `origin.space` during resolution, independently of the placement anchor. Application reuses [`transitionAtmosphereRuntimeFx`](../atmosphere/fx/transitionAtmosphereRuntimeFx.ts) inside the unpublished draft; the public standalone command is never nested inside a commit. Item reset tails keep the stable room identity; Space generation guards stop retired consumers and missing-instance guards skip destroyed rooms. The uniform one-game-minute front supports free retargeting and same-target no-op without changing Condition snapshots or Tick phase order.

Outcome operations expose one optional `available` Condition UID directly on each strict operation schema. Studio selects the operation and may assign or clear Available. Graph, validation and SQL preserve actual references without fabricated neutral Conditions. Only failed Conditions expose the first filled blocking Rule `hint`, respecting AND, OR and both negations. Successful Conditions have no hint. Optimize and Build simplify certainty and redundant wrappers while retaining actual gates, dynamic preflight and ordinary operation failure boundaries.

The prepared Outcome result carries one origin/placement/generation context and one flat ordered leaf list. Chance groups retain their correlated draw semantics during resolution; application has no separate roll layer.

## Changing this island

Follow schema changes to Item/Config admission, generated project schemas, Studio/MCP writes, Graph and authored projects. Follow execution identity changes to Runtime, State, ownership cleanup, events, diagnostics, Game controls and Board commands. Timer changes cross Tick and identity lifetime; Outcome changes cross Apply/Receive/placement transactions and RNG ordering.

Media conversion, hosted acquisition, save transport and Pixi geometry are normally unaffected unless their explicit serialized/event contract changes. The current separation changes persisted fields, so current-format saves and runtime diagnostics are deliberately updated together; no compatibility reader is provided.

## Space consumers

Space definitions compose the same Condition, reference and schedule contracts. [advanceSpaceSchedulesFx](../space/fx/advanceSpaceSchedulesFx.ts) advances exact step-start generations after Item timers. Timers and Reactions settle direct plans through the shared Outcome owner. An exact Space generation is independent of authored definitions and physical origin; reset retires the old Outcome tail.

Targeted Item spawn captures one exact Board identity/definition/location through [resolveDropTargetFx](../outcome/fx/resolveDropTargetFx.ts), then rechecks it during ordered application. Existing-space populations stay pinned; only a remote Space absent from that snapshot defers selection until ordinary transactional initialization. A first-use sibling reuses an earlier initialization and selects from its current real Board once, with all initialization facts inside the same rollback boundary. [applyItemOutcomeFx](../outcome/fx/applyItemOutcomeFx.ts) admits the complete quantity through ordinary placement before [applyPositionedItemInteractionsFx](../outcome/fx/applyPositionedItemInteractionsFx.ts) offers only the first planned identity to standard Apply/Receive. Local selection shares [compareItemQueryCandidatesFn](../item-query/fn/compareItemQueryCandidatesFn.ts) with Order; remote selection has no distance origin. Missing/stale targets and selected Apply/Receive rejection block the owning transaction. This adds no Tick phase, persistent target state, Self/Random targeting or Inventory transport policy.
