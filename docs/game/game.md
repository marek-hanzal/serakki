# Serakki gameplay contract

The gameplay rules the engine executes, as invariants that span engine owners. [authoring.md](authoring.md) owns authoring syntax and the project format; Zod schemas own field shapes and bounds; [docs/domains/engine.md](../domains/engine.md) owns engine internals; [architecture.md](../engineering/architecture.md) owns execution and lifecycle; [presentation.md](presentation.md) owns player-facing presentation. Source and focused tests prove the current implementation.

## World and item locations

### Space instances

- A Space definition has no global/local/Inventory mode. The consuming operation selects either the shared global instance of the definition or the instance owned by one exact runtime Item identity and that definition UID.
- Runtime and saves keep one canonical `spaces[]` registry of `{ id, ownerId, creatingDef, activeDef }` rows; `ownerId: 0` denotes a global room. [`World::find_space_addr`](../../@engine/src/world/world.hpp) looks up the exact owner and creating-definition pair. Reset preserves that pair and the instance ID while replacing `activeDef`; geometry comes from the active definition in the loaded configuration.
- `currentSpace` selects presentation only.
- New-game start initializes `start.initialSpaceUids` in order against one evolving candidate and selects `start.currentSpaceUid`; those global instances simulate from startup. Entry, transport and placement initialize a valid global destination on first admitted use inside that operation's unpublished draft; Inventory creation is lazy too. A failure publishes none of the candidate.
- Ordinary re-entry never reapplies initial content. An initialized instance with no Items is valid; an undefined instance has no fallback dimensions or Atmosphere.

### Board cells and mask

- A Board cell is `instance + x + y`; equal coordinates in different instances never interact. Every living Item occupies exactly one Board cell (`{ space, position: { x, y } }`), and every runtime Item is one instance: authored quantities count separate instances.
- Ordinary placement into an occupied destination rejects atomically. Schedules and Production ownership stay attached to the identity.
- Disabled mask cells, including internal holes, are absent gameplay surface; width and height keep the enclosing coordinate system and camera bounds. Placement, movement, swaps, spawn searches and capacity all use the same instance-aware geometry. Global and Item-owned instances share the active definition's shape and keep independent occupancy and work.
- Nearest searches may start outside the usable shape; only enabled cells are candidates. Random origins are selected from enabled cells in row-major order.
- Invariant: there is no input storage, delivery, reserved material or off-Board ownership location.

### Space reset

- An explicit Space reset replaces exactly one instance atomically. Its Items, Jobs and schedules are discarded without refunds, completion Outcomes or timer outputs; fresh identities are created from the selected definition through the same concrete Board operations. Rooms owned by discarded identities are destroyed recursively.
- Reset preserves the instance's identity and Inventory binding; its active definition may change and its Atmosphere override clears. A viewed instance that survives stays viewed; other instances keep their exact state.
- A `space-reset` Outcome rebuilds from `spaceUid`. With no `targetSpaceUid`, it targets the captured Outcome origin instance. With `targetSpaceUid`, it looks up that global instance when the reset is applied. An earlier Outcome in the same attempt can initialize the target by navigating to it. If the target is still uninitialized when reset runs, the attempt is rejected.
- A completion that initializes a Space by entering it and then resets it emits `space:init` followed by `space:reset` for the same instance.
- Outcomes keep authored order: a later reset discards earlier outputs in that instance. Cleanup obligations of destroyed identities are dropped, never resurrected.

### Queries and reach

- Queries select one exact Item definition, one catalogue Group or Any. Group membership adds no runtime state and changes no visibility, sleep, reach or material-eligibility rule. Each live identity counts once; separate Condition facts may have separate witnesses.
- Board-relative queries and interaction admission stay in their exact origin instance. Item Outcomes may place into another global Space while Rules keep the captured origin.
- Distances ([`DistanceSchema`](../../@game/src/item-location/schema/DistanceSchema.ts)) are Chebyshev within the origin's Board; `spaces` is Rule-only and observes every live identity across all Spaces in the pinned Runtime, so moving an Item to another Space or Inventory cannot evade it.
- Rule conditions count each matching live identity once at its actual cell, including busy Items and the origin when the distance includes it. Consumed identities and their destroyed Inventories are absent from subsequent operation snapshots; earlier pinned observations stay as they were.
- Conditions never compare numeric incident light.

### In Space and Pattern Rules

- **In Space** matches the active definition UID of the operation's captured Board origin instance; every global or Item-bound instance of that definition matches regardless of the viewed room. Interaction branches use their own Condition origin. A supplied pre-effect `contextRuntime` owns the admitted instance mapping and geometry; other facts use the pinned Runtime. Reset can change the answer while keeping the instance key. Ongoing Production whose owner moves between definitions uses normal live pause/resume.
- **Pattern** ([`PatternRuleSchema`](../../@game/src/rule/schema/PatternRuleSchema.ts)) checks direct occupants of the same exact instance in the pinned population, including when a later context admits an origin after geometry changes. It creates no watcher or Tick phase.

## Production starts and paid work

### Lines

- A Line is a Production-owned recipe with an immutable project-unique `uid`; Production owns availability and the paid Job lifecycle. Starts address one exact recipe UID, which Jobs keep as `productionUid`.
- `runtimeMs` is one fixed duration; no Condition changes its speed or work budget. A Game session uses one immutable configuration.
- Invariant: there is no runtime recipe redirection, detached Job or captured recipe copy.

### Start

- Start is immediate and all-or-nothing. A manual command or Order starts work only when the exact owner is idle, Available and Run while pass, and the complete disjoint material cohort is present. Each Item owns at most one active Job.
- Start destroys the selected material roots and their Inventories and creates already-paid work (`durationMs = remainingMs = runtimeMs`) atomically, without attempting its Outcomes. Any failure abandons the complete candidate; a refused start changes no Items, Counters, Jobs or randomness and keeps no future request.
- Rejected starts carry the exact busy owner ID and blocking Job IDs in their typed error, as a rejection-time diagnostic only.
- Invariant: Runtime and State have no pending Production queue, capacity setting, material claim or payment journal.

### Completion and cancellation

- Every Job completes only during Tick, including zero duration, which joins only a later eligible step-start cohort. Tick freezes Run while for the step-start Job cohort before any completion; a false gate pauses paid work. Output Conditions see the completion snapshot.
- A blocked output keeps the already-paid ready Job for later retry; a paid Job never pays again. Portals, Inventory entry/exit and other Production transitions use this boundary in every initialized Space, independently of presentation. Paused or manual simulation completes nothing until explicitly advanced.
- Outcomes make every change explicitly; a valid no-op or a missed Chance settles successfully.
- Invariant: a delay is accepted for one lifecycle; there is no instant-only transition path.
- Cancellation acts on an exact Job of an interactive owner and discards it without refunds, Line Outcome or return placement; a stale Job identity is a no-op. Forced owner removal discards active work through ordinary cleanup.

### Waiting and orders

- Waiting is authored world behavior: an Interval may try Order at each pulse; a refused attempt leaves no request. A physical order ticket can be a consumed input or initiate work through its own Interval; multi-use orders may spend a Counter.
- Apply/Receive can change each participant's Counters and start the Target's Production atomically.

### Player commands and Item triggers

- `ui` chooses presentation (`detail`, `action` for the sole recipe, `production` for explicit selection) and never enables, disables or dispatches gameplay. Action presentation or activation requires exactly one recipe; admission never chooses a fallback.
- `trigger: "open"` opens the authored UI; `trigger: "action"` immediately attempts the sole recipe through canonical start, and a hidden recipe, busy owner, unmet gate or incomplete inputs opens the UI instead. Modifier and middle clicks follow the same trigger; drag, drop and interaction keep their own paths.
- Player commands capture owner identity, definition UID and exact Board cell, then recheck that reference inside the write lock. Counter, progress and material changes do not invalidate an otherwise unchanged owner; fallback Open rechecks the same live owner. Strict tool commands keep explicit revision comparison.
- Retirement, invariant failures and defects never open a replacement or pass as ordinary rejection. Hiding an Action recipe keeps active work.
- Invariant: there is no authored favorite, saved selection or alternate-recipe fallback.

## Space outcomes

### Atmosphere selection

- An `atmosphere` Outcome selects one existing Atmosphere for the operation's captured physical-origin instance, independently of the viewed Space, navigation, replacement and placement anchor. It never initializes a room or changes Config; global and Item-owned instances keep independent selections.
- A nonzero duration uses one fixed left-to-right front; zero switches immediately. Repeating the selected target is a no-op that keeps progress. A different selection completes the previous change and starts from its target; a visible jump is allowed. A later failure rolls back every selection.
- Only accepted simulation steps advance an active transition, by 2,250 game milliseconds each. It settles when it reaches `durationMs`. Saves and Board views carry the source, duration and `elapsedMs` so the front resumes at the same position after navigation or save/load.
- Reset clears the override; Inventory destruction removes it, and a new owner never inherits it.
- Invariant: there are no queued fronts or captured source mixtures.

### Navigation and Previous Space

- Navigation is an ordinary `space` Outcome ([`SpaceDestinationSchema`](../../@game/src/space/schema/SpaceDestinationSchema.ts)); Item transport is a receiver-owned Drop Self ([`DropDestinationSchema`](../../@game/src/outcome/schema/DropDestinationSchema.ts)). A global reference always resolves the same shared instance; Inventory resolves the exact owner plus creating Space UID. There are no authored numeric addresses.
- Portals use a sole zero-duration Action recipe with ordinary start, payment, rules and Tick completion; travel waits for that eligible Tick.
- Every successfully resolved Space Outcome selects its Space, including from automated work. The last successful one wins; a transaction publishes only the final transition from its original Space, and a placement failure rolls back navigation too.
- Runtime and saves keep one optional `previousSpace`: the exact instance last left by committed navigation. Each complete fixed step and each command settles history at one boundary; draft hops, same-space Outcomes and net-zero round trips leave it as it was. Destruction clears references to deleted rooms, and a deleted original current room is never recorded as previous.
- A → B → A leaves B as previous. **This is not a history stack.**
- Previous Space Outcomes resolve against settled history in the operation snapshot, with ordinary rules and rolls. Without history, a Previous Space Outcome resolves to nothing, no replacement draw occurs, and other results settle normally. Receiver-owned transport resolves Previous before moving the incoming Item, without moving the player or updating history; missing history rejects the whole transport attempt and never falls back to Swap.

### Item-owned Inventory spaces

- An Inventory is a Space instance owned by one exact live Item: the definition owner for Outcomes, the receiver for transport. The first successful interaction initializes it in the draft; spawning an owner creates no rooms.
- Navigation and transport selecting the same Space UID on the same owner reuse one room without resetting it. The canonical Space row owns the binding; Items keep no Inventory map. Preserving the Item ID preserves its rooms.
- Creation, movement, Outcomes, bindings and history commit atomically.

### Inventory destruction and forced return

- Destroying the owner immediately destroys all its Inventories, their contents and work, recursively, without refunds, completion or timer Outcomes. Captured work, stale history and later Outcomes cannot recreate a destroyed instance, including within the same operation.
- If the viewed Space disappears, destruction selects the existing global instance created by `start.currentSpaceUid`, the project home, with its current definition and contents. Previous never participates in this forced return; later explicit navigation keeps its precedence. The engine validates home through normal admission; the author must keep it safe.
- Visiting never delays destruction, preserves contents or grants refunds. Replace removes the old owner's rooms; the successor is never an evacuation destination.
- Destruction records the lost viewed room's active definition in transient transition facts for presentation. Engine commits never wait for presentation acknowledgement.

### Space definitions

- A Space definition owns identity, title, geometry, initial Board and Atmosphere, and no gameplay logic. Initialized global and Item-owned instances keep independent contents, active definitions and Atmosphere state.
- Invariant: no Space timer generation, phase or deferred executor exists.

## Counters

- The catalogue owns UIDs and names only; an Item's Initial Counters define a new instance's values and fixed bounds. Every live instance owns its actual Counter set, values and bounds, which save/load preserves without reapplying Initial Counters. An instance may carry a Counter its Item does not declare.
- Counter Rules and Outcomes use exact Self: the executing Item or the actual participant of an Apply/Receive branch, whatever its selector.
- **Condition reads:** before a Condition's tree runs, every Counter it reads numerically must be present on the captured Self; otherwise the entire Condition is false, even under OR or NOT. `has-counter` tests presence only. Missing definitions, invalid references and missing Self context are errors.
- **Outcomes:** signed deltas apply in order to exact Self, saturating at its bounds; a missing Counter is a successful no-op. Each operation sees the previous result; Conditions keep their pinned snapshot. Reaching zero has no implicit effect, and there is no implicit Counter phase or clamp sweep.
- **Replace and Transfer:** Replace creates a fresh identity with its Initial Counters. `counter-transfer` copies one Counter's value and bounds from the Self retired by an earlier successful Replace in the same plan, captured after earlier deltas (`Counter Health -5 → Replace → Transfer Counter Health` transfers the reduced value), overwriting the successor's Counter without clipping. A missing source leaves target defaults; without a successful Replace or with a gone successor it is a no-op. The receipt never crosses branches, nested plans or pulses and never enters Runtime or saves.
- **Start gates:** to require Focus at start and spend it on completion, bind Focus ≥ 1 to Available and add a Self Counter −1 completion Outcome. Available reserves nothing; the delta commits with the complete output, and cancellation or blocked output commits none.

## Tick, jobs, and Item intervals

### Fixed steps and cadence

- Simulation advances in fixed steps of [`SimulationStepMs`](../../@game/src/simulation-time/constant/SimulationStepMs.ts). Automatic playback uses a local monotonic clock in the engine worker; every due wake advances at most one step, the next cadence starts at that wake, and a delayed wake discards all excess real time. Computation counts toward the cadence and each iteration yields a host turn, so playback slows under load. Pause and resume reset cadence.
- An attempted step is acknowledged once, even when advancement fails. Manual budgets are independent: Studio may advance up to 600,000 ms in one atomic transaction replaying every step; only the validated final Runtime is published.
- Pausing and resuming automatic playback is application behavior ([presentation.md](presentation.md#game-menu-and-pause)).
- Invariant: no automatic catch-up, offline progression or accumulated debt after a stall, sleep or screen lock.

### Step phases

- Every initialized Space instance, global or Inventory, earns one ordinary quantum per step, independently of the presented Board; navigation earns no extra time. The step-start Job and Item cohorts are frozen before autonomous work; new and replacement identities join the next step.
- Each step settles these phases in order over all rooms, on one shared Runtime:
  1. Advance the world clock by one quantum.
  2. Credit all runnable Jobs, then complete ready Jobs in stable Job-ID order. Earlier completions may remove later Jobs but cannot retroactively change work they earned.
  3. Advance scheduled identities present at step start in stable Item-ID order, intervals per owner in authored order.
  4. Advance Atmosphere transitions of instances initialized at step start.
  5. Settle navigation history.
- Every admitted Outcome and nested interaction finishes inside its phase's draft; direct effects and destructive cleanup finish atomically across every affected room. Finite schedule cohorts and the plan-local Move allowance bound a step.
- Outcome Conditions of each start, completion and Interval pulse use that operation's pre-operation snapshot: earlier lifecycle results in the same Tick are visible, partial changes within the operation are not.
- Invariant: no background rotation, per-room clock or saved scheduling cursor.

### Identities and order

- Runtime Item, Job, revision, hold and Space identities share one monotonically increasing session cursor that never rewinds on a rejected write or recycles a removed identity. Identity values are not a universal traversal order.
- Hydration preserves admitted Item row order; the [native World](../../@engine/src/world/world.hpp) keeps it for Item traversal and contact-routing ties. Explicit numeric identity orders keep their rule; authored arrays keep their own order. Locale never participates in gameplay order.

### World time

- Runtime and saves share one `timeOfDayMs` across all Spaces. Each successful 100 ms simulation step first adds 2,250 game milliseconds, wrapping after 86,400,000. One game day takes 64 minutes of simulation. A later Time Outcome in the step can assign a different value.
- A failed or abandoned transaction advances no time. Finalization preserves the committed clock. New worlds read `start.timeOfDayMs` and restored worlds use the saved value. [`GameTimeSchema`](../../@game/src/game-time/schema/GameTimeSchema.ts) owns the admitted range.
- Invariant: no wall-clock or offline progression, separate Space clock or persisted time-of-day phase.

- Time Rules include `min` and exclude `max`. A later start crosses midnight, so `[18:00, 00:00)` matches the evening up to midnight. Equal endpoints form an empty range.

### Atmosphere state and phase Rule

- An instance uses its active definition's Atmosphere unless an [Atmosphere Outcome](#atmosphere-selection) overrides it. Each Atmosphere samples its daily timeline at the canonical clock.
- The `atmosphere-phase` Rule observes the effective Atmosphere in the caller's exact origin instance or an already initialized named global instance. Without `phaseUid` it requires only that Atmosphere; with it, the last phase reached at the pinned time, cyclically. A sole phase lasts all day; an empty timeline has no phase. Daily visual blends never interrupt phases.
- An Atmosphere change makes its target active immediately for both forms; prepared Conditions keep their original observation. Renderer interpolation and camera position never affect the observation.
- In a nested interaction, origin and Space environment use the admitted pre-effect context when supplied; the clock stays pinned to the observation snapshot.

### Time outcome

- A `time` Outcome assigns an absolute daily value in Production, Intervals and direct interaction plans. Multiple assignments run in order; the last wins; later rejection rolls it back.
- It changes only the shared clock: no Job work, Interval phase, playback, Speed up or Atmosphere-transition state. Each operation resolves gates and rolls from its pinned snapshot, so an assignment never rerolls earlier results or changes later gates in the same operation; later lifecycle operations see it.
- Assigning the current value keeps the exact Runtime and restarts no presentation. An assignment outside Tick commits immediately; the next step first earns its ordinary quantum. The Outcome has no cheat or developer gate.
- Cheat-only retiming atomically replaces a validated `timeOfDayMs` without advancing Jobs, schedules or playback mode. Studio Board reads the startup value from the project.

### Jobs

- A Job persists captured `durationMs` and `remainingMs`; terminal cause belongs to the Item's lifecycle. Runnable Jobs decrement by one step, clamped at zero; paused Jobs do not. Work admitted during a step boundary receives no retroactive time. Save/load and retry keep captured work.

### Conditions

- Production `available` permits a new start only; `runWhile` must pass at start and controls ongoing pause/resume, and already paid inputs are never rechecked. Both use the same pinned start facts before payment; paid Jobs keep no gate results. `visible` controls display only and never pauses admitted work.
- Weighted alternatives evaluate their `available` before selection. Each configured Apply/Receive branch may gate the whole interaction with its participant's Self and captured origin; failure rejects without fallback.
- A failed Condition selects the first authored blocking Rule `hint`, skipping silent blockers; a hidden Production displays no hint.

### Item intervals

- An exact Item identity owns `schedule[intervalUid] = { remainingMs }`. A fresh identity starts every interval at its full period; hydration restores clocks by UID without dispatch; movement preserves them. Only identities present at both step boundaries earn time, and a sub-step remainder prevents drift.
- Clocks advance while their owner is alive; action availability never pauses a clock. Speed up accelerates pulses and Jobs alike.
- Invariant: intervals have no one-shot, repeat, enable flag or player on/off state.

## Scheduled Outcomes

- Each due interval consumes one pulse, advances its phase, then makes one atomic attempt owned by the exact Item. Its optional Available reads the current snapshot once and gates the complete plan. Unavailable, blocked, success and no-op all consume the pulse; a later pulse is a fresh attempt with no retained choice.
- The interval owns no Job or payment; an Order Outcome can start ordinary paid Production.
- All due clocks on one owner advance before its actions run in authored order; each attempt sees earlier draft changes. Remove or Replace retires the owner and stops its remaining due actions.
- Random draws of an expected blocked attempt stay consumed inside an otherwise accepted Tick; failure of the whole outer write restores world and random state.
- Removing or replacing a working owner discards its paid Job; a consumable whose final run must finish places retirement in that Production's completion Outcomes. New owners enter only a later eligible step.
- Invariant: no global stabilization pass or saved Condition observation state.

### Explicit Item removal

- A `remove` Outcome removes the exact operation owner, cancels its Production without refund, frees its cell and destroys its Inventories through canonical cleanup. A missing owner is a no-op. Removal inside another operation dispatches no authored timer actions.
- `remove` followed by Item Drop places from the captured origin after the cell is freed; Replace instead claims the exact released cell for a fresh successor.
- Invariant: no timer implicitly removes an Item.

## Material ownership

- Material selection excludes the exact consumer identity. An Item owning paid work stays eligible; consuming it aborts that Job without refund or completion Outcomes.
- Within each input, candidates sort by Chebyshev distance, then Board y, x and stable Item ID. Overlapping selectors allocate each identity to at most one input, with deterministic reassignment so a greedy allocation never strands a satisfiable input. Availability alone never claims an Item.
- Another instance of the consumer's own definition and reciprocal relationships are valid; the compiler infers no liveness from the authored graph.
- Successful start destroys the complete selected cohort and its owned Inventories with contents and work, atomically with Job creation, dispatching no authored actions. Consumed identities cannot age, run intervals or count in subsequent Conditions; start Conditions keep the pre-start view.
- **Reusable tools** are ordinary query Rules in Run while, never inputs or reservations. Busy tools count and independent Rules may share a witness, so one pickaxe can serve two mines. Losing the tool pauses work and any matching replacement resumes it; no tool identity is captured. Conditions include the origin when their distance does and do not inherit material self-exclusion.

## Outcomes and randomness

- Item counts have no global per-definition cap or future-Outcome reservation; settlement still requires placement space.

### Result plans and rolls

- Every Production recipe has an explicit result plan ([`OutcomePlanSchema`](../../@game/src/outcome/schema/OutcomePlanSchema.ts)); an empty Sequence completes without effects.
- Missing availability passes without evaluation. Supplied Conditions use the caller's captured origin and pinned snapshot; the authored owner supplies definitions and interaction supplies an origin per participant.
- Exactly one eligible weighted set is selected; with none, nothing is emitted and no randomness is consumed; one available set needs no selection draw.
- Rolls resolve in authored order: one chance check gates its group, then that group's accepted leaves and quantity draws resolve before the next check. `chance` 1 passes without drawing; lower values share one check across the whole group; separate rolls are independent. Leaf `available` is evaluated after selection and chance; a rejected leaf is discarded without rerolling.
- A nested interaction validates its captured origin and subject against its own pre-effect input; its queries still observe the outer pinned snapshot. Validating context never publishes or merges the two Runtime values.
- Invariant: no nested weighted selection or repeated draw.

### Order

- Order immediately starts one exact recipe on one real instance: Self, or the first candidate of a query from the captured physical origin, sorted like material selection over the pinned population. Removed or changed-definition identities are skipped without substitution.
- Each candidate uses the canonical immediate start; the first that starts ends the search. Busy owners, unavailable Conditions and missing material continue to the next; invalid references and engine defects keep their error channel. Retired Self makes Self Order a no-op.
- If nobody can start, Order blocks the whole owning attempt. Target existence, idleness and payment read the unpublished draft; Condition facts stay pinned to the outer attempt.
- Output waits for a later eligible Tick, so earlier Orders cannot provide outputs to later siblings. A later sibling block rolls back the start and payment without backtracking. Order consumes no Move allowance.
- Invariant: no request or deferred dispatch pass exists.

### Ordered application and Move

- Planning resolves Item quantities, Move's Self and target selector, Space destination selectors, Inventory owner and definition identities, and [Space reset](#space-reset) definition references before application. Inventory allocation waits until application, when the owner must still exist.
- One application boundary applies placement, Move, Remove, navigation, Space reset, Order, Time, Atmosphere and Playlist in authored order inside the owning attempt. The last applied navigation, Time, Atmosphere or Playlist selection wins; later rejection rolls back the attempt. Conditions are never re-evaluated against the intermediate draft.
- If an Inventory created earlier in the same transaction is destroyed, later Outcomes anchored there are skipped.
- Move advances actual Self toward its optional target selector ([`Movement`](../../@engine/src/movement/movement.hpp) owns routing). It is available only in Production and Intervals, so a contact cannot synchronously start another Move. Routing reads the evolving draft only when that Move is reached.

### Identity holds

- An Item interaction may hold one exact identity, definition UID and Board cell. The held Item stays in its cell and blocks it, and is unavailable for every gameplay action on it (payment, Production, Apply/Receive, Swap, Move, Drop Self, Counters, Remove/Replace, Inventory binding creation). Candidate searches exclude it; a chosen mandatory action on it rejects the whole attempt.
- No operation waits for release under the write lock. Holding never changes read observation, does not propagate into its Inventories and never freezes autonomous work; paid completion waits while the owner is held, and a held owner's Interval consumes due pulses without performing them or catching up.
- Space lifetime wins: resetting or destroying the containing room destroys the Item, its hold and work normally.
- Only the exact hold token may release its source before the owning drop applies. Ignored or rejected drops, cancellation, retirement and execution failure release it; session loss, fatal error, close or disposal retire interaction ownership without waiting.
- Hold bookkeeping changes neither location nor revision, has no authoring field and never enters saves.

### Move outcomes

- Retired Self makes Move a no-op. No legal route, no matching contact rule or a rejected selected interaction blocks the entire attempt without trying alternatives; the blocked Move discards every sibling Outcome, a paid Job stays ready, an Interval consumes its pulse.
- Targeted Move draws no randomness; Wander draws once, only among at least two steps. Move shares the outer write's random stream.
- **Move work bound:** each resolved Production or Interval plan admits at most 128 living, unheld Move evaluations. Once exhausted, further Moves do nothing and remaining Outcomes still settle. The allowance is never persisted or shared; it is a deterministic work bound, not a timeout or population cap.

### Gameplay randomness

- Gameplay randomness is one persisted [xoshiro128** stream](../../@engine/src/random/service/random_service.hpp), seeded once per new session by the host and restored exactly from a checkpoint.
- Each outer canonical write owns one candidate stream shared by its nested operations; complete rejection or interruption discards it, an accepted write keeps all draws. A retried interaction draws from the current stream. Audio never alters gameplay randomness.
- The order of draws is part of the save contract: changing which operation draws, or in what order, changes every saved game's future. Operations without draws leave the stream unchanged; an accepted draw-only write still advances the publication sequence.
- Dead, held and allowance-exhausted Move non-admissions draw nothing.
- Invariant: no per-Item, per-Job, interaction or interval seed derivations.

### Playlist selection

- Runtime and State own optional `currentPlaylistUid`; omission means silence. Only new Runtime construction reads `music.defaultPlaylistUid`; hydration restores the saved selection exactly. A Playlist Outcome changes the selection when its operation commits.
- Missing active playlist references reject save admission. Playback belongs to [presentation.md](presentation.md#music).

## Placement and interactions

### Placement policy

One Board placement policy serves ordinary drops, Line Outcomes and existing-identity relocation: apply the strategy, select empty locations, place one identity per cell, require the complete quantity.

- Drop uses its captured placement anchor regardless of navigation unless an explicit destination selects another Board; Conditions use the separate captured Condition origin. Explicit destinations without coordinates search from the center of the destination geometry.
- An occupied origin searches nearest empty cells by Manhattan distance, then Board y, x. Random chooses an enabled origin, including occupied cells, then searches separately for each identity. Current destination geometry and the evolving draft decide capacity. Relocation frees the identity's own cell before planning.
- Placement never navigates and never falls back to another Board. Insufficient capacity rolls back the owner; a paid Job stays ready.
- A positioned Item Drop initializes a missing global destination through ordinary admission, together with placement.
- Spawning never selects Apply/Receive; an ordinary arrival never triggers Receive. Placed Items are ordinary, with their own Initial Counters and schedules starting a later step.
- Invariant: no portal search, portal RNG or return anchor.

### Drop subjects and destinations

- `subject: "self"` relocates one existing identity, preserving Counters, schedule phase, rooms and work; missing or non-Board Self is a no-op. Without explicit relocation a surviving source stays in place.
- Self cannot enter its own Inventory, so a Target Self cannot enter the receiver's Inventory; commit and hydration reject a Board identity contained in its own Inventory. Runtime checks the resolved exact room owner, including Previous.
- `parent` exits one level from the physical Inventory origin to beside its live owner's current cell, following owner relocation without changing navigation. A non-Inventory origin or missing owner raises `DropDestinationUnavailableError` with `missing-owner`.
- Missing history or owner and full placement are expected typed rejections that roll back the whole attempt. Item transport never navigates the player or rewrites history.

### Apply / Receive

- Apply belongs to the dragged Item and selects the target; Receive belongs to the target and selects the incoming Item. The first matching Apply wins before the first matching Receive. **Apply Any shadows every Receive rule.**
- A selected rejection never tries another rule, the other direction or Swap. With no match, the caller keeps its own policy: a player drop swaps; Move keeps its admission behavior. Production inputs never accept dragged Items.
- An absent branch is neutral success. Conditions resolve on the binding author; `receiver` uses the target as Self, `dragged` the incoming Item, each with its own captured physical location. Both observe one pinned pre-interaction world, and placement uses the captured pre-interaction Target location even after target removal.
- Both plans and their random choices resolve before mutation. The definition owner applies its branch first: Apply runs Dragged then Target, Receive runs Target then Dragged.
- Checks, effects, placement, cleanup and publication are one transaction. Before each branch, its captured subject must still be a Board identity with the same definition; an earlier branch destroying or replacing it rejects the whole interaction.
- Apply and Receive admit busy participants; a Job blocks only another Production start on its owner. Interactions may change a busy participant's Counters, relocate it or destroy it; a surviving identity keeps its paid work. Successful settlement renews the surviving binding owner's revision.
- Rejections carry the interaction UID, branch and deciding Condition result or changed subject ID, as rejection-time diagnostics only.

### Replace and retired Self

- Replace removes exact Board Self through ordinary Remove cleanup, then creates a fresh identity in its exact cell, discarding old work and rooms without refunds. The successor initializes its own revision, Counters and schedule; only Transfer Counter copies state, and no Job, Inventory, Interval phase, interaction sequence or hold transfers. An ineffective later Replace does not erase an earlier successful Transfer receipt.
- Self stays the captured original ID for the whole selected plan. After Replace or Remove retires it, later Self operations do nothing; they cannot affect the successor. Query selections, the other participant and nested flows keep their own IDs; definitions, pinned Conditions, rolls, origin and anchor stay captured.
- Invariant: no successor registry or implicit rebinding exists.

## Committed facts

- [`src/game-event`](../../@game/src/game-event) owns strict transient facts projected from already-applied transition results. Event-only commits do not mutate Runtime; rejected drafts publish no facts. Transition subscribers observe current-plus-tail; event subscribers discard that replay.
- Slow or failing callbacks cannot delay or roll back Runtime, Tick, save or another subscriber; afterward the fatal session fail-stop applies.
- Each fact keeps its physical Space at emission: owner-based facts capture it explicitly, Board-location facts carry it.
- A Swap emits one `item:swapped` with both identities and original locations, instead of separate placement events. A Move records `item:moved`; an empty-cell Move also records `item:placed`, kept only if the Item still occupies that cell at batch end; an occupied-cell Move records `item:interacted`, which makes no claim that any mutation occurred.
- Replace emits the actual removal and birth; presentation never treats them as one surviving identity. Explicit Remove reports `removed`, independently of a later Drop; material consumption reports no disappearance. Publication suppresses birth and removal of an identity created and retired entirely within one transaction. Timer pulses have no public event.
- Invariant: gameplay truth is never reconstructed from UI or events.

## Cheats and Speed up

- Cheat permission is one global player preference ([presentation.md](presentation.md#player-settings)); the Worker receives it explicitly and engine commands and Tick enforce it. Enabling it permanently marks the save with `cheats.everEnabled`, which never grants permission. A fresh Studio Board supplies its own enabled permission.
- Speed up is a per-save option effective only while permission is ON, using the fixed [`GameplaySpeedUpMultiplier`](../../@game/src/game-cheat/constant/GameplaySpeedUpMultiplier.ts). Tick still requests ordinary steps at a faster wall-time cadence; excess wall time is discarded; switching advances nothing. Domain timers never read the multiplier.
- Cheat removal uses Remove's destructive cleanup and validates identity, definition and cell under the write lock; tool removal keeps exact revision admission.
- The cheat Item picker spawns with ordinary Drop semantics at a captured instance and cell; a full Board rejects atomically. Studio `spawn_item` coordinates use the same semantics.

## State and hydration

- [`StateSchema`](../../@game/src/game-persistence/schema/StateSchema.ts) owns the serializable State; [`CheckpointSchema`](../../@game/src/game-persistence/schema/CheckpointSchema.ts) adds publication sequence, identity cursor and random state. State never holds wall-clock timestamps, Tick observations, transient events or UI state. Item revisions survive restore.
- Hydration strictly validates the current shape and invariants ([version.md](../engineering/version.md)). Every current/previous instance and Board location must resolve an initialized instance with a valid active definition; Inventory bindings require the exact live owner. Hydration rejects occupants outside usable cells and never relocates or deletes saved Items.
- Invariant: no numeric or undefined-room fallback, pending Production queue, wall-clock Job timestamp, partial Outcome or off-Board storage.
