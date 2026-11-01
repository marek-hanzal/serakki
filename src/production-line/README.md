# Lines, Production and execution

This map connects peer owners. [GAME.MD](../../wiki/_internal/engine/game.md) owns gameplay; [CONFIG.md](../../wiki/_internal/engine/config.md) owns authored data; [Runtime](../game-runtime/README.md) owns publication and Tick.

## Owners

| Owner | Responsibility | Exact entrypoints |
| --- | --- | --- |
| `production-line` | Atemporal definitions and shared availability/input evaluation | [LineSchema](schema/LineSchema.ts), [LineReferencesSchema](schema/LineReferencesSchema.ts), [readItemLineFn](fn/readItemLineFn.ts), [evaluateLineFx](fx/evaluateLineFx.ts) |
| `production` | One timed use of a definition; its independent UID, duration, Default, Artwork, visibility and Influences | [ProductionSchema](../production/schema/ProductionSchema.ts) |
| `item-definition` | Pure projection of each local Line use and its exact identity | [ItemLineUse](../item-definition/type/ItemLineUse.ts), [readItemLineUsesFn](../item-definition/fn/readItemLineUsesFn.ts) |
| `production-job` | Production admission, queue, input commitment, timed work, completion and cancellation | [resolveLineRunFx](../production-job/fx/resolveLineRunFx.ts), [resolveJobQueueFx](../production-job/fx/resolveJobQueueFx.ts), [startLineRuntimeFx](../production-job/fx/startLineRuntimeFx.ts) |
| `condition` | Pinned fact evaluation, permission/veto and exact hint provenance | [evaluateConditionGateFx](../condition/fx/evaluateConditionGateFx.ts) |
| `influence` | Named compatible changes; start-time duration calculation | [resolveInfluencedDurationFx](../influence/fx/resolveInfluencedDurationFx.ts) |
| `production-input` | Material ownership and exact Counter payments; shared input readiness | [resolveLineInputsFx](../production-input/fx/resolveLineInputsFx.ts), [applyInputRunPlanFx](../production-input/fx/applyInputRunPlanFx.ts), [planLineInputAutofillFx](../production-input/fx/planLineInputAutofillFx.ts) |
| `production-delivery` | Travel, claims, reconciliation and exact input settlement | [settleItemDeliveryRuntimeFx](../production-delivery/fx/settleItemDeliveryRuntimeFx.ts) |
| `outcome` | Resolve all rolls first; apply resolved variants and report success/noop/block | [resolveOutcomeTableFx](../outcome/fx/resolveOutcomeTableFx.ts), [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts), [applyOutcomeTableFx](../outcome/fx/applyOutcomeTableFx.ts) |
| `item-schedule` | Periodic pulses and one-shot Lifetime; atomic timer Line attempts | [advanceItemSchedulesFx](../item-schedule/fx/advanceItemSchedulesFx.ts), [attemptItemTimerLineFx](../item-schedule/fx/attemptItemTimerLineFx.ts) |
| `item-merge` | Ordered atomic interaction of exact Dragged/Target subjects through weighted local Lines | [MergeSchema](../item-merge/schema/MergeSchema.ts), [applyMergeRuntimeFx](../item-merge/fx/applyMergeRuntimeFx.ts) |
| `reaction` | Item-local rising-edge Condition stimuli; immediate input-capable Line attempts | [ReactionSchema](../reaction/schema/ReactionSchema.ts) |
| `production-authoring` | Shared controlled Line, Production, Input and Outcome fields | [LineFields](../production-authoring/ui/LineFields.tsx), [ProductionFields](../production-authoring/ui/ProductionFields.tsx) |

## Definitions, uses and identity

`Item.lines` and `Space.lines` hold definitions local to their authored owner. Optional `Item.production` owns queue capacity and `ProductionSchema` rows. A Production references a local definition by `lineUid`; copying a use gives it a fresh Production UID without copying the definition. At most one Production is authored Default. This is an engine selection, also used by player controls.

Interval and Lifetime are duration plus an ordered pool of unique `{ lineUid, weight }` references. Each consumer owns selection weight, so shared definitions can have different chances in different pools. Definitions contain enable/disable Conditions, inputs, Outcomes, a name and description. Production owns Artwork, show/hide, duration and duration Influences.

Optional `Item.reactions` contains `{ uid, title, conditionUid, lines: [{ lineUid, weight }] }`. Each nonempty candidate pool references unique Lines on the same Item; its Condition is local too. Several Reactions may share definitions while retaining independent immutable UIDs and activation state. A fresh instance starts armed, so a true Condition opens a waiting activation in its first eligible Reaction phase. A saved instance resumes its exact state without dispatch during load. Selection weights belong to pool entries; no work duration, visibility, queue or Job belongs to a Reaction.

The same Item owns its `ruleSets`, `conditions` and `influences`. References resolve only in those local definitions; UIDs may repeat on another Item. Runtime callers supply the authored Item explicitly to evaluation and Outcome resolution, independently of the physical origin or subject. A Merge replacement cannot change whose rules are being evaluated. Studio edits the three collections in Item sections within the same draft; its Condition and Influence pickers read that current draft directly.

[readItemLineUseUidFn](../item-definition/fn/readItemLineUseUidFn.ts) encodes source type and source UID as a JSON tuple. Production uses its own UID; each timer uses the selected definition UID. Production queues, input slots and delivery targets use `executionUid`. Jobs also capture the actual `lineUid`, so accepted work can resolve its definition independently of later binding changes. The Default map stores plain Production UIDs. These identities must never be substituted for one another.

[ItemLineUse](../item-definition/type/ItemLineUse.ts) is an ephemeral projection, not a second catalogue or persisted execution model. Jobs and pending requests belong only to Production.

A Reaction candidate use encodes `['reaction', reaction.uid, lineUid]`; neither the Reaction UID nor candidate Line UID alone identifies that use. Its projection retains `conditionUid`, `reactionTitle` and the candidate weight without fabricated duration, Default or player interface. Graph additionally qualifies this Item-local identity by the definition owner.

Merge uses `['merge', merge.uid, branch, lineUid]`, qualified by authored owner in Graph. [readItemLineSubjectsFn](../item-definition/fn/readItemLineSubjectsFn.ts) and [readItemRuleSetSubjectsFn](../item-definition/fn/readItemRuleSetSubjectsFn.ts) project actual possible Self namespaces for canonical admission and authored inspection. Conditions stay local to the author. A receiver incoming branch has an arbitrary exact runtime subject, not the author.

## Shared evaluation and caller policy

[evaluateLineFx](fx/evaluateLineFx.ts) evaluates availability Conditions and resolves input readiness against one explicit Runtime snapshot. It exposes the concrete input plan without moving material, creating a Job or deciding lifecycle policy. Production, Reactions and Merge import that operation directly.

Immediate consumers resolve and apply Outcomes directly against one pinned snapshot. A blocked Outcome discards the complete unpublished candidate. Outcome execution owns no timer, Job or lifecycle policy.

Production material inputs use its buffers and delivery lifecycle. Immediate Reaction/Merge material inputs instead read eligible direct Board instances, consuming the selected cohort or checking Reserve presence in the same immediate attempt. Counter inputs require an exact payment from one eligible instance. [resolveLineInputsFx](../production-input/fx/resolveLineInputsFx.ts) plans every input against one snapshot, sharing only call-local budgets. Item Interval and Lifetime accept input-free definitions; Item admission rejects either input type at the exact consumer reference. Space timer consumers instead use the same immediate world-input plan/payment path as Reactions. Merge passes its earlier branch's complete input plan into later readiness: no double claims or cross-branch backtracking. [selectImmediateLineFx](fx/selectImmediateLineFx.ts) shares candidate readiness/weighted selection; [applyImmediateLineInputsFx](../production-input/fx/applyImmediateLineInputsFx.ts) pays all selected Counter plans before consuming Materials. Counter changes may also be explicit saturating Outcomes; those never establish payment semantics. Input buffers, outbound delivery targets, Jobs and queued requests remain Production-only even when a Reaction references the same definition.

## Temporal and transaction boundaries

Enqueue accepts intent only, checking Counter affordability without spending or reserving it. Queue admission may stage partial delivery and seals the first complete material cohort. New supply cannot expand a sealed cohort. Start validates current availability and concrete readiness, then commits inputs and work atomically. Exact Counter payments precede Material consumption, whose ownership cleanup may destroy a payer. Counter costs are never refunded or rechecked after start, and a blocked completion never charges twice. No payer identity becomes a persisted Job dependency.

Production captures its effective duration at start. Later availability and owned-material validity control progress; continuation does not recheck new-start supply. Commit and hydration require every active Job's complete paid cohort, including input quantities and consume/reserve scope. Ready completion retains earned output and current physical origin.

Tick advances existing deliveries, freezes and advances active Jobs, settles their ready outputs, then applies timer attempts. One queue pass follows those results, independently of timers. World time earns its quantum before deliveries; Reaction settlement follows Atmosphere-transition advancement and precedes final Counter settlement. Time Outcomes assign within the normal ordered draft, so later operations see the result while each operation retains its pinned Conditions. A start or useful delivery claims its owner for the queue pass. Newly admitted timed work first earns time next step; zero-duration work settles its complete Outcome attempt at admission. Expected output blocks retain a ready Job. No consumer defers its admitted Outcomes to another Tick.

At each Interval pulse, its caller evaluates the candidates, chooses one eligible definition and applies Outcomes in one transaction. An unavailable Line or a blocked Outcome skips that pulse with no input mutation, pending request or retry queue. The saved pulse sequence supplies deterministic randomness; a later pulse is a new attempt. Interval adds no Job or work timer.

Lifetime composes the same operations on its positive-to-zero transition, exactly once. Unavailable or blocked timer attempts consume the event without partial changes or a hidden retry. Zero alone neither removes the Item nor closes another capability. Only an explicit owner-changing Outcome removes, stacks or restores it. Production completion and cancellation settle only their own work and material ownership.

An armed Item Reaction opens one waiting activation while its Condition is true. Eligible requirements and inputs filter its weighted Line pool. Success or `noop` completes that activation; missing candidates or blocked Outcomes leave it waiting, without publishing a partial attempt. A waiting activation tries at most once per fixed step and reuses its activation seed. False cancels/rearms it; after completion a still-true Condition does not run it again. Newly opened activations may cascade within the same Tick under the Reaction owner's finite work bound. Activation state and sequence belong to the exact live Item and Reaction UID, independently of Production work.

Outcome resolution precedes application for the entire selected set, preserving seeded draw order. [applyOutcomeFx](../outcome/fx/applyOutcomeFx.ts) owns one resolved-variant dispatch. One outermost Outcome table shares the bounded cascade allowance across its rolls and all nested Move/positioned-Item interactions. Rejection or interruption discards that allowance with the unpublished attempt; another independent attempt starts fresh. `success` and `noop` both settle accepted work. `block` exposes no candidate Runtime/effects; the caller rolls back the whole owning transition. Placement, missing destination, rejected output merge and stack-depth exhaustion are expected blocks. Invalid definitions, missing required context and unexpected defects retain their error channel.

Lifecycle decisions remain with callers. Production can wait, Interval can skip a pulse, and a consumer can diagnose an invalid context. Outcome owns none of those policies. Explicit Remove, Stack/Restore, cancellation and independent owners retain their own transaction boundaries. Immediate consumers do not implement their own identity cleanup or return policy.

Drop Item creates fresh identities; Drop Self relocates one existing identity via the same canonical placement policy. [resolveDropPlacementFx](../outcome/fx/resolveDropPlacementFx.ts) owns explicit destination admission, and [replaceOutcomeSelfFx](../outcome/fx/replaceOutcomeSelfFx.ts) owns narrow identity-preserving replacement. These are ordinary Outcomes; Merge owns only participant admission, branch ordering and atomicity.

Atmosphere Outcomes capture `origin.space` during resolution, independently of the placement anchor. Application reuses [`transitionAtmosphereRuntimeFx`](../atmosphere/fx/transitionAtmosphereRuntimeFx.ts) inside the unpublished draft; the public standalone command is never nested inside a commit. Item reset tails keep the stable room identity; Space generation guards stop retired consumers and missing-instance guards skip destroyed rooms. The uniform one-game-minute front supports free retargeting and same-target no-op without changing Condition snapshots or Tick phase order.

## Changing this island

Follow schema changes to Item/Config admission, generated project schemas, Studio/MCP writes, Graph and authored projects. Follow execution identity changes to Runtime, State, ownership cleanup, events, diagnostics, delivery, Game controls and Board commands. Timer changes cross Tick and storage; Outcome changes cross Merge/placement/Stack transactions and RNG ordering.

Media conversion, hosted acquisition, save transport and Pixi geometry are normally unaffected unless their explicit serialized/event contract changes. The current separation changes persisted fields, so current-format saves and runtime diagnostics are deliberately updated together; no compatibility reader is provided.

## Space consumers

Space definitions compose the same Line/Condition/reference/schedule contracts. [`advanceSpaceSchedulesFx`](../space/fx/advanceSpaceSchedulesFx.ts) advances exact step-start instance generations after Item timers; [`settleReactionsFx`](../reaction/fx/settleReactionsFx.ts) observes both subject kinds in one bounded wave settlement. [`attemptImmediateLineFx`](fx/attemptImmediateLineFx.ts) requires exactly a real Item subject or an exact Space execution identity, independently of local authored definitions and origin. It validates the current Space generation before payments, then reuses immediate input planning/payment and Outcome settlement without buffers, deliveries or Jobs. The prepared Outcome rolls retain that generation so reset retires the remaining old table tail. [GAME.MD](../../wiki/_internal/engine/game.md#space-line-consumers) owns origin, supported operations, nested atomicity and lifecycle semantics.
