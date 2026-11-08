# Production recipes and Jobs

This map connects peer owners. [GAME.MD](../../wiki/_internal/engine/game.md) owns gameplay; [CONFIG.md](../../wiki/_internal/engine/config.md) owns authored data; [Runtime](../game-runtime/README.md) owns publication and Tick.

## Owners

| Owner | Responsibility | Exact entrypoints |
| --- | --- | --- |
| `production` | Complete owned recipes, exact UID lookup, availability/input evaluation and sole Action lookup | [ProductionSchema](schema/ProductionSchema.ts), [ProductionLineSchema](schema/ProductionLineSchema.ts), [readProductionLineFn](fn/readProductionLineFn.ts), [evaluateProductionLineFx](fx/evaluateProductionLineFx.ts) |
| `production-job` | Immediate Production admission, input commitment, timed work, completion and cancellation | [resolveLineRunFx](../production-job/fx/resolveLineRunFx.ts), [startLineRuntimeFx](../production-job/fx/startLineRuntimeFx.ts) |
| `condition` | Pinned optional Condition evaluation and exact blocking-hint provenance | [evaluateConditionGateFx](../condition/fx/evaluateConditionGateFx.ts) |
| `production-input` | Complete disjoint Board material planning and Counter-first atomic payment | [resolveLineInputsFx](../production-input/fx/resolveLineInputsFx.ts), [applyLineInputsFx](../production-input/fx/applyLineInputsFx.ts) |
| `outcome` | Resolve the selected Sequence or rolls first; apply resolved variants and report success/noop/block | [resolveOutcomeTableFx](../outcome/fx/resolveOutcomeTableFx.ts), [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts), [applyOutcomeTableFx](../outcome/fx/applyOutcomeTableFx.ts) |
| `item-move` | Pure adjacent routing and expected movement refusal; no selection memory, catalogue or scheduler | [readMovePathFn](../item-move/fn/readMovePathFn.ts), [MoveBlockedError](../item-move/error/MoveBlockedError.ts) |
| `item-schedule` | Independent UID-addressed periodic pulses; direct atomic Outcomes | [advanceItemSchedulesFx](../item-schedule/fx/advanceItemSchedulesFx.ts) |
| `item-apply-receive` | Ordered atomic interaction of exact Dragged/Target subjects through direct Outcomes | [InteractionSchema](../item-apply-receive/schema/InteractionSchema.ts), [applyInteractionRuntimeFx](../item-apply-receive/fx/applyInteractionRuntimeFx.ts) |
| `reaction` | Condition-triggered direct Outcomes and exact-instance activation windows | [ReactionSchema](../reaction/schema/ReactionSchema.ts) |
| `production-authoring` | Shared controlled Line, Production, Input and Outcome fields | [LineFields](../production-authoring/ui/LineFields.tsx), [ProductionFields](../production-authoring/ui/ProductionFields.tsx) |

## Definitions and identity

Optional `Item.production` is a `ProductionSchema` with ordered `ProductionLineSchema` rows. Each row carries the Line fields and its timing and presentation settings directly. Copying a row assigns one fresh UID. Action presentation or activation requires exactly one row, resolved by [readActionLineFn](fn/readActionLineFn.ts). Production controls explicitly address a recipe UID. Copies get fresh UIDs; there is no favorite or save-backed selection.

Each Item interval owns an immutable local UID, period and direct sequence, ordered rolls or weighted Outcome sets. Intervals always repeat; phase transitions use explicit owner-changing Outcomes. Conditions remain owner-local. Lines belong only to Production.

Item Reactions own a local UID, title, trigger Condition and a direct sequence, ordered rolls or weighted Outcome sets. A fresh instance starts armed; a saved instance resumes its exact activation state without dispatch during load. They own no Lines or inputs.

The Item owns its local Condition trees, each rooted at a Rule or an ordered AND/OR group. Production durations and Counter bounds are fixed numbers on the exact Item definition. Runtime callers supply the authored Item for Condition and Outcome resolution, independently of the physical origin or subject. Apply/Receive uses that same authored owner through replacement. Studio opens Rules directly from the field using the Condition. Editing a shared Condition retains its UID and updates every use in the same draft.

[readProductionLineFn](fn/readProductionLineFn.ts) returns the exact authored recipe from `Item.production.lines`. Its `uid` is the only recipe identity: commands, Jobs, facts and Worker detail use that same value as `productionUid`, qualified by the exact runtime owner. A Job keeps its own independent runtime ID.

There is no generic Line-use projection, encoded execution namespace or separate recipe catalogue. Reactions, Intervals and interactions resolve their own direct Outcome plans. Their owner-qualified Graph operations preserve exact local UIDs and Outcome occurrences.

Each Apply/Receive branch owns a direct sequence, Chance rolls or weighted Outcome sets. Both branches resolve before mutation and settle in owner-first order within one transaction. [readInteractionSubjectsFn](../item-definition/fn/readInteractionSubjectsFn.ts) and [readItemConditionSubjectsFn](../item-definition/fn/readItemConditionSubjectsFn.ts) project exact Self namespaces for canonical admission and authored inspection. Conditions stay local to the author. Counterparty Self follows the explicit Item/Group/Any selector.

## Shared evaluation and caller policy

[evaluateProductionLineFx](fx/evaluateProductionLineFx.ts) evaluates the recipe’s start-only Available and ongoing Run while Conditions and complete input readiness against one explicit Runtime snapshot. It exposes the concrete input plan without moving material, creating a Job or deciding lifecycle policy.

[createLineAdmissionSnapshotFx](../production-job/fx/createLineAdmissionSnapshotFx.ts) pins structural reads to one exact Runtime. Item reads reuse the supplied [RuntimeItemIndexFx](../game-runtime/context/RuntimeItemIndexFx.ts) and read values from that exact Item array; indexless callers retain their first-occurrence Map. Preparation stays lazy, every read rejects a different Runtime, and live rules and input plans are never cached.

Every trigger composes the same `OutcomePlanSchema` and `OutcomeSchema` operations. Interval, Reaction and interaction-branch headers own their whole-attempt Available; Production retains recipe admission and continuation gating without a second result-plan gate. Studio authors the same flat sequence, roll and weighted-set fields.

Immediate consumers resolve and apply Outcomes directly against one pinned snapshot. A blocked Outcome discards the complete unpublished candidate. Outcome execution owns no timer, Job or lifecycle policy.

Production plans materials directly from eligible Board instances, with one disjoint allocation across overlapping selectors. Counter inputs require exact payment by the executing Self owner. [resolveLineInputsFx](../production-input/fx/resolveLineInputsFx.ts) plans against pinned facts and [applyLineInputsFx](../production-input/fx/applyLineInputsFx.ts) pays one exact Production Line: Counters first, complete disjoint material validation next, then destructive material cleanup. Payment commits with Job start. Reusable tools use Run while Conditions when they must remain present, or Available when presence is needed only at start.

[resolveQueryMaterialInputsFn](../production-input/fn/resolveQueryMaterialInputsFn.ts) owns one linear material plan: eligible Board stock, ordered candidates per authored input, disjoint allocation and readiness/payment projection. [allocateMaterialSourcesFn](../production-input/fn/allocateMaterialSourcesFn.ts) owns the matching algorithm and returns candidate-ordered identities by original input index, including empty or partial allocations. Candidate preference uses Chebyshev distance like Condition reach, then y/x/ID. Stable narrow-first allocation may reroute occupied candidates; a complete reassignment path is found before ownership changes. Readiness and Detail use these same Board facts without buffering or incoming claims.

## Temporal and transaction boundaries

Manual start and Order use one canonical immediate start. An idle owner, passing Available and Run while Conditions, and the complete recipe are required. Start pays every Counter cost first, consumes the complete disjoint material cohort and its Inventories, and creates paid work atomically. Counter payment always belongs to the exact owner. Refusal changes nothing and retains no pending request; any rejection discards the complete unpublished candidate.

Successful start permanently destroys every selected material identity and its Inventories. Material sources may own Jobs; consumption uses the same destructive cleanup as Remove and aborts their paid work without refunds or completion Outcomes. Runtime/State retain no input storage, delivery, reservation, consumed cohort or payment journal. Jobs are already-paid work: completion, cancellation and blocked output retry do not repeat payment, restore identities or refund. Other surviving Items remain on the Board with ordinary schedules and query visibility. Start gates retain pre-start facts; later operations observe consumed absence.

Production duration is a plain `runtimeMs` number admitted by TimeSchema. Start copies it exactly into `Job.durationMs` and `remainingMs` inside the existing paid-start transaction. **Live Run while is the ongoing pause/resume gate**. Available is checked only for new starts and never disables the controls of already-paid work; already paid inputs are never required again. Tool-presence Rules use ordinary Condition semantics: busy tools count, separate Rules may share one witness, disappearance pauses and any matching replacement resumes without retained identity. Ready output blocks retain the same Job, duration, earned work and deterministic retry without charging again.

Tick advances world time, freezes and credits active Jobs, settles ready outputs and attempts step-start Item timers. New timed work earns time from the next eligible step; zero-duration starts attempt completion immediately. Blocked output retains the paid Job. Atmosphere progress, bounded Reactions and navigation follow. Every admitted Outcome finishes in its caller draft, with no queue dispatch or presentation wait.

At each Interval pulse, [attemptOutcomePlanFx](../outcome/fx/attemptOutcomePlanFx.ts) resolves and settles one direct plan atomically against pinned facts. A blocked Outcome rolls back all siblings. The saved pulse ordinal supplies deterministic randomness; the next period is a fresh attempt. Weighted idle alternatives are empty Sequences, preserving their selection weight without a dummy operation.

Each interval consumes its pulse before its atomic attempt and repeats after success, no-op, unavailable or blocked work. Its exact Item identity and UID bind saved phase and randomness. Remove/Replace/reset retires later due work from that owner. The Interval owns no Line selection, input plan or saved choice; an Order leaf delegates ordinary paid Production start.

An armed Item Reaction opens one waiting activation while its Condition is true. Its direct plan shares Outcome resolution with direct timers. Unavailability or blocked Outcomes leave it waiting; success/no-op completes it. Each waiting activation tries at most once per fixed step with the same Outcome seed. False cancels/rearms it. Cascades share the Reaction owner’s finite work bound. Exact live Item identity and Reaction UID own activation history independently of Production work.

Outcome resolution precedes application for the entire selected Sequence or rolls, preserving seeded draw order. Whole-attempt availability belongs to the trigger header or Production recipe. Weighted Outcome alternatives own optional eligibility and relative weight. A Sequence resolves directly without a Roll. [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts) owns one resolved-variant dispatch. One outermost Outcome table shares the bounded cascade allowance across its rolls and all nested Move/positioned-Item interactions and immediate Order completions. Rejection or interruption discards that allowance with the unpublished attempt; another independent attempt starts fresh. `success` and `noop` both settle accepted work. `block` exposes no candidate Runtime/effects; the caller rolls back the whole owning transition. Placement, missing destination, a living blocked/held Move and rejected output interaction are expected blocks. Ready paid Jobs keep their existing work without charging again; timers consume their event. Invalid definitions, missing required context and unexpected defects retain their error channel.

Lifecycle decisions remain with callers. Production can wait, Interval can skip a pulse, and a consumer can diagnose an invalid context. Outcome owns none of those policies. Explicit Remove, Replace, cancellation and independent owners retain their own transaction boundaries. Immediate consumers do not implement their own identity cleanup or return policy.

Drop Item creates fresh identities; Drop Self relocates one existing identity via the same canonical placement policy. [resolveDropPlacementFx](../outcome/fx/resolveDropPlacementFx.ts) owns explicit destination admission, and [replaceOutcomeSelfFx](../outcome/fx/replaceOutcomeSelfFx.ts) composes ordinary removal cleanup and a fresh exact-cell spawn; subsequent Self operations retain the retired original ID. These are ordinary Outcomes; Apply/Receive owns only participant admission, branch ordering and atomicity.

Order captures an exact Production UID and pinned target identities through [resolveOrderOutcomeFx](../outcome/fx/resolveOrderOutcomeFx.ts). [applyOrderOutcomeFx](../outcome/fx/applyOrderOutcomeFx.ts) tries live same-definition candidates in nearest order through the runtime-bound [OutcomeRuntimeFx](../outcome/context/OutcomeRuntimeFx.ts) capability. The first idle target with passing Available and Run while Conditions and complete material/Counter inputs starts paid work. Retired Self is a no-op. Expected start refusal continues; reference/configuration failures remain typed errors. Conditions keep the outer snapshot and captured target subject/origin, while payment reads the current draft. All-refused or later sibling block rolls the whole attempt back. Zero-duration completion is synchronous and shares the existing bounded Outcome cascade allowance; blocked paid output retains its Job. Production owns this lifecycle and the runtime layer binds its exact recursive capability, avoiding a concrete Order → Production completion → Outcome import cycle.

Atmosphere Outcomes capture `origin.space` during resolution, independently of the placement anchor. Application reuses [`transitionAtmosphereRuntimeFx`](../atmosphere/fx/transitionAtmosphereRuntimeFx.ts) inside the unpublished draft; the public standalone command is never nested inside a commit. Item reset tails keep the stable room identity; The missing-instance guard skips destroyed rooms. The authored duration uses the fixed left-to-right front (zero switches immediately). Same-target selection is a no-op; a different selection starts from the previous target, completing an interrupted change. This changes neither Condition snapshots nor Tick phase order.

Outcome operations expose one optional `available` Condition UID directly on each strict operation schema. Studio selects the operation and may assign or clear Available. Graph, validation and SQL preserve actual references without fabricated neutral Conditions. Only failed Conditions expose the first filled blocking Rule `hint`, respecting AND, OR and both negations. Successful Conditions have no hint. Optimize and Build simplify certainty and redundant wrappers while retaining actual gates, dynamic preflight and ordinary operation failure boundaries.

The prepared Outcome result carries one origin/placement context and one flat ordered leaf list. Chance groups retain their correlated draw semantics during resolution; application has no separate roll layer.

## Changing this island

Follow schema changes to Item/Config admission, generated project schemas, Studio/MCP writes, Graph and authored projects. Follow execution identity changes to Runtime, State, ownership cleanup, events, diagnostics, Game controls and Board commands. Timer changes cross Tick and identity lifetime; Outcome changes cross Apply/Receive/placement transactions and RNG ordering.

Media conversion, hosted acquisition, save transport and Three.js geometry are normally unaffected unless their explicit serialized/event contract changes. The current separation changes persisted fields, so current-format saves and runtime diagnostics are deliberately updated together; no compatibility reader is provided.

## Space lifetime

Space definitions have no execution consumers. Item operations may navigate, initialize or reset their instances. Reset preserves the room address for later ordinary Item Outcomes; destroyed instances stop their remaining table tail through the generic origin-membership guard.

A positioned Item spawn addresses a global Space and exact cell. [resolveDropPlacementFx](../outcome/fx/resolveDropPlacementFx.ts) admits the destination and [applyItemOutcomeFx](../outcome/fx/applyItemOutcomeFx.ts) reads its current occupant before placing the complete quantity. [applyPositionedItemInteractionsFx](../outcome/fx/applyPositionedItemInteractionsFx.ts) offers only the first new identity to standard Apply/Receive. Empty cells and absent rules leave ordinary spawn. A rejected selected interaction rolls back the owning transaction, including ordinary destination initialization. This adds no Tick phase, persistent target state, selector search, Self/Random targeting or Inventory transport policy.