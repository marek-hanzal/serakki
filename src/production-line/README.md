# Production map

This README maps the peer `production-*` roots. It lives beside Production Line because a Line is the authored unit that connects rules, inputs, timing and outputs; `production-line` is not an umbrella owner and the other roots do not sit below it.

[`GAME.MD`](../../GAME.MD) owns production semantics. [`src/game-runtime/README.md`](../game-runtime/README.md) explains the canonical transaction and Tick lifecycle around these operations.

Each authored Line has an immutable generated `uid`, unique across the project. Runtime owners retain their separate instance IDs; jobs, queue intents, input locations, deliveries and Default/Interval selections reference `lineUid`. Copying an authored line assigns a new UID; editing or reordering preserves it.

## Owners

| Domain | Owns | Public entrypoints |
| --- | --- | --- |
| `production-condition` | Existing Lifetime conditions and ordered conjunctions against the caller's pinned Runtime | [`whenFx.ts`](../production-condition/fx/whenFx.ts), [`evaluateConditionsFx.ts`](../production-condition/fx/evaluateConditionsFx.ts) |
| `outcome` | Typed Outcome schemas with shared Condition pairs; deterministic resolution and ordered application | [`resolveOutcomeTableFx.ts`](../outcome/fx/resolveOutcomeTableFx.ts) |
| `production-action` | Immediate action admission, action inputs and unit settlement | [`resolveActionRuleFx.ts`](../production-action/fx/resolveActionRuleFx.ts), [`settleActionUnitsFx.ts`](../production-action/fx/settleActionUnitsFx.ts) |
| `production-input` | Material resolution, buffers, autofill, withdrawal and storage mutation | [`resolveInputRunFx.ts`](../production-input/fx/resolveInputRunFx.ts), [`applyInputRunPlanFx.ts`](../production-input/fx/applyInputRunPlanFx.ts) |
| `production-line` | Line definitions, explicit Condition pairs, reads and one pinned-snapshot run plan | [`fx/resolveLineRunFx.ts`](fx/resolveLineRunFx.ts) |
| `production-job` | Queue admission, reservation, start, completion and cancellation cleanup | [`../production-job/fx/enqueueLineFx.ts`](../production-job/fx/enqueueLineFx.ts), [`../production-job/fx/attemptQueuedLineStartFx.ts`](../production-job/fx/attemptQueuedLineStartFx.ts), [`../production-job/fx/attemptJobCompletionFx.ts`](../production-job/fx/attemptJobCompletionFx.ts) |
| `production-delivery` | Single-item delivery, travel, reconciliation and input settlement | [`advanceDeliveriesRuntimeFx.ts`](../production-delivery/fx/advanceDeliveriesRuntimeFx.ts), [`settleItemDeliveryRuntimeFx.ts`](../production-delivery/fx/settleItemDeliveryRuntimeFx.ts) |
| `production-authoring` | Shared controlled Studio fields for Line/Input/Rule/Outcome values | [`LineFields.tsx`](../production-authoring/ui/LineFields.tsx) |

Studio controls carry incomplete conditions, rolls and outcomes through [`ProductionDraft`](../production-authoring/type/ProductionDraft.ts), derived from the canonical variants. The mounted Item form retains these values; [`FormSchema`](../item-authoring/schema/FormSchema.ts) grants the canonical non-empty guarantees only after complete validation. No second persisted schema or draft store is introduced.

Gameplay consumers import these exact owners directly. Do not add a `production` barrel, coordinator, adapter or directory just to make the island look hierarchical.

## Dependency shape

The production domain graph contains real behavior cycles even though the concrete module graph remains acyclic.

| Crossing | Outbound behavior | Return behavior | Interpretation |
| --- | --- | --- | --- |
| `game-runtime ↔ production-line` | Runtime validation checks selected lines | Line reads and commands use the Runtime capability | Real aggregate integration |
| `game-runtime ↔ production-input` | Runtime validation and Item removal release input state | Input plans read and mutate Runtime items | Real aggregate integration |
| `game-runtime ↔ production-job` | Runtime validation and identity cleanup inspect jobs/reservations | Queue/start/completion use atomic Runtime mutation | Real aggregate integration |
| `game-runtime ↔ production-delivery` | Runtime validation and identity cleanup reconcile deliveries | Delivery advance/settlement reads and revises Runtime | Real aggregate integration |
| `production-input ↔ production-line` | Input resolution reads line policy | Line run planning resolves inputs | One planning boundary split by semantic owner |
| `production-input ↔ production-delivery` | Autofill plans and cleanup use delivery operations | Delivery admission and settlement use input eligibility/storage | One delivery boundary split by semantic owner |

Schema composition adds further non-behavioral back edges:

- Item Definition embeds Line, Outcome and schedule contracts. Navigation is a Space outcome on an ordinary line; input and rule admission have one shared lifecycle.
- Runtime schemas embed Job, default-line, input and delivery state; production operations consume Runtime values.
- Production errors and schemas reuse exact Game Value identity, quantity and time contracts.

Do not call one side globally upstream or downstream. State the exact layer: for example, “Runtime schema composes Job schema” or “Job completion calls Runtime mutation.”

## Execution flow

```text
enqueueLineFx
→ resolve owner + line + rules + non-material requirements
→ validate units and queue capacity
→ append intent only

Tick: persisted global queue order, earliest actionable request per idle owner
→ skip blocked requests without changing state or intent order
→ recheck rules, non-material requirements and units
→ admit useful Delivery, permitting partial staging while minima remain unavailable
→ seal the first complete selection with materialSelected; Input/Delivery retain its identities
→ retry readiness from fresh Runtime facts without collecting new material
→ resolveLineRunFx from one pinned snapshot
→ commit inputs + spend units
→ start one Job atomically
→ a successful start settlement, including a terminal depletion reset, or scheduled delivery handles this owner for the queue pass

Tick: ready Job in stable ID order
→ remove Job and consumed roots from one candidate
→ place line/depletion outputs
→ release stored inputs
→ relocate reserved material
→ commit all or nothing

Tick: ready expired material after completion settlement
→ remove the expired identity, its Job and remaining consumed roots
→ settle a depleted owner and return stored inputs and reservations
→ place expiry output from the physical owner origin with consumed material removed
→ retry idle owners' queued requests in global intent order
→ commit all or nothing

clear pending owner queue
→ preserve active Job and its consumed/reserved material
→ return stored roots for the cleared request lines
→ reverse their outbound deliveries
→ commit all or nothing
```

Autofill sources always belong to the producer’s board space. Authored reach still filters sources within that board; unit payments have the same home-space boundary. Inputs use Board-only `QuerySchema`. Rules use `ConditionQuerySchema`: Board distances retain their origin, while `spaces` observes every query-visible identity across all Spaces, including live Inventories and ordinary held material, against the same pinned Runtime. Sleeping forms and their held production contents are hidden. The query-free `in-stack` condition instead uses the exact subject and includes enclosing Inventory ownership. All outbound deliveries are admitted by the same autofill planner.

[`planLineInputAutofillFx`](../production-input/fx/planLineInputAutofillFx.ts) also returns raw source and incoming-claim counts for each planned material slot. Item Detail reuses those counts only within the same Runtime read; whole-line allocation, usable supply, expired capacity, stored material clocks and unit readiness retain their separate policies. These counts are neither persisted nor reused across Runtime snapshots.

A queued request spends no time or Units and creates no job reservation. Its optional `materialSelected` phase seals the cohort already held by Input/Delivery. Targeted Autofill and later requests of that same owner/line cannot expand or consume it. A selected cohort that loses its minimum remains blocked until cancellation/requeue. Input filling never starts work. Renderer delivery contact never admits material or settles a job.

[`reconcileOutboundDeliveriesRuntimeFx`](../production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx.ts) allocates outbound claims in Runtime order against physical stored roots, including expired material awaiting terminal settlement. A single outbound delivery uses ordinary reads; repeated outbound work shares call-local owner, stored-slot and active-line lookups. Returns preserve revision order and leave those structural facts unchanged; no lookup survives the call. Each delivery contact still reconciles its own current settlement draft before the next contact.

Interval owners filter `clock-interval` lines by rules, draw by generic line `weight`, and enqueue only when inputs are available in the line or on the Board. Lifetime expiry and Units depletion both signal `item-terminal`, which draws one eligible `item-termination` line whose authored `terminationCause` matches the runtime cause, using the same generic weighted selector. On Board it enqueues an ordinary Job with the captured cause, normal inputs, runtime and output settlement; an internally held item settles the selected outcome immediately because it cannot run a Board Job. `item-schedule` owns time and phase, `item-terminal` owns terminal cause and shared mode, `line-trigger` owns weighted selection, and Production owns queue and Job lifecycle. Other item removals discard termination work without running it.

[`enqueueLineRuntimeFx.ts`](../production-job/fx/enqueueLineRuntimeFx.ts) requires the initiating command's expected trigger: player commands use `manual`, Interval pulses use `clock-interval`, and item termination uses `item-termination`. [`isLineAdmissionOpenFn.ts`](fn/isLineAdmissionOpenFn.ts) owns the live owner-state boundary for accepted intent. [`readJobOwnerExitFn.ts`](../item-terminal/fn/readJobOwnerExitFn.ts) resolves owner removal when terminal work or a self-depleting job completes. Job settlement consumes that decision without selecting Interval lines or interpreting timer mode.

## Important invariants

- Queue intent order stays persisted; each pass chooses the earliest request per idle Board owner that can settle a start or schedule useful delivery. A terminal Job may remove its owner at completion. Blocked probes leave Runtime, events and gameplay randomness unchanged.
- A skipped request keeps its identity, line and valid stored inputs, regaining priority when actionable. Existing in-flight delivery alone does not claim priority in a later pass.
- One owner may progress at most once per queue pass. Adopting already incoming deliveries also establishes one selected cohort. Completion and expiry can trigger separate passes in the same fixed step; queue dispatch never preempts active Jobs. Explicit forced owner removal can abort active Jobs.
- The engine can cancel an exact active job through [`cancelItemJobFx`](../production-job/fx/cancelItemJobFx.ts). Shared [`abortJobRuntimeFx`](../production-job/fx/abortJobRuntimeFx.ts) consumes committed material, returns reservations, and settles owner depletion atomically. Stale job IDs never cancel a replacement. The operation returns a boolean from the committed transaction, so callers distinguish actual cancellation from a stale or foreign no-op without a separate runtime pre-read.
- Clearing pending work returns its unused line-input material without cancelling active work. An optional line UID restricts clearing to that line. An exact request ID cancels only that pending request; stale IDs are no-ops. Shared line buffers and deliveries stay while another request for that line remains.
- Start re-resolves all live facts and atomically applies input ownership, unit spending, reservation and Job creation.
- Every Line requires four Condition UIDs. [`evaluateConditionGateFx`](../condition/fx/evaluateConditionGateFx.ts) evaluates each permission/veto pair against one pinned Runtime through [`evaluateConditionFx`](../condition/fx/evaluateConditionFx.ts). Optional unique `influences` bind named changes to its base duration. [`resolveInfluencedDurationFx`](../influence/fx/resolveInfluencedDurationFx.ts) evaluates their Conditions against the same Runtime and owner context, scales the base by active multipliers in binding order, then adds signed adjustments, rounds up once and clamps at zero. Invalid results block new admission before spending; accepted pending intent waits. The Job captures this effective duration at start; its captured time and Stop/Clear controls do not depend on future Influence changes.
- Every Outcome set and selected Outcome has an explicit enable/disable Condition pair. Set gates filter weighted alternatives; selected-leaf gates run after the roll succeeds, never replacing or rerolling a rejected result. Both stages share the caller's pinned Runtime and captured origin. Nested Merge context validation uses its own pre-effect input; query identities, in-stack, time and local light sources remain pinned. Lifetime's own inline rules remain independent.
- Completion failure preserves the pre-completion state for retry and does not block independent owners.
- Randomness is derived from stable canonical identities and explicit algorithm versions, never wall time or Tick.
- Job, delivery and item-schedule advancement order belongs to Game Tick, not to any production root.

[`createLineAdmissionSnapshotFx`](fx/createLineAdmissionSnapshotFx.ts) supplies optional structural reads for one immutable Runtime projection. Its owner/line, outbound-claim and expired-input indexes are lazy and reject a different Runtime identity before use. It caches no rules, input plans, unit budgets or admission decisions. Canonical run/start and enqueue-condition operations consume it directly; ordinary standalone calls build no index. Missing owner → off-Board owner → missing line rejection order and first occurrence identity remain shared with the ordinary reader. Expired buffered roots and outbound claims block a start; missing concrete material may still admit queue intent. The instant-head badge keeps its separate existing policy.

[`resolveActionUnitsInputFx`](../production-action/fx/resolveActionUnitsInputFx.ts) queries and orders home-Board targets before checking unit readiness, including for self payment. It passes the selected payer directly to [`resolveActionUnitFn`](../production-action/fn/resolveActionUnitFn.ts), which owns the shared cumulative-budget and queued-depletion rules. [`resolveActionUnitFx`](../production-action/fx/resolveActionUnitFx.ts) retains optional-cost guards and typed ID lookup for callers without an already selected payer; neither path retains a lookup or readiness result beyond its pinned run.

[`applyInputMaterialReserveRunPlanFx`](../production-input/fx/applyInputMaterialReserveRunPlanFx.ts) reserves allocations sequentially in one copied item array, with call-local positions for selected plan identities. Each allocation validates the current first occurrence through [`assertInputRunItemFx`](../production-input/fx/assertInputRunItemFx.ts), awaits its revision, then replaces all matching positions; a repeated allocation sees its prior reservation. The separate [`readInputRunItemFx`](../production-input/fx/readInputRunItemFx.ts) retains typed missing-item lookup before the shared slot validation. Original items and passive state stay unchanged; transaction validation and publication remain with their existing owners.

## Changing this island?

Likely affected:

- Runtime validation and exact Item ownership.
- Tick queue/start/completion/delivery order.
- Item Detail Line projections and production commands.
- Graph relationship facts, operation metadata and query projections when authored inputs or outputs change.
- Config validation and Production Authoring when a schema changes.
- Focused tests under the exact `test/production-*` owner plus Game Tick or Runtime when transaction shape changes.

Usually not affected:

- Game Session acquisition, installed-package lifecycle or save transport when Runtime/State shape is unchanged.
- Electron Studio filesystem transactions and Version object storage.
- Pixi geometry, animation or pointer policy when committed event/projection shape is unchanged.

Changes to persisted Job/Input/Delivery schemas, Game Events or Item placement cross those defaults and require following the exact consumers.

Item termination kill-switch cancels earlier owner intent and active work without refunding consumed inputs or emitting their line outputs. A selected termination line then runs as an ordinary Job. Its completion removes the owner and discards output or returned input that cannot fit; loose-kill keeps a blocked completion ready for retry. Successful completions at the terminal boundary still win.

[`selectTriggeredLineFx.ts`](../line-trigger/fx/selectTriggeredLineFx.ts) evaluates only the enable/disable Condition pair before generic weighted selection. Live Job availability uses the same pair. The complete Line run projection evaluates show/hide and assigned duration Influences too, but visibility controls presentation only; it does not affect trigger selection or Job continuation. A Job retains its captured effective duration without reevaluating Influence Conditions. [`advanceItemSchedulesFx.ts`](../item-schedule/fx/advanceItemSchedulesFx.ts) owns the interval pulse cursor and one ordinary admission attempt. [`attemptTerminalItemFx.ts`](../item-terminal/fx/attemptTerminalItemFx.ts) owns the terminal choice and dispatch. Neither path changes Default selection or accepted request identity.

[`resolveJobsStepRunnableFx`](../production-job/fx/resolveJobsStepRunnableFx.ts) shares call-local owner and expired-material lookups for Tick's frozen runnable batch, after initial queue dispatch and delivery advancement. Board actor projection shares the same structural policy through one lazy [`createJobRunnableSnapshotFx`](../production-job/fx/createJobRunnableSnapshotFx.ts) context, which rejects a different Runtime identity before use. Both paths evaluate live enable/disable conditions against the complete pinned Runtime; standalone active-job status retains ordinary reads. Tick skips ready jobs, while active status still classifies them as AwaitingOutput or Paused. Completion, schedule, expiry and redispatch read their evolving drafts independently. Expired held material blocks runnable work; depleted held material additionally blocks completion through Tick's separate ready-material policy.

[`readLineRuleBlockersFn`](fn/readLineRuleBlockersFn.ts) explains canonical availability using the selected Condition UID, RuleSet UID and anonymous Rule index, including when no hint is authored. [`readJobRunBlockersFx`](../production-job/fx/readJobRunBlockersFx.ts) exposes the same live-rule and expired-material continuation blockers used by ordinary runnable checks; it never rechecks spent Units or new-start supply. [`resolveLineStartFx`](../production-job/fx/resolveLineStartFx.ts) also exposes pending-delivery and expired-buffer facts from its pinned admission read. Studio Board projects these operations through `BoardLineStatusSchema`; these diagnostic fields do not change Runtime, persisted schemas or transaction policy.

Sleeping stack forms retain accepted queue/cohort state and active Jobs, but dispatch, runnable work, ready completion and own schedules all exclude that exact root. Already admitted deliveries still settle to its exact input; materials age and can abort its paused Job from its current physical ancestry. Inventory interiors remain ordinary live producers. Terminal settlement resolves its output against the caller's snapshot, retains an exact owner needed by Stack/Restore until the operation runs, and never lets outgoing cleanup destroy the restored predecessor.
