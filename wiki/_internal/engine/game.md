# Serakki gameplay contract

This document owns the gameplay rules the engine executes.

- [`game-config` README](../../../@game/src/game-config/README.md) owns authoring syntax and the project format.
- Zod schemas under `@game/src/<domain>/schema` own field shapes and bounds.
- [`@engine/README.md`](../../../@engine/README.md) owns engine internals; [`architecture.md`](../engineering/architecture.md) owns execution and lifecycle.
- [`presentation.md`](presentation.md) owns player-facing presentation and application behavior.
- Source and focused tests prove the current implementation.

## Contents

- [World and item locations](#world-and-item-locations)
  - [Space instances](#space-instances)
  - [Board cells](#board-cells)
  - [Board mask](#board-mask)
  - [Space reset](#space-reset)
  - [Queries and reach](#queries-and-reach)
  - [In Space and Pattern Rules](#in-space-and-pattern-rules)
- [Production starts and paid work](#production-starts-and-paid-work)
  - [Lines](#lines)
  - [Start](#start)
  - [Completion](#completion)
  - [Cancellation](#cancellation)
  - [Waiting and orders](#waiting-and-orders)
  - [Player commands and Item triggers](#player-commands-and-item-triggers)
- [Space outcomes](#space-outcomes)
  - [Atmosphere selection](#atmosphere-selection)
  - [Navigation and Previous Space](#navigation-and-previous-space)
  - [Item-owned Inventory spaces](#item-owned-inventory-spaces)
  - [Inventory destruction and forced return](#inventory-destruction-and-forced-return)
  - [Space definitions](#space-definitions)
- [Counters](#counters)
- [Tick, jobs, and Item intervals](#tick-jobs-and-item-intervals)
  - [Fixed steps and cadence](#fixed-steps-and-cadence)
  - [Step phases](#step-phases)
  - [Identities and order](#identities-and-order)
  - [World time](#world-time)
  - [Atmosphere state and phase Rule](#atmosphere-state-and-phase-rule)
  - [Time outcome](#time-outcome)
  - [Jobs](#jobs)
  - [Conditions](#conditions)
  - [Item intervals](#item-intervals)
- [Scheduled Outcomes](#scheduled-outcomes)
  - [Explicit Item removal](#explicit-item-removal)
- [Material ownership](#material-ownership)
  - [Reusable tools](#reusable-tools)
- [Outcomes and randomness](#outcomes-and-randomness)
  - [Result plans and rolls](#result-plans-and-rolls)
  - [Order](#order)
  - [Ordered application and Move](#ordered-application-and-move)
  - [Identity holds](#identity-holds)
  - [Move routing](#move-routing)
  - [Gameplay randomness](#gameplay-randomness)
  - [Playlist selection](#playlist-selection)
- [Placement and interactions](#placement-and-interactions)
  - [Placement policy](#placement-policy)
  - [Drop subjects and destinations](#drop-subjects-and-destinations)
  - [Apply / Receive](#apply--receive)
  - [Replace and retired Self](#replace-and-retired-self)
- [Committed facts](#committed-facts)
- [Cheats and Speed up](#cheats-and-speed-up)
- [State and hydration](#state-and-hydration)

## World and item locations

### Space instances

- A Space definition owns an immutable UID, title, enclosing dimensions, authored Board mask, initial Board content and required Atmosphere.
- Definitions have no global/local/Inventory mode. The consuming operation selects either the shared global instance of the definition or the instance owned by one exact runtime Item identity and that definition UID.
- Gameplay logic belongs to Items; actions use their actual Item and physical origin.
- Runtime instance IDs are positive exact session integers.
- Runtime and saves keep one canonical `spaces[]` registry of `{ id, ownerId, creatingDef, activeDef }` rows; `ownerId: 0` denotes a global room.
- [`WorldRead::find_address`](../../../@engine/src/world/service/world.cpp) looks up the exact owner and creating-definition pair.
- Reset preserves that pair and the instance ID while replacing `activeDef`.
- Geometry comes from the active definition in the loaded configuration.
- `currentSpace` selects presentation only.
- New-game start initializes `start.initialSpaceUids` in order against one evolving candidate Runtime and selects `start.currentSpaceUid`. Those global instances simulate from startup, before the player visits them.
- Entry, transport and placement initialize a valid global destination on first admitted use, inside that operation's unpublished draft. Inventory creation is lazy too.
- Initialization completes before entry or transport; a failure publishes none of the candidate.
- Ordinary re-entry never reapplies initial content.
- An initialized instance with no Items is valid. An undefined instance has no fallback dimensions or Atmosphere.

### Board cells

- A Board cell is `instance + x + y`. Equal coordinates in different instances never interact.
- Every living Item occupies exactly one Board cell, written in Runtime, State and event/wire values as `{ space, position: { x, y } }`.
- `space` is the exact instance ID, including for Item-owned Inventories.
- Ordinary placement into an occupied destination rejects atomically.
- Every runtime Item is one instance. Each start entry creates one identity in its exact cell; authored input and outcome quantities count separate instances.
- Schedules and Production ownership stay attached to the identity.
- Invariant: there is no input storage, delivery, reserved material or off-Board ownership location.

### Board mask

- `mask` lists disabled zero-based cells; `[]` is the full width × height rectangle.
- Width and height keep the enclosing coordinate system and camera bounds.
- Disabled cells, including internal holes, are absent gameplay surface.
- At least one usable cell is required. Mask coordinates are distinct and inside the dimensions. Initial Items occupy usable cells.
- Placement, movement, swaps, spawn searches and capacity all use the same instance-aware geometry.
- Global and Item-owned instances share the active definition's shape and keep independent occupancy and work.
- Nearest searches may start outside the usable shape; only enabled cells are candidates.
- Random origins are selected from enabled cells in row-major order.
- Capacity failures keep ordinary atomic rollback and blocked-work retry.
- Mask rendering belongs to [presentation.md](presentation.md#board-rendering).

### Space reset

- An explicit Space reset replaces exactly one instance, atomically.
- Its Items, Jobs, selected Lines and schedules are discarded without refunds, completion Outcomes or timer outputs.
- Fresh Item identities are created from the selected Space definition. Initialization reuses the same concrete Board operations; ordinary navigation is never destructive.
- Rooms owned by discarded identities are destroyed recursively.
- Reset preserves the target instance's stable identity and Inventory binding; its active definition may change.
- A viewed instance that survives the commit stays viewed; this is not evacuation. Returning through the original portal reaches the rebuilt room. The rebuild notice belongs to [presentation.md](presentation.md#space-change-notices).
- Other surviving instances keep their exact state.
- Reset clears the target's Atmosphere override.
- A committed reset publishes its instance and active definition UID.
- A `space-reset` Outcome chooses the rebuilding `spaceUid` and an optional global `targetSpaceUid`.
- Omitted `targetSpaceUid` targets the captured Outcome origin instance, independently of the viewed room.
- A named target must already have an initialized global row. A missing row rejects the attempt; reset never creates the row or issues its identity.
- Outcomes keep authored order: a later reset discards earlier outputs in that instance; later outputs use the resulting Board.
- Cleanup obligations of destroyed identities are dropped, never resurrected.

### Queries and reach

- Queries select one exact Item definition or one authored Group UID from the project catalogue.
- Group membership belongs only to Item definitions and applies to each runtime instance; it adds no runtime state.
- A catalogue Group with no members is valid and matches nothing. Removing the last member keeps the Group identity.
- Matching a Group changes no physical visibility, sleep, reach or material-eligibility rule.
- Each live identity is counted once.
- Separate Condition facts may have separate witnesses; two Group queries do not require a shared matching instance.
- Output and replacement definitions are always exact Item references.
- Board-relative queries and interaction admission stay in their exact origin instance.
- Item Outcomes may place into another global Space while rules keep the captured origin. Items have no authored storage scope.
- Queries have one `distance`:
  - `any` matches every cell in the origin's Board, including the origin.
  - `self` matches the origin.
  - `close` matches distance one.
  - `near-close` matches one or two.
  - `near` matches exactly two.
  - `far` matches every positive distance in the origin's Board, excluding the origin.
  - `spaces` is rule-only and matches every live identity across all Spaces, including Item-owned Inventories and the origin itself.
- Board distance is Chebyshev: a diagonal costs one.
- Query callers supply a Board origin. Board distances stay in that Space; `spaces` observes the complete pinned Runtime.
- Rule conditions count each matching live Board identity once at its actual cell, including busy Items.
- Consumed identities and their destroyed Inventories are absent from subsequent operation snapshots; earlier pinned observations stay unchanged.
- Independent live Inventory rooms keep their own query-visible contents.
- `spaces` cannot be evaded by moving a live Item to another Space or Inventory.
- Time and Atmosphere Rules in [reusable logic](../../../@game/src/game-config/README.md#reusable-logic) drive Line availability and visibility through named Conditions against one canonical Runtime snapshot; bindings to other consumers stay explicit.
- Conditions never compare numeric incident light. An active lamp requirement uses an authored lit Item/Group query with explicit reach.

### In Space and Pattern Rules

- **In Space** matches the active definition UID of the operation's captured Board origin instance.
  - Every global or Item-bound instance using that definition matches, regardless of the viewed room.
  - It needs no Self Item; authoring belongs to Item-owned Conditions.
  - Interaction branches use their own Condition origin, not the placement anchor.
  - A supplied pre-effect `contextRuntime` owns the admitted instance mapping and geometry; other facts use the pinned Runtime.
  - Reset can change the answer while keeping the instance key.
  - Missing required context is an error.
  - Ordinary NOT and hints apply.
  - Ongoing Production whose owner moves between definitions uses normal live pause/resume, without reset, refund, extra trigger or Tick phase.
- **Pattern** checks a fixed 3×3 neighborhood centered on the supplied origin.
  - Up to eight unique signed neighbor offsets each require one selected Item/Group, any Item (`{ type: "any" }`) or no Item (`empty`).
  - Every configured requirement must hold; unconfigured cells are ignored.
  - Only actual Board occupants in the same exact instance count.
  - `empty` succeeds outside the usable Board or in a mask hole; positive requirements fail there.
  - Observations use the pinned Runtime population, including when a later context admits an origin after geometry changes.
  - Whole-Rule NOT and hints apply; there is no per-cell inversion, rotation or mirroring.
  - It reads facts when its owning Condition is evaluated and creates no watcher or Tick phase.

## Production starts and paid work

### Lines

- A Line is a Production-owned recipe with an immutable project-unique `uid`, presentation, inputs, fixed work time and a required Outcome plan.
- Production owns availability and the paid Job lifecycle. The title is presentation only.
- Studio creation and copying assign fresh UIDs; editing and reordering keep them.
- `production.lines` rows carry recipe fields, fixed `runtimeMs`, `ui`, optional Artwork and Available / Run while / Visible Conditions.
- Material inputs require an exact positive integer quantity per run; Outcome quantities are positive and finite.
- `runtimeMs` is one fixed nonnegative whole-millisecond duration. No Condition changes its speed or work budget.
- Production starts address one exact recipe UID. Jobs keep it as `productionUid`.
- A Game session uses one immutable configuration.
- Invariant: there is no runtime recipe redirection, detached Job or captured recipe copy.

### Start

- Start is immediate and all-or-nothing.
- A manual command or Order starts work only when the exact owner is idle, Available and Run while pass, and the complete disjoint material cohort is present.
- A refused start changes no Items, Counters, Jobs or gameplay randomness and keeps no future request.
- Each Item owns at most one active Job.
- Start permanently destroys the selected material roots and their Inventories and creates already-paid work atomically.
- Start copies `runtimeMs` into the Job's `durationMs` and `remainingMs`.
- Start pays and creates work without attempting its Outcomes.
- Any failure abandons the complete unpublished candidate, including destruction.
- No material identity, claim or payment journal is retained.
- Rejected starts carry the exact busy owner ID and blocking Job IDs in their typed error. This is a rejection-time diagnostic, never retained intent or saved state.
- Invariant: Runtime and State have no pending Production queue or capacity setting.

### Completion

- Every Job completes only during Tick, including zero duration.
- A zero-duration Job is immediately ready but joins only a later eligible step-start cohort.
- Tick freezes Run while for the step-start Job cohort before any completion, including Jobs at zero remaining time; a false gate pauses paid work.
- Output Conditions see the completion snapshot.
- A blocked output keeps the already-paid ready Job for later retry.
- A paid Job never pays again on completion or retry.
- Portals, Inventory entry/exit and other Production transitions use this same boundary. Every initialized Space is eligible in every fixed step, independently of presentation.
- Paused or manual simulation does not complete a Job until explicitly advanced.
- Invariant: delay is accepted for one lifecycle; there is no instant-only transition path.

### Cancellation

- Active-job cancellation acts on an exact Job of an interactive owner.
- Cancellation discards the paid Job without refunds or Line Outcome.
- Material identities were destroyed at start; completion and cancellation neither remove them again nor restore them.
- No return placement is required.
- A stale Job identity is a no-op.
- Forced owner removal discards active work through ordinary cleanup.
- After commit, cancellation is independent of whatever started the Job.

### Waiting and orders

- Waiting is authored world behavior: an Interval may try Order at each pulse; a refused attempt leaves no request.
- A physical order ticket can be a consumed material input, or can initiate work through its own Interval; accepted Order and removal of that ticket form one atomic plan.
- Multi-use orders may instead spend a meaningful Units Counter.
- Apply/Receive can change each participant's Self Counter and start the Target's Production atomically.

### Player commands and Item triggers

- `ui` chooses presentation: `"detail"` shows only Item information, `"action"` exposes the sole Production recipe, `"production"` offers explicit recipe selection.
- Action presentation or Action activation requires exactly one Production recipe; canonical admission rejects zero or multiple recipes and never chooses a fallback.
- `ui` modes never enable, disable or dispatch gameplay. Timers, Conditions and interaction keep their own owners.
- `trigger: "open"` opens the authored UI.
- `trigger: "action"` immediately attempts the sole recipe through canonical Production start. A hidden recipe, busy owner, unmet Available/Run while or incomplete inputs opens the authored UI instead.
- Modifier and middle clicks follow the same trigger. Drag, drop and interaction keep their own paths.
- Player production commands are admitted by the same engine rules regardless of presentation mode.
- Player commands capture owner identity, definition UID and exact Board cell, then recheck that semantic reference inside the original write lock.
- Counter, progress and material changes do not invalidate an otherwise unchanged owner; readiness is checked live.
- Fallback Open rechecks the same live Board owner before presentation.
- Strict tool commands keep explicit revision comparison.
- Retirement, invariant failures and defects never open a replacement or pass as ordinary rejection.
- Hiding an Action recipe keeps active work.
- Invariant: there is no authored favorite, saved selection or alternate-recipe fallback.
- Item Detail and Board presentation belong to [presentation.md](presentation.md#item-detail).

## Space outcomes

### Atmosphere selection

- An `atmosphere` Outcome selects one existing Atmosphere for the operation's captured physical-origin instance.
- The target is captured before application, independently of the viewed Space, navigation, Item replacement and the placement anchor.
- It never initializes a room or changes Config.
- Global and Item-owned instances of the same definition keep independent selections.
- Duration is 0–1440 game minutes. Zero switches immediately.
- A nonzero change uses one fixed left-to-right front with a soft edge covering half the Board width.
- Repeating the selected target is a no-op and keeps progress, even with a zero duration.
- A different selection treats the previous change as completed and starts from its target Atmosphere UID; a visible jump is allowed.
- Ordered selections apply this rule in sequence; a later failure rolls back every selection and effect.
- Source and target daily cycles keep reading the canonical clock.
- Only accepted simulation steps advance the transition; assignment advances no time, Jobs or schedules.
- `atmosphereBySpace` keeps only the override UID, `fromAtmosphereUid`, `elapsed` and `duration`, shared by engine and renderer.
- Exit/re-entry and save/load keep the target and in-flight source/progress, independently of the initiating Item.
- Reset clears the override and keeps the instance key; a later assignment from an Item roll can affect the rebuilt instance, including after active-definition replacement.
- Inventory destruction removes its selection and transition state. Later captured work skips the dead instance without recreating it; a new owner never inherits that state.
- Conditions stay pinned to their operation snapshot; later operations observe the result in their ordinary phases.
- Invariant: there are no queued fronts or captured source mixtures.

### Navigation and Previous Space

- Navigation uses `SpaceDestinationSchema`: `{ type: "space", spaceUid }`, `"previous"` or `{ type: "inventory", spaceUid }`.
- Item transport independently uses Drop Self with `DropDestinationSchema`, including an explicit Inventory owner.
- Both select from the same Space catalogue. Stable UIDs own links; titles are labels.
- A global reference always resolves the same shared instance. Inventory resolves the exact owning Item ID plus creating Space UID.
- Invariant: there are no authored numeric addresses or reserved allocation ranges.
- Navigation is an ordinary `space` Outcome.
- Portals use a sole zero-duration Action recipe with the same start, payment, rules and Tick completion as every other Line. Travel, Inventory entry and exit wait for that eligible Tick.
- Every successfully resolved Space Outcome selects its authored Space, including Outcomes from automated Production, interaction and Interval actions.
- Authored order and lifecycle settlement order decide precedence: the last successful Space Outcome wins.
- A transaction publishes only the final transition from its original Space.
- An ordinary placement failure rolls back the whole operation, including navigation.
- Item transport is authored independently as a receiver-owned interaction binding.
- Runtime and saves keep one optional `previousSpace`: the exact instance last left by committed navigation. A new game has no history.
- A command records only its final change from its original current Space.
- Each complete fixed step uses the same history boundary: elapsed replay settles history between steps under one lock and publishes the final Runtime once.
- Draft hops, same-space Outcomes and net-zero round trips within one boundary leave history unchanged.
- Rejected transactions publish none of their steps.
- Destruction clears references to deleted rooms; a deleted original current room is never recorded as previous.
- A → B → A leaves B as previous. **This is not a history stack.**
- Previous Space Outcomes resolve against settled history in the operation snapshot, with ordinary rules and rolls.
- Without history, a Previous Space Outcome resolves to no Outcome; other results settle normally and no replacement draw occurs.
- Receiver-owned transport resolves Previous before moving the incoming Item, without moving the player or updating history. Missing history rejects and rolls back the whole transport attempt, including earlier inputs and Outcomes; it never falls back to Swap.

### Item-owned Inventory spaces

- An Inventory is a Space instance owned by one exact live runtime Item: the definition owner for Outcomes, the receiver for transport.
- The first successful interaction initializes it in the unpublished draft.
- Spawning an owner creates no rooms; self-referencing definitions stay lazy.
- Navigation and receiver transport selecting the same Space UID on the same owner reuse one room without resetting it.
- Different owners or creating Space UIDs select different rows.
- The canonical Space row owns the binding; Items keep no Inventory map.
- The same definition may also have a separate global instance.
- Creation, movement, Outcomes, bindings and history commit atomically. A failed operation leaves no room or binding.
- Preserving the Item ID preserves its rooms, across Board movement and save/load.

### Inventory destruction and forced return

- Destroying the owner immediately destroys all its Inventory instances, their contents and work, recursively including nested owned rooms.
- No interior refunds, completion or timer Outcomes run.
- Captured work cannot continue after destruction; stale history or later Outcomes cannot recreate a destroyed instance.
- A timer action cannot create an Inventory after its owner died; that result is skipped.
- Outcomes anchored in a Space already destroyed by the settlement cannot recreate it.
- These rules also apply when owner removal follows Inventory creation in the same operation.
- If the viewed Space disappears, destruction immediately selects the exact existing global instance created by `start.currentSpaceUid`, the project home.
  - Surviving Previous never participates in this forced return; ordinary Previous navigation is unchanged.
  - Later explicit navigation Outcomes keep their authored precedence.
  - The engine validates home through normal Runtime admission, without assessing safety or searching alternatives. The author must keep home safe.
  - Home keeps its current active definition and contents after a reset, without initialization or substitution.
- Visiting never delays or prevents destruction, preserves lost contents or grants refunds.
- Replace removes the old owner and its rooms; the fresh successor is never an evacuation destination.
- Material changes preserve identity and produce no evacuation or rebuild notice.
- The destruction operation records the lost viewed room's active definition in transient transition facts for presentation; see [presentation.md](presentation.md#space-change-notices).
- Engine commits never wait for presentation acknowledgement.

### Space definitions

- A Space definition owns identity, title, geometry, initial Board and Atmosphere. It owns no gameplay logic.
- Initialized global and Item-owned instances keep independent contents, active definitions and Atmosphere state.
- Reset rebuilds one exact instance and keeps its key; destruction retires contents through ordinary cleanup.
- Invariant: no Space timer generation, phase or deferred executor exists.

## Counters

- The project Counter catalogue owns stable UIDs and names only.
- Each Item's Initial Counters define a new instance's starting values and fixed minimum/maximum bounds.
- Every live Board instance, including inside an Inventory, owns its actual Counter set, values and effective bounds.
- Save/load preserves the actual set and bounds; it never reapplies Initial Counters.
- An instance may carry a Counter its Item does not declare initially.
- Counter Rules and Outcomes use exact Self: the executing Item, or the actual Dragged/Target participant of an Apply/Receive branch.
- Item, Group and Any selectors all permit Counter use on that one concrete participant.
- Every referenced Counter UID must exist in the catalogue; presence on an instance is a runtime fact.
- [game-config README](../../../@game/src/game-config/README.md#item-counters) owns precision, references and authoring admission.

**Condition reads**

- Before a Condition's AND/OR/NOT tree runs, every Counter whose numeric value it reads must be present on the captured Self.
- If any is absent, the entire Condition is false, even when the read sits in an otherwise successful OR branch or under NOT.
- `has-counter` tests presence only, is always evaluable for a valid Self and needs no numeric prerequisite. `NOT Has Health` detects absence.
- A Condition that also reads Health numerically still requires Health before its tree runs.
- Missing definitions, invalid references and missing Self context are errors.

**Counter Outcomes**

- Counter Outcomes apply signed deltas to exact Self, saturating in order at that instance's effective bounds.
- A missing Counter is a successful no-op; it is not created and other Outcomes continue.
- Each operation sees the previous operation's result; Conditions keep their pinned snapshot.
- Later rejection rolls back the complete enclosing operation.
- Reaching zero has no implicit effect.
- Values change only through explicit actions. There is no implicit Counter phase, clamp sweep or bound feedback.

**Replace and Transfer**

- Replace creates a fresh identity with the selected Item's Initial Counters. No Counter transfers automatically.
- `counter-transfer` selects one catalogue Counter UID and copies its actual value and bounds from that plan's successfully replaced Self to the exact new successor.
- Replace captures the source Counters immediately before removing Self, after earlier deltas. `Counter Health -5 → Replace → Transfer Counter Health` transfers the reduced value.
- A matching target Counter is overwritten completely, with no target declaration and no clipping against target defaults.
- A missing source Counter leaves target defaults unchanged.
- Transfer without a successful preceding Replace in the same plan, or with a gone successor, is a no-op.
- An ineffective later Replace does not erase an earlier successful receipt.
- The receipt never crosses participant branches, nested plans or later pulses and never enters Runtime or saves.
- No Job, Inventory, Interval phase, interaction sequence or hold transfers.

**Start gates on Counters**

- Production inputs contain only consumed Board materials.
- To require Focus at start and spend it on completion, bind a Counter Rule such as Focus ≥ 1 to Available and add a Self Counter −1 completion Outcome.
- Available checks without reserving or spending.
- The completion delta commits with the complete output; cancellation and blocked output commit none.
- Intervals and other actions may change the value during work. A running Job does not recheck start-only Available; live Run while still controls continuation.

## Tick, jobs, and Item intervals

### Fixed steps and cadence

- Simulation advances in canonical **100 ms fixed steps**.
- Automatic playback uses a local monotonic clock in the engine worker.
- Every due wake advances at most one complete step, at normal speed and with Speed up.
- The next cadence starts at that wake. A delayed wake discards all excess real time, including its fractional remainder.
- Computation time counts toward the target cadence. Every loop iteration yields a real host event-loop turn before another wake. Under load, playback slows down.
- Pause and resume both reset cadence.
- Session-only cadence observations are not persisted.
- An attempted step is acknowledged once, even when advancement fails.
- Explicit manual budgets are independent of automatic pacing: Studio may advance up to 600,000 ms in one atomic transaction, replaying every requested step.
- A replay may include several complete steps in one serialized transaction. Only its validated final Runtime and projected facts are published; failure or interruption publishes none of its steps.
- When automatic playback pauses and resumes is application behavior; see [presentation.md](presentation.md#game-menu-and-pause).
- Invariant: no automatic catch-up, offline progression or accumulated debt after a stall, sleep or screen lock.

### Step phases

- Every initialized Space instance, global or Inventory, earns one ordinary **100 ms** quantum per fixed step, independently of the presented Board.
- Navigation changes no cadence, earns no catch-up time and grants no second quantum.
- Invariant: no background rotation, per-room clock or saved scheduling cursor.
- The step-start Job and Item cohorts are frozen before autonomous work.
- Movement cannot earn an identity time twice; new and replacement identities join the next step.
- Atmosphere transition progress covers only instances initialized at step start.
- Queries read the complete canonical Runtime; earlier settled operations are visible to later ones in the same step.
- Direct effects, nested interactions and destructive cleanup finish atomically across every affected room.
- Each step settles these phases in order over all rooms, on one shared Runtime:
  1. Advance the world clock by one quantum.
  2. Freeze active Job identities and their runnable decisions. Credit all runnable work, then complete ready Jobs in stable Job-ID order. Earlier completions may remove later Jobs but cannot retroactively change work they earned.
  3. Advance scheduled identities present at step start in stable Item-ID order. Per owner, intervals run in authored array order. A replacement schedule earns time from the next step. An earlier attempt may cancel a later one by removing or replacing its owner.
  4. Advance Atmosphere transitions by one quantum, independently of clock assignments.
  5. Settle navigation history.
- Every admitted Outcome and nested interaction finishes inside its phase's unpublished draft.
- Finite schedule cohorts and the plan-local Move allowance bound a step.
- Orders only create paid work; completion belongs to a later eligible Tick.
- Paid timed work and blocked paid output stay canonical Jobs; unavailable new Production keeps no pending state.
- Presentation never delays simulation settlement.
- Outcome Conditions of each start, completion and Interval pulse use that operation's pre-operation snapshot: earlier lifecycle results in the same Tick are visible, partial changes within the operation are not.

### Identities and order

- Project-owned definition UIDs are globally unique positive u32 integers.
- Runtime Item, Job, revision, hold and Space identities share one monotonically increasing safe-integer session cursor.
- Issuance never rewinds on a rejected write and never recycles a removed identity.
- Identity values are not a universal traversal order.
- Hydration preserves admitted Item row order; the [native World](../../../@engine/src/world/service/world.hpp) keeps it for Item traversal and contact-routing ties.
- Operations with explicit numeric identity order, including conditional Job processing, keep that rule.
- Authored arrays keep their own order.
- Locale never participates in gameplay order.

### World time

- Every Game owns one canonical `time` in Runtime and State, shared across all Spaces and Inventories.
- Unit: game minutes since midnight, `[0, 1440)`, four decimal places.
- A complete 24-hour cycle takes 64 minutes of simulation.
- Every successful 100 ms step first advances time by 0.0375 game minutes, even in an empty world; decimal rounding prevents boundary drift.
- This quantum precedes every operation that can apply an Outcome, so later explicit assignments win, including assigning the original step-start value.
- Finalization never rewrites time.
- Each replayed step follows the same order, whether published separately or grouped under one lock.
- A failed or abandoned transaction advances no time.
- New worlds initialize from the required Serapack `start.time`. Save/load restores the saved value and never reapplies the configured start.
- Config, saves and explicit time inputs round to four decimals before gameplay reads; a rounded midnight wraps to zero. [game-config README](../../../@game/src/game-config/README.md#metadata-start-and-markdown) owns the shared TS/C++ admission.
- Runtime validation rejects noncanonical candidates without repairing them.
- Pause, route departure, sleep, screen lock and Speed up follow the ordinary Tick policy.
- The `time` Rule reads the canonical clock with an authored inclusive range, which may wrap midnight.
- Invariant: no wall-clock or offline progression, separate Space clock or separately persisted time-of-day phase.

### Atmosphere state and phase Rule

- Space definitions select reusable authored Atmospheres. An instance uses its active definition's Atmosphere unless an [Atmosphere Outcome](#atmosphere-selection) overrides it.
- Runtime and saves keep only the override UID, one transition source UID and elapsed/duration game minutes; definitions stay in Config.
- Each Atmosphere samples its daily timeline at the canonical clock. Its visual rendering belongs to [presentation.md](presentation.md#atmosphere-rendering).
- The `atmosphere-phase` Rule observes the effective Atmosphere in the caller's exact origin instance, or in an already initialized named global instance.
- Without `phaseUid`, it requires only that Atmosphere, even with no daily phases.
- With `phaseUid`, it requires the last phase reached at the pinned world time: from that phase's time inclusive until the next phase exclusive, cyclically across midnight.
- A sole phase lasts all day; an empty timeline has no phase.
- Daily visual blends never interrupt phases.
- An Atmosphere change makes its target active immediately for both forms, even during a visual handoff.
- Prepared Conditions keep their original observation; the next operation sees the new target.
- Renderer interpolation and camera position never affect the observation.
- Origin/Space environment use the admitted pre-effect context when supplied; the clock stays pinned to the observation snapshot.

### Time outcome

- A `time` Outcome assigns an absolute daily value in Production, Intervals and direct interaction plans, with no cheat or developer gate.
- It changes only the shared Runtime clock. Multiple assignments run in order; the last wins.
- Assigning the current value keeps the exact Runtime and restarts no presentation.
- Later rejection rolls it back with the owning attempt.
- It earns or removes no Job work, Interval phase or accepted work and never changes playback, pause, Speed up or Atmosphere-transition elapsed state.
- Each operation resolves its gates and rolls from its pinned snapshot, so an assignment never rerolls earlier results or changes later gates in the same operation, including nested interactions.
- Later lifecycle operations see earlier assignments in their own input snapshots.
- Ordinary commands and rendering observe only the final committed Runtime.
- An assignment outside Tick commits immediately; the next step first earns its ordinary quantum.
- Cheat-only retiming atomically replaces a validated `time` without advancing Jobs, schedules or playback mode. Studio Board exposes it in its temporary-session toolbar; saved project startup settings stay unchanged.

### Jobs

- A Job persists captured `durationMs` and `remainingMs`.
- Terminal cause belongs to the Item's lifecycle, not the Job.
- Runnable Jobs decrement by one step, clamped at zero; paused Jobs do not.
- Completions settle in stable Job-ID order.
- Work admitted during a step boundary receives no retroactive time.
- Save/load and blocked-output retry keep captured work.

### Conditions

- Each Item owns named Conditions: a Rule or an ordered AND/OR tree. NOT applies to Rules and groups.
- Production `available` permits a new start only.
- Production `runWhile` must pass at start and controls ongoing pause/resume. Already paid inputs are never rechecked.
- Missing references permit their phase.
- Available and Run while use the same pinned start facts before payment. Paid Jobs keep no gate results.
- Production `visible` controls display only; absence shows the Line. Visibility never pauses admitted work.
- Weighted Outcome alternatives own optional `available` Conditions, evaluated before selection.
- Each configured Apply/Receive branch may gate the whole interaction with its participant's Self and captured physical origin; failure rejects without fallback.
- A failed Condition selects the first authored blocking Rule `hint`, skipping silent blockers. Successful Conditions expose no positive hint. A hidden Production displays no hint.
- Missing supplied references or required evaluation context are errors.

### Item intervals

- Each Item owns an optional ordered `interval[]`.
- Each entry has an immutable `uid`, `intervalMs` ≥ 100 ms and a direct Outcome plan.
- Interval UIDs belong to the project-wide numeric UID namespace; JSON record keys use canonical decimal spelling.
- Every interval is periodic. A phase ends only through an explicit Remove, Replace or Space reset.
- An exact Item identity owns `schedule[intervalUid] = { remainingMs }`.
- A fresh identity starts every interval at its full period.
- Hydration restores clocks by UID without dispatch; reordering definitions never reassigns clocks.
- Movement preserves clocks.
- Only identities present at both step boundaries earn time.
- Clocks advance while their exact owner is alive in the simulation scope. Action availability never pauses a clock.
- Missing intervals produce no saved schedule.
- Sub-step phase remainder prevents rounding drift.
- Speed up accelerates the whole simulation, including pulses and Jobs; admission keeps its normal simulation-time cadence.
- Invariant: intervals have no one-shot, repeat, enable flag or player on/off state.

## Scheduled Outcomes

- Each interval owns its period and one direct Outcome plan: an ordered Sequence, ordered Chance rolls or weighted Outcome sets.
- Its optional Available Condition reads the current operation snapshot once and gates the complete plan before selection or rolls.
- Production alone owns Lines and input payments. The interval owns no Job or payment; an Order Outcome can synchronously start ordinary paid Production.
- Each due interval consumes one pulse and advances its phase, then makes one atomic attempt against pinned facts, owned by the exact Item identity.
- Unavailable or blocked work consumes the pulse, leaves no partial changes and waits for the next period.
- A later pulse is a fresh attempt with no retained choice or retry request.
- Random draws of an expected blocked attempt stay consumed inside an otherwise accepted Tick; failure of the whole outer write restores world and random state.
- All due clocks on one owner advance before its actions run in authored order. Each attempt sees earlier attempts' draft changes.
- Remove or Replace retires the owner and stops its remaining due actions. A successor earns no time from the retired cohort.
- A Space reset destroys affected owners through ordinary cleanup.
- Success and no-op leave a surviving owner periodic. An empty Sequence is an intentional no-op and ages its phase normally.
- One-time behavior comes from authored world state: consuming a real ticket, exhausting a meaningful Counter or an explicit phase transition.
- Pure appearance changes use conditional Material without replacing identity.
- Removing or replacing a working owner discards its paid Job. A consumable whose final paid run must finish places retirement in that Production's completion Outcomes.
- Other owners observe changes at their ordinary pulses. New owners enter only a later eligible step; dependent chains may span several pulses or Ticks.
- Invariant: no global stabilization pass or saved Condition observation state.

### Explicit Item removal

- A `remove` Outcome removes the exact operation owner. A Production Line may clear its own obstacle; an Interval may use the same Outcome.
- Removal cancels the owner's active Production without refunding paid inputs and frees its cell.
- It destroys the owner's Inventory state through canonical identity cleanup.
- A missing owner is a no-op.
- No material-return capacity is required; no partial removal, output or events are published.
- Removal inside another operation is destructive cleanup and dispatches no authored timer actions.
- `remove` followed by Item Drop is two ordered Outcomes: placement uses the captured origin after the owner's cell is freed.
- Replace instead claims the exact released cell for a fresh successor; it never relocates the successor nearby.
- Unexpected failures always abort the owning transaction.
- Invariant: no timer implicitly removes an Item.

## Material ownership

- A material input is exactly `{ type: "materials", query, quantity }`.
- Its query has an Item, Group or explicit Any selector and one Board distance: `any`, `self`, `close`, `near-close`, `near` or `far`.
- Selection excludes the exact consumer identity. An Item owning running, paused or ready paid work stays eligible; consuming it aborts that Job without refund or completion Outcomes.
- Within each input, candidates sort by Chebyshev distance, then Board y, x and stable Item ID.
- Overlapping Any/Group/Item selectors allocate each identity to at most one input.
- Each input requires its exact positive quantity. Deterministic reassignment prevents a greedy allocation from stranding a satisfiable input.
- Availability alone never claims an Item.
- Another instance of the consumer's own definition and reciprocal definition relationships are valid; the compiler infers no runtime liveness from the authored graph.
- Every material input is permanently consumptive.
- Successful start destroys the complete selected cohort and all its owned Inventories with contents and work, atomically with Job creation.
- Any Job owned by a consumed Item is aborted without refund or result, including paused work and blocked ready output.
- Consumption dispatches no authored completion or timer actions.
- The Job represents already-paid work, with no live consumed cohort, retained input plan, consumption receipt or refund state.
- Failure publishes no partial payment or destruction.
- Completion, output retry and cancellation never consume or charge again.
- Surviving identities stay on their Boards with ordinary timers and query visibility.
- Consumed identities cannot age, spoil, run intervals or count in subsequent Conditions.
- Start Conditions keep the pre-start view; later operations observe consumed absence without rewriting earlier pinned gates.

### Reusable tools

- Reusable tools are ordinary query Rules in the consumer's Run while Condition, never inputs or reservations.
- A Range Rule with `min: quantity` expresses presence at its explicit distance.
- Conditions use ordinary Board populations, including busy tools; independent Rules may share a witness. One pickaxe can serve two mines at once.
- A running Production keeps evaluating live Run while: losing the tool pauses work and any matching replacement resumes it. No exact tool identity is captured.
- A tool may itself be consumed elsewhere; subsequent live Conditions change normally.
- Conditions include the origin when their distance does and do not inherit material self-exclusion. Use `far` instead of `any` when an owner-matching selector must exclude the origin.
- Several tool Conditions do not imply disjoint witnesses.

## Outcomes and randomness

- Item counts have no global per-definition cap or future-Outcome reservation.
- Authored query Conditions control availability; settlement still requires enough placement space.

### Result plans and rolls

- Every Production recipe has an explicit result plan; an empty Sequence completes without effects.
- A plan is an ordered Sequence (`type: "sequence", outcome[]`), ordered rolls (`type: "roll", roll[]`) or weighted alternatives (`type: "roll-set", sets[]`).
- Each weighted alternative and each leaf may carry its own `available` Condition UID. A direct timer may gate its whole plan with `available`.
- Missing availability passes without evaluating a Condition.
- Supplied Conditions use the caller's captured Condition origin and pinned snapshot before selection.
- The authored owner supplies local definitions; interaction supplies a distinct origin per participant.
- Exactly one eligible weighted set is selected. With no available set, nothing is emitted and no selection or quantity randomness is consumed. One available set needs no selection randomness.
- Every roll is `{ chance, outcome }` and resolves in authored order.
- `chance` is 0–1, default 1. At 1 it passes without drawing; lower values share one probability check across the whole group.
- Separate rolls are independent.
- A Sequence uses the same pinned resolution/application boundary as one certain group.
- Leaf `available` is evaluated after selection and chance; a rejected leaf is discarded without replacing the set or rerolling.
- All selected results resolve before application, with one outer transaction, exact Self, ordered effects and one Move allowance across every form.
- A nested interaction validates its captured origin and exact subject against its own pre-effect input, which may contain an Inventory or Item absent from the outer snapshot. Its queries still observe the outer pinned snapshot.
- Atmosphere identity uses the captured Space context with the pinned clock; validating context never publishes or merges the two Runtime values.
- Invariant: no nested weighted selection or repeated draw.

### Order

- Order immediately starts one exact Production recipe on one real Item instance.
- Self captures the caller's actual Item subject and namespace. Query selects one exact Item definition in Board reach from the captured physical origin.
- Candidates use the pinned population, sorted by Chebyshev distance, then Board y, x and stable Item ID.
- Application skips removed or changed-definition identities without substituting successors.
- Each candidate uses the player's canonical immediate start. The first idle candidate with passing Available and Run while and complete inputs starts and ends the search.
- Busy owners, unavailable Conditions and missing material continue to the next candidate.
- Invalid authored references and engine defects keep their error channel.
- Rejected candidates publish no identity, payment, work or facts.
- Retired Self makes Self Order a no-op.
- If nobody can start, Order blocks the whole owning attempt under the caller's normal wait/skip policy.
- Target existence, idle status and payment read the unpublished draft, including earlier sibling Outcomes and input consumption.
- Condition facts stay pinned to the outer attempt, with each target's subject and origin captured during resolution. Query candidates use the outer snapshot for their Space environment.
- A nested Self keeps its actual pre-effect context independently of the author and outer population.
- Successful start pays once and creates a Job; output waits for a later eligible Tick, including zero duration.
- Earlier Orders cannot provide outputs to later siblings in the same attempt.
- Start and the caller's other Outcomes commit together. A later sibling block rolls back the start and payment without trying another candidate or backtracking.
- Order consumes no Move allowance and cannot synchronously recurse through another Job's output.
- A later Interval pulse resolves fresh candidates from its current Runtime.
- Invariant: no request or deferred dispatch pass exists.

### Ordered application and Move

- The selected Sequence or rolls resolve completely **before any Outcome is applied**, including:
  - concrete Item quantities;
  - Move's exact Self and authored target selector;
  - named or Previous Space destinations;
  - owner and Space-definition identities for Inventory;
  - exact target instance plus rebuilding Space UID for each Space reset.
- Rolls resolve in authored order: one chance check gates its group, then that group's accepted leaves and quantity draws resolve before the next check.
- Omitted Space reset `targetSpaceUid` resolves to the captured Outcome origin.
- Inventory allocation waits until application, when the exact owner must still exist.
- The prepared result carries one origin, one placement anchor and one ordered list of resolved Outcomes. Probability groups add no separate settlement boundary.
- One application boundary applies Item placement, Move, Remove, navigation, Space reset, Order, Time, Atmosphere and Playlist in authored order inside the owning attempt.
- Independent operations and Tick phases keep their own boundaries.
- Every Outcome variant may carry one optional local available Condition.
- Last applied navigation, Time, Atmosphere or Playlist selection wins; later rejection rolls back the owning attempt.
- Application keeps live ownership from before its settlement effects, independently of the pinned Condition snapshot.
- If an Inventory created earlier in the same transaction is destroyed, later Outcomes anchored there are skipped instead of recreating its address as an ordinary Space.
- Conditions are never re-evaluated against the intermediate draft.
- Item Drop selects Item creation or Self relocation plus a placement strategy/destination.
- Move advances actual Self toward its own optional target selector; omission means Wander.
- Move's owning plan, Outcome set and the Move Outcome may each own one optional available Condition against the pinned snapshot. Routing reads the evolving draft only when that Move is reached.
- Move is available only in Production and Intervals. Apply/Receive branches exclude Move in every form, so a contact cannot synchronously start another Move.

### Identity holds

- An Item interaction may acquire a transient hold on one exact runtime identity, definition UID and Board cell, independently of the displayed Space.
- The held Item stays in its cell and blocks it.
- `itemHoldId` makes the identity unavailable for gameplay actions: material payment, Production start/cancellation/completion, both Apply/Receive participants, Swap, Move, Self Drop, Counter changes, Remove/Replace and creation of its Inventory bindings.
- Candidate searches exclude held identities from materials, Order admission and actionable Move targets/contacts. Move still routes around their occupied cells.
- A chosen mandatory action on a held identity rejects the whole attempt, including earlier siblings; it is never silently skipped.
- Direct semantic, exact and MCP commands share this admission.
- No operation waits for release under the Runtime write lock.
- Holding never changes read observation: Range (including `spaces`), Pattern, geometry, occupancy, lighting and Conditions still see the identity at its canonical location.
- The hold does not propagate to contents of its Inventories; room contents and autonomous work are not frozen.
- Job time and Interval phases continue under ordinary scope and Run while.
- Paid completion waits while its owner is held, even for empty or global-only output; no payment repeats.
- A held owner's Interval consumes each due pulse without performing its plan, including pure Counter or global effects, and never catches up on release.
- Space lifetime wins over holds: resetting the containing Board or destroying a containing Inventory through ancestor removal/consumption destroys the Item, its hold and its work normally.
- Execution validates source and captured target in one canonical write.
- Only the exact hold token may release its source before the owning drop applies; foreign or stale tokens cannot clear a successor.
- Ignored or rejected owned drops release the hold and discard attempted gameplay.
- Cancellation, route/input retirement and execution failure retire the gesture and release its token.
- Session loss, fatal error, close or disposal retire interaction ownership; a frozen or disposed world admits no further gameplay and teardown never waits for a release.
- Semantic intent tolerates passive revisions; exact tools keep revision comparison.
- Direct execution needs no gesture but cannot act on another holder's Item.
- A Worker observation that invalidates the gesture retires it; cleaning up the retired token is harmless.
- Hold bookkeeping changes neither location nor gameplay revision, has no authoring field and never enters saves.

### Move routing

- Retired exact Self makes Move a no-op.
- Every Move finds a concrete matching Item again from the live draft. Move keeps no selector, target or route in Runtime or State.
- Wander chooses uniformly among legal neighboring empty cells and occupied neighbors with a structurally matching Apply/Receive rule.
- A targeted Move runs one breadth-first search to every selector-matching identity in the exact current Space instance.
  - Eight neighbors cost one step each. A diagonal requires both orthogonal side cells to be enabled and unclaimed.
  - Active geometry, disabled cells, holes and occupants apply. Non-target occupants are obstacles.
  - Targets are endpoints, never transit cells.
  - The nearest reachable target wins, with row-major target and first-step ties.
  - An unreachable nearer match never hides a reachable farther one.
  - The matched definition may equal Self's; only the exact Self instance is excluded.
- Each invocation advances at most one cell or attempts one canonical directional Apply/Receive contact.
- No matching contact rule, no legal route or a rejected selected interaction blocks the entire attempt; no alternate destination or rule is tried.
- A target without an interaction is approached and then waited beside.
- Empty movement preserves identity and state.
- Busy participants, full transport destinations and output rejection keep ordinary interaction admission and rollback.
- A blocked Move discards every sibling Outcome and world change in the owning attempt. A paid Job stays ready without charging again; an Interval consumes its pulse.
- Targeted Move draws no randomness. Wander draws once, only when choosing among at least two steps. Dead, held and allowance-exhausted non-admissions draw nothing.
- Move shares the outer write's random stream; there are no Move tickets or private substreams.
- **Move work bound:** each resolved Production or Interval plan admits at most 128 living, unheld Move evaluations across its selected Sequence or rolls. A standalone Move is one evaluation.
- Once exhausted, further Moves in that plan do nothing; remaining Outcomes still settle in order.
- The allowance is never persisted or shared with a later plan. Rejection or interruption discards it, so retries start fresh.
- The bound is a deterministic work bound, not a wall-time timeout or a population cap.

### Gameplay randomness

- Gameplay randomness is one persisted xoshiro128** 1.1 stream: four u32 words with a nonzero combined state.
- The host seeds it once per new session; a checkpoint restores the exact words.
- Each outer canonical write owns one candidate stream shared by its nested operations.
- Complete rejection or interruption discards the candidate. An accepted write keeps all draws, including expected blocked nested attempts.
- An accepted draw-only write advances publication sequence. Operations without draws leave the stream unchanged.
- A retried interaction draws from the current committed stream, so intervening operations may change its choice.
- Audio selection and playback never alter gameplay randomness.
- Invariant: no per-Item, per-Job, interaction or interval seed derivations.

### Playlist selection

- Runtime and State own optional `currentPlaylistUid`. Omission means silence.
- Only new Runtime construction reads `music.defaultPlaylistUid`; hydration restores the saved selection exactly.
- A Playlist Outcome requires an actual playlist UID and changes the selection when its owning operation commits, independently of the requesting Item.
- The selection survives save/load until another Playlist Outcome changes it.
- Missing active playlist references reject save admission (config-side checks: [game-config README](../../../@game/src/game-config/README.md#music-and-playlists)).
- Playback belongs to [presentation.md](presentation.md#music).

## Placement and interactions

### Placement policy

One Board placement policy serves ordinary drops, Line Outcomes and existing-identity relocation:

```text
apply Board placement strategy
→ select empty locations
→ place one identity per cell
→ require the complete quantity
```

- Initial placement uses exact authored cells.
- Drop uses its captured placement anchor regardless of navigation, unless an explicit destination selects another Board.
- Conditions use the separate captured Condition origin; in an interaction it belongs to that branch's participant.
- Explicit global/Inventory/Previous destinations without coordinates start the nearest-free search at the center of the actual destination geometry.
- An occupied origin searches nearest empty cells, ranked by Manhattan distance, then Board y, x.
- Current destination geometry and the evolving draft decide capacity.
- Random chooses an enabled origin, including occupied cells, then runs the nearest-empty search separately for each identity.
- Existing-identity relocation preserves identity and frees its own cell before planning.
- Placement never navigates and never falls back to another Board. Insufficient capacity rolls back the owner; a paid Job stays ready and retries on a later eligible step.
- A positioned Item Drop uses explicit coordinates in a global Space as its anchor. Application initializes a missing destination through ordinary Space admission. Initialization and placement roll back together.
- Only Item creation with ordinary Drop supports a coordinate target.
- Spawning never selects or executes Apply/Receive. An ordinary arrival never triggers Receive; manual contact or Move may.
- The placed cohort is ordinary Items with their own Initial Counters and schedules. Fresh schedules earn time from a later eligible step.
- Placement emits ordinary spawn facts and adds no interaction event, recursive contact, Tick phase or saved target state.
- Invariant: no portal search, portal RNG or return anchor is identified by receivers, Lines, rolls or Outcomes.

### Drop subjects and destinations

- Drop and Drop Random select `subject: "item"` (spawn `itemUid` in `quantity`) or `subject: "self"` (relocate one existing identity, with no Item UID or quantity).
- Self relocation preserves Counters, schedule phase, owned rooms and work. Production and Intervals use the same operation.
- Missing or non-Board Self is a no-op; it never moves a successor or resurrects a removed identity.
- Without explicit relocation, a surviving source stays at its original cell.
- Self temporarily frees only its own cell. Capacity is required for the full spawn or the one identity.
- Destinations:
  - omitted: the placement anchor;
  - `{ type: "space", spaceUid }`: a global Board;
  - `"previous"`: settled navigation history;
  - `{ type: "parent" }`: the parent Board of the physical Inventory origin;
  - `{ type: "inventory", spaceUid, owner: "self" | "interaction-target" }`.
- `interaction-target` is available only in an interaction.
- Self cannot enter its own Inventory, so a Target Self cannot enter the receiver's Inventory either.
- Canonical admission rejects explicit invalid uses. Runtime relocation checks the resolved exact room owner, including Previous; a forbidden self-owned destination is an expected typed block.
- Commit and hydration reject a Board identity contained in its own Inventory.
- Missing history or owner, or full Self placement, is an expected typed rejection and rolls back the whole attempt.
- Item transport never navigates the player or rewrites history.
- Ordinary Item Drop may create new Items in its Self-owned Inventory.
- `parent` (Item Drop and Drop Self):
  - The physical origin must be an Item-owned Inventory.
  - On application the exact live owner's current Board and cell become the nearest-empty anchor; Random keeps random placement.
  - It exits one level, including from nested Inventories, and follows owner relocation without changing navigation or Previous.
  - A non-Inventory origin or missing owner raises `DropDestinationUnavailableError` with `missing-owner`.
  - No return history or saved origin snapshot exists.
- A full receiver Self-transport destination blocks the selected attempt. Ordinary authored output overflow also blocks.

### Apply / Receive

- Apply and Receive bind the exact Dragged Item and Target Item.
- Item `interactions` holds ordered rules with `on: "apply" | "receive"` and `selector: { type: "item", itemUid } | { type: "group", group } | { type: "any" }`.
- Apply belongs to the dragged Item and selects the target; Receive belongs to the target and selects the incoming Item.
- The first matching Apply wins before the first matching Receive. **Apply Any shadows every Receive rule.**
- A selected rejection never tries another rule, the other direction or Swap.
- With no selector match, the caller keeps its own policy: a player drop swaps; Move keeps its candidate/admission behavior.
- Production inputs never accept dragged Items.
- Each binding has an immutable local `uid` and optional `dragged` and `receiver` actions, each a direct Outcome plan (Sequence, rolls or weighted sets).
- An absent action is neutral success.
- Conditions resolve on the binding author.
- The `receiver` branch uses the target as Self; the `dragged` branch uses the incoming Item.
- Dragged Conditions use the source's captured physical location; Target Conditions use the receiver's.
- Both observe one pinned pre-interaction world, including during a gesture.
- Placement uses the separately captured pre-interaction Target location, even after target removal.
- Nested interactions keep the outer pinned queries, with an explicit pre-effect subject snapshot for the current Self Counter namespace and values.
- A branch's optional Available Condition uses the participant as Self and rejects the whole interaction when false.
- Both plans and their random choices resolve against the same pinned facts before mutation.
- The definition owner applies its branch first: Apply runs Dragged then Target; Receive runs Target then Dragged.
- Consequently, a consumed-source Apply runs Dragged Remove before Target effects, and a surviving tool's Dragged Drop Self also runs first, so nearby placements can differ from target-first authoring.
- Outcomes make every change explicitly. A valid no-op or missed Chance can settle successfully. A Counter change outside a probabilistic group applies on a miss.
- Checks, effects, placement, cleanup and publication are one transaction.
- Before each configured branch, its exact captured subject must still be a Board identity with the same definition. An earlier branch destroying or replacing it rejects the whole interaction; mandatory work is never skipped or rebound.
- A Board relocation preserves identity and stays valid.
- The direct plan creates no Job, delivery or implicit change; an Order leaf may start ordinary paid work.
- Apply and Receive admit busy participants. A Job blocks only another Production start on its owner; interactions may change its Counters, relocate it or destroy it. A surviving identity keeps its paid work.
- Successful settlement renews the surviving binding owner's revision.
- Rejected interactions carry the interaction UID, branch and either the deciding Condition result or the changed subject ID. These are rejection-time diagnostics only.

### Replace and retired Self

- Replace (`type: "replace", itemUid`) permanently removes exact Board Self through ordinary Remove cleanup, then creates a fresh identity in its exact captured cell, including same-definition replacement.
- Old work and owned rooms are discarded without refunds.
- The successor initializes its own revision, Initial Counters and schedule, without transferring sequences, rooms, hold or other state. Only an explicit Transfer Counter may copy selected Counters (see [Counters](#counters)).
- Replace needs no extra slot or material-return capacity and never moves nearby.
- Cleanup, placement, later Outcomes and facts commit atomically; a block restores the original state.
- Missing Self does nothing. Replace never triggers Apply/Receive merely by creating an identity.
- Self stays the captured original ID for the whole selected Outcome table, across rolls.
- After Replace or Remove retires it, later Self operations do nothing, including Self Order and Self-owned Inventory operations. Replace → Move/Remove/Replace cannot affect the successor.
- Query selections, active work, the other participant and independent/nested flows keep their own IDs.
- Definitions, pinned Conditions, rolls, physical origin and placement anchor stay captured; Item Drop and other Outcomes continue from those anchors.
- Invariant: no successor registry or implicit rebinding exists.

## Committed facts

- [`src/game-event`](../../../@game/src/game-event) owns strict transient facts projected from already-applied transition results.
- Event-only commits do not mutate Runtime.
- Transition subscribers observe current-plus-tail; event subscribers discard that current replay.
- Slow or failing callbacks cannot delay or roll back Runtime, Tick, save, the triggering commit or another subscriber; afterward the fatal session fail-stop applies.
- Rejected drafts publish no facts.
- Each fact keeps its physical Space at emission, before later movement, removal or ownership changes in the same replay. Owner-based facts capture it explicitly; Board-location facts carry it.
- A successful Swap emits one `item:swapped` with both identities and original locations, instead of separate placement events.
- A successful Move records `item:moved` with source and destination cells.
  - An empty-cell Move also records `item:placed`; publication keeps it only when the Item still occupies that cell at the end of the committed batch.
  - An occupied-cell Move records `item:interacted`.
- `item:interacted` reports `interactionUid`, `on` and the captured actor identities; it makes no claim that any mutation occurred.
- Replace emits the actual old removal and new birth; presentation never treats them as one surviving identity.
- An explicit Remove reports `removed` lifecycle settlement, independently of a later Drop, including in direct interaction plans.
- Material consumption is input cleanup and reports no disappearance.
- Central publication suppresses birth and removal of an identity created and retired entirely between the transaction's endpoint snapshots.
- Timer pulses have no public event.
- Invariant: gameplay truth is never reconstructed from UI or events.

## Cheats and Speed up

- Cheat permission is one global player preference ([presentation.md](presentation.md#player-settings)). The Worker receives it explicitly; engine commands and Tick enforce it.
- Enabling it permanently marks the loaded save with `cheats.everEnabled`; that receipt never grants permission.
- New and restored Games use the current global permission. A fresh Studio Board supplies its own enabled permission with default timing.
- Speed up is a per-save option, effective only while permission is ON. It uses the fixed shared `GameplaySpeedUpMultiplier`, passed by Game and Studio composition into the session and Tick.
- Tick still requests one unchanged 100 ms step, at a wall-time cadence derived from the multiplier. Excess wall time is discarded as at normal speed; the multiplier is a target under load.
- Switching Speed up advances or settles nothing by itself.
- The multiplier is not player-configurable; domain timers never read it.
- Cheat removal of an Item uses the same destructive cleanup as Remove: root work aborts, owned Inventories and their work disappear, nothing is refunded and no completion Outcomes run.
- Cheat removal validates the accepted identity, definition and Board cell under the canonical write lock, so a Counter update during transport does not defeat it. Tool removal keeps exact revision admission.
- The cheat Item picker spawns with ordinary Drop semantics at a captured Space instance and Board cell; occupied or masked anchors and off-Board centers use the nearest-free search. A full Board rejects atomically. Explicit Studio `spawn_item` coordinates use the same Drop semantics.

## State and hydration

- [`StateSchema`](../../../@game/src/game-persistence/schema/StateSchema.ts) owns the serializable State shape; [`CheckpointSchema`](../../../@game/src/game-persistence/schema/CheckpointSchema.ts) adds publication sequence, identity cursor and gameplay random state.
- State holds the canonical world state; its fields are owned by [`StateSchema`](../../../@game/src/game-persistence/schema/StateSchema.ts).
- State never holds wall-clock timestamps, wall-time Tick observations, transient events or UI state.
- Item revisions survive restore.
- Hydration strictly validates the current shape and invariants. Compatibility belongs to [`version.md`](../engineering/version.md).
- Hydration and commits require every current/previous instance and Board location to resolve an initialized instance with a valid active Space definition.
- Global instance keys also resolve their creating definition. Inventory bindings require the exact live owner and derived instance key.
- Empty initialized rooms are admitted.
- Hydration rejects occupants outside usable cells; it never relocates or deletes saved Items to fit changed geometry.
- Missing definitions, missing instances and stale ownership reject admission.
- Invariant: no numeric or undefined-room fallback exists.
- Invariant: no pending Production queue, wall-clock Job timestamp, partial Outcome or off-Board storage without an explicit new product design.
