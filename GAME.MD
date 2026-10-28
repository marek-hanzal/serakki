# Serakki gameplay contract

This document owns implemented gameplay meaning. [`CONFIG.md`](CONFIG.md) owns authoring syntax; [`ARCHITECTURE.md`](ARCHITECTURE.md) owns execution and lifecycle; source and focused tests prove the current implementation.

## Contents

- [World and item locations](#world-and-item-locations)
  - [Template replacement](#template-replacement)
- [Lines, intent, and delivery](#lines-intent-and-delivery)
  - [Autofill and delivery](#autofill-and-delivery)
- [Space outcomes](#space-outcomes)
  - [Item-owned Inventory spaces](#item-owned-inventory-spaces)
- [Tick, jobs, and item lifetimes](#tick-jobs-and-item-lifetimes)
- [Scheduled production](#scheduled-production)
  - [Line triggers and authoring](#line-triggers-and-authoring)
  - [Item Detail and Board clicks](#item-detail-and-board-clicks)
  - [Termination modes](#termination-modes)
- [Material ownership](#material-ownership)
- [Units and completion](#units-and-completion)
- [Outcomes and randomness](#outcomes-and-randomness)
  - [Ordered application and Move](#ordered-application-and-move)
- [Placement and merge](#placement-and-merge)
  - [Directional merge](#directional-merge)
- [Audio](#audio)
- [Game entry and tutorial](#game-entry-and-tutorial)
- [Cheats, save, and presentation](#cheats-save-and-presentation)

## World and item locations

Serakki runs multiple isolated Board spaces. A Board cell is `space + x + y`; equal coordinates in different spaces never interact. `currentSpace` selects presentation. **All spaces keep simulating.**

Each Board cell holds one item identity or one delivery-origin lease. Birth, outcome, return and merge replacement use the same occupancy rules; ordinary placement into an occupied destination rejects the operation atomically. Explicit forced removal may discard capacity overflow within its atomic transition. Board interaction has no layer selection or hidden occupant.

A new game expands each authored space-to-template assignment against one evolving candidate Runtime. The template defines that space's dimensions and cells; reusing one template creates independent item identities in every assigned space. Unmapped spaces are empty and use the project fallback dimensions. Space and coordinates are exact; every cell uses canonical placement, and `currentSpace` and the complete initial item state commit atomically or not at all.

**Board dimensions always come from the loaded game configuration:** the assigned template, or project fallback for an unmapped space. Saves store gameplay state, never board dimensions; loading restores existing items without reapplying template placements or comparing saved coordinates against current board dimensions. Version compatibility governs content updates. Bounds are enforced when placing or moving items, not by revalidating all existing positions after an update.

### Template replacement

Applying a template replaces **exactly one space, atomically**. All its physical items, deliveries, nested input buffers, consumed/reserved material, jobs, queued work, selected lines and item schedules are discarded without refunds or completion/expiry outputs. Fresh item identities are created from the template. Rooms owned by discarded identities are recursively destroyed too.

Other surviving spaces and global switches remain unchanged; an already admitted delivery whose producer travelled into the reset space returns to its original leased cell. New-game start uses this same operation for every initial assignment. Runtime and saves retain only each space’s active template UID; its dimensions remain configuration-owned.

A Template outcome invokes this operation in its optional explicit `space`, creating that addressed space from the selected template when it has no runtime state yet; without `space` it resets the outcome origin space, even while another space is viewed. Outcomes retain authored order: earlier item outputs are discarded by a later reset of their space; later item outputs settle against the resulting boards. Captured cleanup obligations for identities destroyed by the reset are dropped, never resurrected.

Board-relative queries and merge admission remain in their origin space. Item outcomes may explicitly address another world Space for placement, while their rules retain the origin. Unit payers always belong to their producer’s home space. Material Autofill always stays in its producer’s home space, independently of the currently viewed space. Items have no authored storage scope.

Queries have one `distance`; rules additionally support global `spaces` reach:

- `any` matches every cell in the origin's Board space, including the origin;
- `self` matches the origin;
- `close` matches distance one;
- `near-close` matches one or two;
- `near` matches exactly two;
- `far` matches every positive distance in the origin's Board space.
- `spaces` is rule-only and matches every live identity across all Spaces, including item-owned Inventories and the origin itself.

Query callers supply a physical Board origin; **Board distances stay in that space**, while `spaces` observes the complete pinned Runtime. Rule conditions (`exists`, `count`, `range`) count each matching live identity once at its physical origin: input material follows its owner, job-consumed and reserved material follow the Job owner, and nested ownership follows the same chain. Delivery and departed terminal identities retain their canonical Board origin. Moving material into a building does not erase its existence; actual removal does. `spaces` cannot be evaded by moving an item to another Space, Inventory or held location. `any` includes material held by the condition owner; `far` still excludes that cell.

Actionable selection is separate: material Autofill and unit payers select only items directly on the Board. Autofill always excludes its owner by runtime identity, independently of selector or distance; held material is never available stock for another producer.

Every runtime item represents one instance. Each start entry creates one identity in its exact cell; authored input and outcome quantities count separate instances. Units, schedules and production ownership stay attached to that identity.

## Lines, intent, and delivery

An authored line has one immutable project-unique `uid`. Its title is presentation only. Studio creation and copying assign fresh UIDs; editing and reordering retain them. Runtime production references the line UID together with the owning runtime Item instance.

Item production lines share one lifecycle. Each item owns zero or more `lines`; without lines it is passive. Production uses `maxQueueSize` (default `1`). A default line selects the click action; it does not schedule work automatically. Input filling is passive and never starts work. Material `quantity.min` is a non-negative integer; zero permits an empty input. Optional `quantity.max` is a non-negative integer at least the minimum and bounds both one run and input storage. An omitted maximum accepts every available match and has no authored storage limit. Outcome quantities retain their positive, finite bounds.

**Enqueue is the player-facing execution command:** it appends explicit intent after validating the owner, line, rules, non-material requirements, units and queue capacity. Missing concrete material may wait.

> **A queued request is not a job.** It spends no time or Units and creates no job reservation. Once selected, its material cohort remains owned by the ordinary Input and Delivery locations.

The persisted global queue retains accepted intent order. Each queue pass traverses that array in order against the latest Runtime draft and selects the earliest actionable request for each idle Board owner. A request makes progress by a successful start settlement or by scheduling useful canonical Autofill delivery while its rules, non-material requirements, units hold.

A start may settle an internally held material's terminal Template outcome and remove its new Job before publication; that settlement still counts as progress for this pass. Only progress marks its owner as handled for that pass; blocked requests may be overtaken. Other owners compete for shared resources in the same global traversal order.

**A blocked probe changes no Runtime state, stored inputs, units, reservations, deliveries, events or gameplay randomness.** Skipping preserves the request's identity, line, relative array position and valid line-input ownership. Once actionable again, an older request wins over later requests for that owner.

An already travelling delivery alone is not new progress. Active Jobs remain non-preemptive during queue dispatch; explicit forced owner removal can abort them. Each dispatch pass admits at most one progress-producing request per owner, including the separate passes after completion or item expiry within the same fixed step. Queue reads retain accepted request order without promising execution order.

The player may clear all pending requests for one owner without affecting its active job, units, consumed material, or reservations. Clearing atomically returns unused stored input roots for the removed request lines and reverses their outbound deliveries through canonical placement; if a stored root cannot be returned, nothing is cleared.

### Autofill and delivery

At a fixed-step boundary, queue playback may stage partial material while required minima remain unavailable. Required minima are allocated before optional amounts. The first complete selection from stored material, existing outbound deliveries and available Board sources seals the run's cohort with the request's persisted `materialSelected` phase. New delivery admission and that phase commit together; skipped admissions leave selection open. A request may also adopt already incoming targeted deliveries without emitting a new Autofill event. The cohort lives in the line's Input/Delivery locations, without a duplicate identity list. Further Board supply and targeted Autofill cannot expand it, and another request of the same owner and line cannot collect or start against it. Other lines retain ordinary opportunistic dispatch. After this run, new material is available to the next request. If selected material is lost below a required minimum, the request stays blocked until cancelled and requeued; it never silently replaces the selected cohort.

Delivery travel is persisted engine state with fixed-step remaining duration. A successful Autofill admission emits one `line-input:autofill-started` event with the owner, line and scheduled quantity, shared by targeted clicks and queue playback. If a later outcome in the same Tick discards an admitted delivery, only surviving outbound deliveries count toward that event; none surviving means no event. No-op or rejected attempts emit nothing.

**The material becomes available only when Tick settles delivery into input storage.** Renderer geometry/contact never admits material or starts work. Each delivery owns one item and targets one exact owner, line and material slot. Settlement rechecks the selector and capacity: the complete identity enters the slot or returns to its persisted origin.

Only after required material has settled may a later queue pass create the job and remove its request. Start re-resolves every live fact and commits input ownership, unit spending and the job atomically.

## Space outcomes

Authored world Spaces use addresses **0–9999**. Item-owned Inventory Spaces allocate exclusively within **20000–29999**; the other addresses are reserved. Space destinations may be an exact world-space number, `"previous"`, or `{ type: "inventory", templateUid }`. Runtime and saves retain one optional `previousSpace`: the space last left by a successful committed navigation. A new game has no history.

A command records only its final change from its original current space. Each complete fixed simulation step uses the same history boundary: elapsed replay settles history between steps under one lock, then publishes the final Runtime once. Draft hops, same-space outcomes and net-zero round trips within one boundary leave history unchanged; rejected transactions publish none of their steps. Destruction clears references to deleted rooms, and a deleted original current room is never recorded as previous.

> A → B → A therefore leaves B as the previous space; **this is not a history stack.**

Previous Space outcomes resolve against settled history in the operation snapshot, using ordinary rules and rolls. Without history they resolve to no outcome; other results settle normally and no replacement draw occurs. Receiver-owned transport resolves the same destination before moving the incoming item, without moving the player or updating history. Missing history rejects the entire transport interaction before target effects or outcomes and never falls back to swap.

### Item-owned Inventory spaces

Inventory is a shorter name for a Space owned by one exact live runtime item identity: the definition owner for outcomes and receiver for transport. Each owner has at most one Inventory Space per referenced template UID. Its first successful interaction allocates the lowest free Inventory address and expands that template once, with fresh item identities and the template's dimensions. Allocation excludes occupied addresses in both the pinned Runtime and evolving draft. Exhausting the Inventory range rejects the owning operation atomically; ordinary Jobs retain their ready completion for retry. Spawning the owner does not create its rooms; self-referencing templates therefore remain lazy.

Outcome navigation and receiver transport referencing the same template share the room regardless of which happens first; repeated outcomes with that template also share it without resetting contents. Different template UIDs create different rooms, even when their layouts are identical. Runtime and saves bind each creating template UID to its numeric Space; a later Template replacement inside that Space changes its active template, not its binding key.

Creation, item movement, outcomes, binding and history commit atomically; failure leaves no room or binding behind. **Preserving the item ID preserves its rooms**, including across movement, storage, reservation, replacement and save/load.

**Destroying the owner immediately destroys all its Inventory Spaces**, complete contents and work, recursively including Inventories owned by those contents. No interior refunds, completion or expiry outcomes run, and captured work cannot continue in the same Tick after destruction. The address is released for later allocation; old history never follows a recycled address.

An already returning delivery whose home survives outside those rooms settles immediately at its leased home cell when its return origin is destroyed. It preserves the exact identity and passive owned state, without running terminal work. A delivery whose home is destroyed is discarded with that room's contents.

If the viewed Space disappears, navigation falls back to a surviving Previous Space, otherwise the configured start space. Expiry and depletion cannot create an Inventory after their owner has died; that result is skipped. Outcomes anchored in a Space already destroyed by the settlement cannot recreate it. The final destruction rules also apply when owner removal follows Inventory creation in the same operation.

Navigation is an ordinary `space` outcome. Portals use a default zero-duration production line and the same queue, input admission, rules, unit settlement and completion lifecycle as every other line. Player activation uses this ordinary line lifecycle. Item transport is authored independently as a receiver-owned Space merge.

Every successfully resolved Space outcome selects its authored space, including outcomes from automated production, merge, depletion and expiry. Authored order and existing lifecycle settlement order determine precedence: the last successful Space outcome wins. A transaction publishes only the final transition from its original space. Item outcomes use the definition owner's captured physical origin regardless of navigation, unless an explicit authored `space` selects their placement Board. Conditions still use the captured origin. An ordinary placement failure rolls back the whole operation, including navigation.

An otherwise eligible occupied-target drop first uses the dragged item's matching explicit merge, then the receiver's Space merge, otherwise swap; a selected merge rejection never falls through. Production inputs never accept dragged items. A successful swap emits one `item:swapped` event for both items, with their identities and original locations, instead of separate placement events. Rejected Board drops use the shared `item-drop:rejected` presentation SFX; ignored drops and cancelled gestures stay silent.

## Tick, jobs, and item lifetimes

Simulation advances in canonical **100 ms fixed steps** using the session's elapsed-time clock. Desktop Game and Studio Board exclude system sleep and screen lock: timers, jobs and lifetimes freeze until the system is both awake and unlocked, without replaying that interval. The installed Game Board opens Game Menu on either interruption and stays paused until the player closes it. Game Menu pauses automatic Tick throughout entering, open and exiting phases. Leaving Board also pauses its exact session, including independent route navigation. Newly loaded, restored and reset installed sessions start paused until Board is ready. Playback resumes only after completed menu closure on Board or an actual return to Board; time spent on other pages is discarded. Studio resumes its original mode, including Manual. Other hosts default to Effect Clock. Normal gameplay accepts at most 10 minutes from one observed elapsed interval, replayed as explicit fixed steps. Any excess is discarded immediately and never becomes debt for later wakes; this is the fallback when native signals are missed or the host stalls. Accelerated live playback instead limits each wake to one complete step and drops overdue accelerated wall-time debt under load. Session-only observation/remainder state is not persisted, and an attempted complete step is acknowledged once even when advancement fails.

Outcome conditions for each start, completion, and terminal settlement use that operation's pre-operation Runtime snapshot. Earlier lifecycle results in the same Tick are visible; partial changes within the current operation are not.

Templates select one reusable authored Atmosphere. Replacing a Space's active Template therefore selects that Template's Atmosphere, including in item-owned Inventory rooms. The existing active Template identity remains the only Runtime/save assignment; Atmosphere definitions stay in Config. This foundation currently stores names and references only and has no rendering or gameplay effect. A Space without an active Template has no Atmosphere.

### World time

Every Game owns one canonical `time` in Runtime and State, shared across all Spaces and Inventories. Its unit is game minutes since midnight, from 0 inclusive to 1440 exclusive, with four decimal places. A complete 24-hour cycle takes 64 minutes of simulation. Every successful 100 ms fixed step advances time by 0.0375 game minutes, even in an empty world; decimal rounding prevents cumulative boundary drift. The step's gameplay operations use the time at step start. The advanced time is committed atomically with the completed step and is visible to the next step and ordinary commands. A failed or abandoned transaction advances no time.

New worlds initialize from the required Serapack `start.time`; Studio creates projects at 720 (12:00). Save/load restores the exact saved value instead of reapplying the configured start. Pause, route departure, sleep, screen lock and Speed up follow the same Tick policy as other simulation state. There is no wall-clock or offline progression, separate Space clock, or persisted phase mirror.

[`game-time`](src/game-time/fn/readGameTimeFn.ts) derives the canonical period (`day` or `night`) and optional special phase (`dawn`, `dusk`, `noon`, `midnight`) through standalone Zod enum contracts. Every interval includes its start and excludes its end:

| Game time | Simulation duration | Period | Special phase |
| --- | --- | --- | --- |
| 00:00–01:30 | 4 minutes | night | midnight |
| 01:30–06:00 | 12 minutes | night | none |
| 06:00–07:30 | 4 minutes | day | dawn |
| 07:30–12:00 | 12 minutes | day | none |
| 12:00–13:30 | 4 minutes | day | noon |
| 13:30–18:00 | 12 minutes | day | none |
| 18:00–19:30 | 4 minutes | night | dusk |
| 19:30–24:00 | 12 minutes | night | none |

Time facts are available to engine consumers. Board shadows project this time through the bounded interpolation described below; authored time conditions remain subsequent integration work. Cheat-only retiming atomically replaces a validated `time` without advancing Jobs, Item schedules or playback mode. Studio Board exposes this command through its temporary-session toolbar; saved project startup settings remain unchanged.

Jobs persist captured duration and remaining work time, plus an optional terminal cause when a self-depleted owner stays visible until that job settles:

```text
durationMs
remainingMs
terminalCause? (depleted)
```

Runnable jobs decrement by one step, clamped at zero; paused jobs do not. Completions settle in stable job-ID order. Work admitted during that boundary receives no retroactive time.

Active runtime multipliers apply before signed runtime adjustments, and the final whole-millisecond duration is clamped at zero. The result must remain a non-negative safe integer. An out-of-range active combination makes the line unavailable: it admits no new request, spends no inputs or Units, and starts no Job. Previously accepted requests retain their identity and wait until the active combination becomes valid; already running Jobs keep their captured duration.

Item Detail offers exact active-job cancellation on an interactive owner. **Active-job cancellation** consumes committed material without refunds or line outcome, returns reservations through ordinary placement, and preserves pending intent unless owner depletion removes the owner. Failed placement rolls the cancellation back; a stale job identity is a no-op. Material expiry and cheat-only forced owner removal also use the shared abort settlement.

Timer state belongs to the exact item identity. A finite lifetime persists `schedule.remainingDurationMs`, initialized from `lifetime.durationMs`. Enabled identities present at both step boundaries age by that step in every location scope. Moving an identity between scopes neither pauses nor resets its schedule. Job outcome created in the current step starts at full duration.

Exhausted items are evaluated **after job completion** in stable runtime-ID order, so a completion tied with lifetime expiry or Unit depletion wins. Lifetime and Units depletion both signal the shared item termination boundary with an explicit cause (`expired` or `depleted`).

A Board owner draws one eligible `item-termination` line with the matching `terminationCause` by weight and admits it as ordinary queued work; the cause stays with the queue request and Job through completion, which settles output and owner removal. An item held inside a delivery, input or another job cannot start a Board Job: termination settles the selected line outcome immediately from its physical grid origin, skipping that line's inputs and runtime, and aborts the directly owning job.

Other ways of removing an item discard termination work without running it; merge removal already reports its separate `removed` lifecycle cause but does not admit a termination line.

## Scheduled production

`Item.interval` adds periodic admission and `Item.lifetime` adds a finite lifetime; either may be configured independently. Interval pulses use the same line admission, Jobs, Autofill, units, delivery and outcome operations as manual production.

Each pulse evaluates `clock-interval` lines against current rules, draws one enabled candidate proportionally to its generic line `weight`, and retains that exact selection in the admitted request. **An empty pool, unavailable inputs or admission, or a full queue consumes the pulse** without debt or another draw. A saved per-owner pulse sequence seeds selection independently of Tick grouping and hydration. Queue capacity counts active and pending work.

Within one ordered schedule pass, a material source claimed by an earlier pulse cannot admit its own later pulse before delivery starts. Its interval phase and lifetime still advance normally; the skipped pulse creates no catch-up debt.

`interval.intervalMs` and `lifetime.durationMs` are each at least 100 ms when configured. Missing Lifetime means unlimited lifetime; missing Interval means no production pulses. Lifetime has its own `enable` and enable/disable rules, with Disable veto precedence. Interval always advances while configured; each `clock-interval` line controls its own availability through its enable and rules. Lifetime expiry closes further interval admission.

An empty Interval selection skips admission but still ages its phase normally. There is no separate player on/off state. Sub-step phase remainder prevents rounding drift. Every location scope earns schedule time. A periodic pulse outside Board advances phase but cannot admit Board-owned production; returning to Board does not create catch-up work. Speed up accelerates the whole simulation, including Interval pulses, jobs, deliveries and finite lifetimes. Admission retains its normal simulation-time cadence.

### Line triggers and authoring

Every line has one `trigger`: `manual`, `clock-interval`, or `item-termination`. An item-termination line also has one required `terminationCause`: `expired` for Lifetime or `depleted` for Units; other lines have no termination cause. Manual lines alone can be Default, with at most one Default per item. Any number of interval or cause-matched termination lines can participate in their weighted selection; `weight` is a generic line field (default 1, range 1–999). Runtime Default selection holds one line ID (`null` selects none). Interval selection follows authored triggers; there is no separate override list.

The Studio authors termination mode on Item, manual lines under Production, finite time and expiry lines under Lifetime, recurring time and `clock-interval` lines under Interval, and the Unit supply and depletion lines under Units. Interval's Add action directly creates an interval line. Disabling Lifetime or Units removes only its own settings and lines in the draft; Save persists the removal. Accepted requests keep their selected line and termination cause regardless of later selection changes.

### Item Detail and Board clicks

The Board camera supports pointer-anchored wheel/pinch zoom, right drag, WASD/arrow movement,
edge navigation and `0` to fit. Both key sets work while dragging an Item and zooming, with a smooth
acceleration and short coast after release; diagonals keep the same speed as straight movement.
Keyboard screen travel slows when zoomed out and speeds up when zoomed in. Keyboard and external
analog direction share the camera's movement owner. External analog intensity controls speed
and preserves arbitrary direction with an immediate response independent of zoom. One external
camera port controls simultaneous pan/zoom, exact Board-relative framing (percentages select the
center of the view), whole-Board fit and release. Zero external input
holds the view still; releasing it restores ordinary navigation. Held WASD/arrow keys take priority without resuming a stale external command afterward.
Text editing and blocking overlays retire camera movement. The exact external canvas input
contract belongs to [Game Scene](src/game-scene/README.md).

Every Board Item casts a softly blurred shadow from its artwork silhouette. Its day and night sources follow opposing elliptical arcs driven by canonical `time`. Each committed time update retargets a finite 100 ms linear presentation tween from the currently visible time; midnight unwraps forward. Presentation never extrapolates, so pause settles at the last committed time and repeated retargeting cannot create autonomous clock drift. Dawn and dusk smoothly crossfade outgoing and incoming shadows. Day shadows are stronger and warm-plum; night shadows are shorter, weaker and blue. The ellipse shortens the upper silhouette near noon/midnight and lengthens it toward rise/set. Its foot stays aligned with the artwork; the upper shadow widens and fades toward its end. During dragging, the upper shadow smoothly grows and shifts upward to suggest lift while its foot keeps the artwork’s width, returning when the gesture ends. Shadows remain behind all Item artwork and do not change interaction bounds. Drop highlighting uses a muted one-pixel outline without a filled cell.

Simple mode is optional player assistance in Settings → Game. Launcher Settings stores the user default, initially disabled, in shared application preferences; every newly started installed Serapack and confirmed restart reads that current default during bootstrap. In-game Settings separates the loaded Game’s Simple mode from the shared Simple mode for new games; changing either never rewrites the other, including on the web. Continue, Manual, Current and checkpoints preserve their own snapshot choice, independent of later default changes; a missing saved value means disabled. Studio Board, tutorial and authored public demos retain their own initialization. During an admitted Item drag, the held identity, items whose definition UID matches one of its source-owned merge target selectors, and receivers with an authored Space merge remain fully readable; other Board items use 50% assistance opacity. Opacity changes blend from the current visible state and can reverse during the fade when a drag starts or ends. Reverse rules, ordinary Move/Swap and current execution requirements do not add targets. Normal drop admission still decides execution. Canonical changes refresh the hint without pointer movement; new and replaced faces receive it before their first visible frame, including arrival/travel. Drop, cancel, source removal, Space change and scene departure retire the hint.

The Board draws application-owned cursor artwork throughout the playable shell. The default arrow covers empty cells and non-interactive shell areas. Holding Shift over an Item with an admitted effective Default previews its action with the pointing hand; Ctrl (also Ctrl+Shift) previews filling the queue with the Queue cursor. Key changes refresh a stationary pointer, native pointer events synchronize held modifiers on entry, and blur clears the preview. Available explicit Shift/Ctrl actions take precedence over the running-job hover hourglass. The actual click intent stays captured at press; active drag and pan retain their priority. Enabled controls in Item Detail and Game Menu show the pointing hand; unavailable controls show the prohibition symbol. An accepted UI command awaiting settlement uses the hourglass, including saves, save-slot reads and Item controls. Pending intent takes precedence over a control disabled by that operation; unrelated unavailable controls retain the prohibition symbol. Running Board jobs also select Wait on hover. The renderer follows actual disabled/inert state and explicit control intent, including changes under a stationary pointer. A grabbable Board Item shows an open right hand. An idle `direct` Item instead shows a pointing right hand while its effective Default line can currently be enqueued. A Board Item with a running job uses the hourglass before either idle hover cue, while its ordinary click and drag admission remain unchanged. Missing or unavailable direct actions fall back to the open hand while grabbing remains available. A short press keeps this hover appearance until actual drag admission. Metadata and camera changes refresh hover under a stationary pointer. Cursor selection follows the canonical Item under the pointer even while its artwork is settling; hover growth and input admission still wait for travel and pending-drop ownership. Overlays, pointer exit and teardown retire hover. The dismissible background around Item Detail and the Board cheat picker shows a return arrow for going back to the Board. Only the exact backdrop target uses it; panel contents retain their own cursor, and exiting Item Detail no longer offers return. A pending picker may still close while its admitted spawn completes independently. After a right-button drag crosses the camera's pan threshold, it crossfades to the centered move cross; release, cancellation, blocking and camera teardown restore the current gesture cursor. An admitted Item drag uses a right-hand pinch with its hotspot between the fingertips; release and cancellation publish the canonical hover target before clearing the drag cursor. Released drops then show Wait over the canvas until confirmation settles and restore canonical hover afterward; cancellation returns directly to the current hover without a Default interlude. Source removal, blocking and teardown also clear it immediately. While any released drop generation still awaits confirmation, only its canvas shows Wait; a new drag or pan can override it without waiting or changing admission. While dragging, the engine drop preview selects two large magic sparkles for Merge, circular exchange arrows for Swap, and a prohibition symbol for Reject. Ordinary Move and same-location drops keep the pinch. Edge navigation shows the direction of actual camera motion only while movement remains available; the stronger moving axis wins at corners, with horizontal ties. Priority is right-button Pan, Item drag/preview, the current DOM surface/control, edge navigation, Item hover, then Default. The opacity transition lasts 75 ms and does not delay input. The visible Wait artwork holds and flips by 180 degrees in a 2.4-second CSS cycle, including authored replacements, around its configured hotspot. Hidden or unselected Wait pauses; the soft shadow remains below the rotating artwork. Authored `cursors` slots independently override the pointer, pan, drag/drop and four edge-navigation built-ins, with their own image-relative hotspots. Settings provides one cursor size slider from 50 to 200% (24–96 CSS pixels), with 48 pixels as 100% and a passive preview. The global application preference survives restart independently of game saves and Serapacks. All images, artwork-relative hotspots, shadows and the Wait animation scale together and remain aligned to the same screen-space click point during the crossfade, independent of Board zoom. Custom cursor ownership covers only the Board and its overlays; other screens retain ordinary application cursors. Cursor presentation changes no hit geometry or command admission. The entire playable shell and its controls suppress native cursors; outside its viewport, ordinary application cursor presentation resumes.

Item `ui` controls player-facing presentation, **never engine production command admission**. `direct` keeps the item visible and draggable on the Board. A plain click enqueues one run of its effective Default manual line through ordinary admission. With no Default line or unavailable admission, the click does nothing; it never selects another line or falls back to Detail. Modifier clicks retain their enqueue/queue-fill intent without a Detail fallback. References from recipes, inputs, outputs and other Detail entry paths remain available and use the same independent Detail presentation as `simple`. Studio authoring remains unchanged.

Each Line independently selects `ui: "default" | "simple"`, with `"default"` as its schema default. In Default Item Detail, a Default Line shows inputs and a Simple Line hides only its input panel while retaining ordinary row/work controls. Simple and Direct Item Detail use their own simplified composition: both have one named start action; a Default Line additionally shows its inputs and description. Authored requirements, Autofill, consumption, rules and engine admission remain unchanged, and Studio/MCP retain the complete input data.

`simple` (the schema default) and explicit Detail references to `direct` share an independent presentation selected by the visible effective Default manual Line. `ItemDetailSimpleLine` shows Item facts and one button named after a Simple Line, directly below the description. It shows no recipe row or peer Lines. The action is unavailable when the current owner/Line cannot start or its owner is already producing; a rule blocker may explain it with its authored hint. A missing Default shows Item facts only. A hidden Default has no replacement action but may show a blocking rule's hint below the description, including when also disabled. The first blocking rule in authored order owns the explanation across Hide, Disable and unmet Enable rules; a first blocker without a hint does not reveal a later rule's hint. `ItemDetailSimpleDefaultLine` keeps the same large artwork and Simple facts, adds the Default Line's input cost below the Item title, and places both descriptions in the shared text scroller above the named action. Its inputs retain the ordinary delivery, withdrawal and live-state presentation in a horizontal strip without a scrollbar. Each exact recipe opens at the strip's center; fitting costs remain centered and overflow clips partial edge Items, softened by native edge fades and small side gutters. Native horizontal input and the pointer wheel scroll the strip; live slot changes retain its position. Four inputs fit the supported desktop layout; larger recipes remain an authoring tradeoff. Both Simple compositions share `ItemSimpleDefaultControls`; neither uses the Default composition, recipe rows, output backdrop, static duration, queue controls or Stop. Active work remains visible under the large artwork.

The Simple facts layout keeps its title, description, action and rule hint within the artwork's height. The description grows into the space left by the fixed title and controls, then scrolls with a visible native scrollbar. Every rule hint has a subtle separator above it, with or without an action button. The artwork shows timed active work first, remaining Units when their authored amount exceeds one, and lifetime otherwise. Board and Simple facts show Lifetime progress only after its remaining duration first falls below its authored duration; dormant conditional Lifetime has no progress bar. Unit counts show the remaining number when full and a remaining/total fraction after use.

`default` shows item information followed by visible manual Lines in one scrollable detail, without tabs. The first physical Line and its end marker reserve their native height at the bottom; the introduction fills the remaining viewport with artwork and a description that scrolls only after reaching that space. Additional Lines extend the same vertical scroll. Scrolling the introduction away reveals a pinned artwork and title without a unit count. Default detail and its description keep scrolling with hidden scrollbars, so overflow does not change their available width. With no visible manual Lines, it centers item information vertically and expands its artwork into the available space, without an empty-state message. A long title-and-description block shares the artwork’s top and bottom bounds; excess text scrolls internally. The artwork and text bounds animate together when the first Line appears or the last Line leaves. The information moves smoothly between centered and production layouts as Lines disappear or reappear while Detail stays open. In both interfaces, the description has a maximum height and scrolls internally; the title and controls stay outside that scroll. Both interfaces use the available modal width and height inside their displayed parent; production rows span the detail width, and overflowing content scrolls instead of shrinking to fit all Lines. Website frame scaling belongs only to the website and must never change the native Game or Studio layout. A gone item retains its artwork and facts but shows no input panel, progress, production lines, or action button. Engine production commands do not branch on the item's `ui`.

Item Detail observes every committed change, regardless of its initiator. Same-identity transformations retain the target. When the viewed item is removed, Detail follows the item occupying its last Board cell in the same Space after that commit; an empty cell ends following and later arrivals never revive it. The exact terminal snapshot supplies Gone facts. Logical following and terminal retention happen before React rendering, including batched replacement chains. Identity, definition and Gone changes coalesce in fixed 200 ms windows; later changes never extend a window. React ViewTransition crossfades the complete visible Detail over 320 ms for every interface combination, including a consumed blueprint followed by its replacement building. The modal frame stays in place and native scrolling retains its ordinary preservation and clamping behavior. Only one live content tree is mounted; the browser owns outgoing pixels, and React coalesces subsequent visual handoffs without a queue of intermediate panels. The deadline retains its exact projection until React commits it; ordinary live values update immediately. Superseded controls become inert immediately and cannot submit against the replacement. Closing or retiring Detail cancels its pending window; React owns animation cancellation and falls back to an ordinary update where native transitions are unavailable. Space navigation and Board Template replacement retain the closing behavior below.

For `simple` and `default`, a Board left click opens Item Detail. Shift+left click or middle click enqueues the effective Default line when it is visible and admission is available, and Ctrl+left click fills that line's queue; each shortcut falls back to Detail when the line is hidden, admission is unavailable or no Default line exists. Default enqueue and queue fill recheck visibility against the current Runtime. Hiding a selected Default retains its selection and already accepted work; direct exact-line engine commands keep their ordinary admission rules. Authors disable click production by leaving no Default line.

Input thumbnails combine their amount or availability state and any displayed distance in one badge, separated by a centered dot. A full slot shows only a checkmark, retaining the badge's minimum width. Their artwork keeps its authored colors at every fill level; full slots retain a subtle opacity reduction. Unit requirements are informational: they show a tooltip, and clicking them neither changes inputs nor activates their recipe row. Their cursor is the ordinary arrow while the recipe action is available and Blocked while that action is unavailable, including during a running Job. This presentation does not disable otherwise admitted material delivery or withdrawal.

An authored rule-disabled Line has an inert control surface in both interfaces: no start, input delivery/withdrawal, default selection or work cancellation; no tooltips or hover feedback. Its whole surface presents the Blocked cursor. Its inputs retain their authored colors, dimmed. A disabled Line hides each entire input badge, including distance, quantity and status; an individual slot without available material still shows its badge. Missing material alone does not apply this rule-disabled presentation or prevent ordinary queue intent.

Explicitly opening Default Item Detail aligns its first visible Line below the pinned identity header, within the available scroll range, regardless of active or queued work. With no visible Lines, its introduction stays visible. Automatic successors, same-identity transformations and Gone transitions retain the open Detail's scroll position; shorter content naturally clamps it to its available range. Lines show their queued count and active work separately. Left-clicking Clear removes all pending requests for the selected line; right-clicking it removes only that line's last queued request by exact identity. Both leave its active job running. A separate Stop control cancels the displayed active job and consumes its committed material without refunds. Work controls appear in the order Stop, queued count/Clear, enqueue cue and duration/countdown.

Simple/Direct Detail exposes only the named start action, with ordinary input delivery and withdrawal when its effective Default Line has Default UI. Full `default` Detail presents all visible manual Lines, their Default selection controls and the complete job controls.

Default recipe artwork is a right-aligned thumbnail with the same size as its input icons. Default Lines place inputs and output in one inset row. The input strip starts at the left, fills the space up to the fixed output thumbnail and scrolls horizontally with hidden scrollbars and edge fades; long recipes do not wrap or widen Detail. A Line without artwork gives the strip the full inset width. It stays fully colored while idle, including when materials are missing or a rule disables the Line; active Jobs retain their color reveal. Clickable rows use an animated pink hover gradient when materials are available and a muted gray gradient when they are missing. This readiness projection includes the Line's own outbound material deliveries so it remains stable during autofill, but production admission waits for physical settlement. Default detail marks a clickable Line with a circular Play cue when its requirements are available, its owner has no active job and that Line has no queued request; otherwise it shows a circular queue-add cue. Both follow the row's existing enqueue action. Row activation and cues use canonical queue admission, including hard input and Unit requirements; missing concrete material can wait in the queue. Pending or unavailable rows show neither cue. No UI mode gives the player an item-removal command. After a committed change of the current Space or replacement of its Board by a Template, Item Detail disables its controls immediately and delays its exit animation until the Board transition has had time to settle, without returning focus to the previous Board; enqueueing a line alone leaves it open.

Player production commands are admitted by the same engine rules regardless of presentation mode. Players can enqueue only manual lines; Interval lines are admitted only by their scheduled pulse. Manual and periodic requests share ordinary queue order and capacity; neither receives priority over previously accepted runnable work.

### Termination modes

With item **`terminationMode: "loose-kill"`** (also the meaning of omission), existing production earns its step before interval pulses. An interval pulse tied to final lifetime may still attempt ordinary admission. Lifetime or Unit depletion then closes ordinary new intent. A selected termination line must pass input and admission checks and become an accepted request. An active old job may temporarily occupy the queue's last slot; one accepted termination request can wait beyond that capacity until the old job completes. Earlier accepted requests retain their queue order before termination work. The owner remains visible and occupies its Board cell through both jobs, then disappears when termination work finishes.

If the owner’s own job spends its final Unit and no termination request is accepted, it discards pending requests but remains visible on its Board cell until that job completes. Completion removes the owner before placing its output, so the first drop may occupy the freed cell; depletion is signaled at completion, in the same committed transition as visual removal.

If an already-running job reaches the terminal boundary for another reason and no termination request is accepted, the owner immediately leaves the Board and retains its identity and former Board origin only to complete that job and place its output. If idle and no termination request is accepted, the owner is removed immediately. Blocked placement retains completed work for retry.

With item **`terminationMode: "kill-switch"`**, lifetime expiry or Unit depletion cancels remaining owner jobs and queued requests after completions already earned at that boundary. One eligible `item-termination` line may then enqueue and run as an ordinary Job. Its completion removes the owner and uses forced-removal discard policy for output, reservations and unused stored inputs. Consumed inputs and spent units are not refunded; canceled jobs emit no line output. Incoming deliveries follow their ordinary return path.

Without an eligible startable termination line, the owner is removed immediately under the same policy, freeing its cell before reservations and unused inputs compete for capacity. A rejected terminal enqueue never commits the provisional abort/return losses made while considering a retained owner.

**Forced removal** places one identity per free Board cell. Each outcome creates as many separate items as fit; excess outcome is permanently discarded. Every reserved or stored input root either returns with its exact identity and passive owned state intact or is discarded together with that state.

Cancellation, removal, all placements, and all loss facts form one candidate Runtime and commit together with its events. No intermediate removal or partial placement is published. Unexpected failures abort the entire transition; they never become silent capacity loss.

`job:aborted` identifies the canceled job, owner, line and cause; `item:discarded` identifies the owner, canonical item, existing runtime identity when applicable, quantity, source and reason. Every such committed fact also emits a `game.removal` diagnostic independently of the bounded on-screen history. Renderer diagnostic delivery is batched and best effort; a full buffer drops its oldest records.

## Material ownership

Material input requires a `query` containing the exact canonical item selector and the Autofill distance. `any`, `self`, `close`, `near-close`, `near`, and `far` search relative to the owner in its Board space. Automatic source selection and displayed availability apply this query independently for each input, while allocating each source identity to at most one input and excluding the owner and busy producers. Already admitted deliveries and buffered material remain accepted when the owner moves.

Material recipes may accept another instance of their own definition or form reciprocal definition relationships, in either consume or reserve mode. These relationships do not create runtime ownership cycles: admission selects distinct direct Board roots, and runtime validation rejects actual cyclic identity ownership at commit and load. Mutually queued producers remain unavailable as material until their work is completed or cancelled; the compiler does not infer liveness from the definition graph.

Material ownership uses one of two modes:

- `consume`: the material stays intact while stored; start discards its passive owned subtree, moves only the inaccessible root into `job` scope, and completion destroys it permanently. Conversion does not spend its Units or start a terminal line.
- `reserve`: start moves the same live instance into `reserved` scope. Completion relocates it from the owner's current Board origin. The same identity and its passive owned state return to one free cell.

Delivery and input storage retain the material's runtime Default selection, including explicit `null`. Withdrawal and reservation return preserve that selection; consume start or permanent identity removal discards it.

Reservation returns resolve the surviving owner's current Board origin after line outcomes. If the Inventory containing the job at the start of completion or abort was destroyed during settlement, its still-detached reservations are destroyed instead, including their passive input trees and recursively owned rooms and work. This destruction wins even if the owner escaped to another live Board.

It emits removal facts but runs no terminal lines, refunds, or replacement outcomes, and never blocks waiting for capacity or falls back to the owner, player, or start space. A recycled numeric address with a different Inventory owner is not the original room. A full surviving destination remains an ordinary capacity failure governed by the existing strict or forced-overflow policy.

Neither mode remembers a historical Board cell. Each committed root retains its material input index so live requirements remain attributable. Job-owned material is inaccessible to generic mutations. A material input closes while its line runs.

**Right-clicking a buffered material** in Item Detail withdraws one exact item identity through ordinary existing-item placement and cancels pending requests for that owner and line in the same transition. Other stored inputs stay buffered; all outbound deliveries for that owner and line return, including targeted Autofill with no queued request. Committed job material cannot be withdrawn.

**Left-clicking a material slot** requests targeted Autofill toward its maximum (or all available matches when omitted) through the same source selection and delivery pipeline used by queue playback. It fills only that slot, accounts for buffered material and incoming claims, and creates no queue intent or job. The command rechecks an interactive Board owner, open lifetime and non-running line atomically; a full slot or an already selected queued cohort is a no-op and a partial slot retains the withdrawal action. This applies equally to consumed and reserved material. Items with a finite lifetime may enter material input and keep aging through input storage and active work.

When committed material reaches its Lifetime, the engine aborts its parent job and settles the selected `item-termination` line outcome immediately, without that line's inputs or runtime. It never refunds units spent at start. The same internal-item contract applies to Unit depletion.

For Board items, Lifetime and Unit depletion select the terminal line by weight after rule filtering and admit it as ordinary queued Job work. A loose-kill item lets existing work finish; a kill-switch cancels it. A blocked terminal outcome keeps the candidate transition uncommitted in loose-kill mode; kill-switch uses forced-removal discard policy. After a successful terminal pass, idle owners' queued requests are retried in global intent order against the resulting Runtime.

Cheat removal of an authored Board owner cancels its queued or running terminal Job and releases its stored input roots through canonical existing-item placement in the same transition. Other active or queued Jobs still prevent removal. Merge consume, remove, and replacement likewise cancel only terminal work when they remove the identity for another reason. Lifetime can also remove an item from an internal ownership location and derives its physical Board origin through that ownership chain. Any blocked release rolls the removal back.

## Units and completion

Units are an item capability available to every item: passive and manually operated resources use the same Item schema, and scheduled production adds Item.interval. A units input selects a Board item with a unit supply; it does not require a special item type. Only payers in the owner’s space are eligible, independently of the currently viewed space. Payers are ordered by Manhattan distance, row, column and runtime ID.

Authored `quantity` counts separate item instances; `units` is the finite supply inside one instance and can represent health, resource stock, or uses. Runtime items have no quantity field.

An item may author finite `units.amount`. Missing live `remainingUnits` means the fresh full amount. Input costs spend units from either the line owner (`self`) or the deterministic Board target of a units input (`target`). Queueing pays nothing.

Start reserves unit budget by runtime payer across the entire line, aggregates all costs per payer, and spends each payer once. Partial spending updates the same identity's remaining units. At zero, the item enters the shared terminal transition. Eligible Board items queue a selected `item-termination` line as normal Job work; internal material settles its selected outcome immediately.

With loose-kill, an owner that spends its final Unit on its own job retains its Board cell through that job even without an accepted termination request. An active owner reaching the terminal boundary for another reason retains its cell only if a termination request is accepted; otherwise it becomes a non-Board job owner with its original output origin. With kill-switch, the old Job is aborted. Idle external payers with queued work are skipped when the aggregated cost would fully deplete them.

Completion removes the ready job and consumed roots in one candidate, keeps reserved roots live, then applies this order:

```text
place optional line outcome
→ relocate reserved instances
→ evaluate terminal state of a now-idle owner
→ enqueue its selected terminal Job or remove it if none is eligible
```

A non-depleted owner, its stored inputs, and pending queue remain. An accepted terminal line runs through normal Job admission, runtime, and output settlement; it removes its owner on completion. A departed owner remains the origin of its already running job and is removed after that job settles, without another disappearance event. Any unit, placement, capacity, or return failure preserves the pre-completion state for retry. One blocked owner does not prevent independent owners from advancing.

## Outcomes and randomness

Item counts have no global per-definition cap or future-outcome reservation. Authored query conditions control production availability; outcome settlement still requires enough compatible placement space.

An outcome table contains one or more alternative sets. Each set evaluates its availability rules against the definition owner's captured origin and the pinned Runtime snapshot before selection. Available sets contribute their positive relative weights; exactly one is selected. No available set emits nothing and consumes no selection or quantity randomness; one available set needs no selection randomness.

Every roll in the selected set resolves in authored order: Guaranteed includes all eligible outcomes, while Chance shares one probability check across its entire outcome group. Separate Chance groups are independent. *There is no nested weighted selection or repeated draw.* Individual outcome rules run after set selection and chance resolution; rejected outcomes are discarded without replacing the set or rerolling.

### Ordered application and Move

An active player drag acquires a transient movement hold on that exact runtime identity. The item still occupies its original Board cell: queries, distances, production and incoming merges use that canonical location. Only its own Move outcomes are skipped, without consuming Move cascade allowance or choosing a destination; skipped Moves are not queued for release. Tick, jobs, Lifetime, Units and other interactions continue normally. Same-identity Merge replacement retains the hold and updates the item in the player's hand; removal ends the gesture. A successful drop releases the exact hold in the same transaction before applying drop outcomes. Cancelled, ignored, rejected or failed gestures release their hold without relocating or restoring an older item. Holds never enter saves.

Each roll first resolves into one complete ordered list, including concrete Item quantities, Move owner/range, fixed or previous Space destinations, owner/template identities for Inventory, and the concrete target space plus Template identity for every Template outcome, **before any outcome in that roll is applied**. An omitted Template `space` resolves to the captured outcome origin. Inventory allocation waits until its application, when the exact owner must still exist. One shared application boundary applies Item placement, Move, Space navigation, Template replacement, and Playlist selection in authored order. This boundary is per roll, not an aggregation across rolls, operations or Tick.

Item outcomes own quantity, placement, an optional explicit world `space` and optional drop-origin `position`; Move outcomes own a non-self Chebyshev range and select uniformly from empty or mergeable cells in their owner's current Board, resolving source-owned explicit merges before target-owned Space merges; Space outcomes own the navigation destination; Template outcomes own the selected template and optional authored target space; Playlist outcomes own an optional named playlist UID, with omission selecting the global pool. All five own availability rules. Playlist commands change only the canonical background selection. The last applied selection wins; selecting the current playlist is a no-op, and a later settlement failure rolls the change back with the entire transaction.

A Move into an empty cell preserves the runtime identity and its state; a Move into an occupied eligible cell settles the authored directional merge. With no legal destination, Move changes nothing. A receiver whose transport destination has no free cell is not a legal Move destination: its provisional room initialization is abandoned and Move tries remaining candidates without replacement. This rejection is distinct from capacity failure in target effects or authored merge output, which still blocks and rolls back the owning settlement. Direct player transport retains its ordinary placement rejection.

Every successful Move emits `item:moved` with its selected source and destination cells; an empty-cell Move also emits `item:placed`, while an occupied-cell Move emits `item:merged` so both Move and Merge SFX remain assignable. Reentrant Move merges cannot revisit the same source, target and rule within one nested settlement.

Existing lifecycle settlement and pinned rule snapshots remain authoritative. Outcome application also retains the live ownership from before its settlement effects, independently of the pinned condition snapshot. If an Inventory created earlier in the same transaction is destroyed, later outcomes anchored there are skipped rather than recreating its address as an ordinary Space. Conditions are not re-evaluated against the intermediate draft.

> **Outcome interaction work bound:** Each outermost Move or positioned Item merge starts one invocation-local allowance of 128 interactions. Move evaluations and matched positioned Item merge attempts share it, including siblings in nested merge and terminal outcome tables.

Once exhausted, further nested Moves do nothing and positioned Items retain their ordinary placement without attempting another merge; remaining outcomes and admitted merge cleanup still settle in order. The allowance is never persisted or shared with a later independent interaction. Rejection or interruption discards the draft and its allowance, so retries start fresh. This deterministic work bound is not a wall-time timeout or a cap on the live item population.

Randomness derives from stable canonical identities and explicit algorithm versions, never Tick or wall time. Historical seeded results are not a compatibility promise; retry determinism and independence from Tick grouping are. Unchanged blocked start/completion/expiry retries therefore resolve the same rolls and placement order.

Each surviving merge definition owner also persists a `mergeSequence` cursor (omission means zero). The owner is the source for explicit merges and the receiver for Space merges. Every successful merge advances its owner cursor once; a rejected or interrupted transaction never advances it. Player and Move-initiated merges use the same seeded merge stream. Merge outcomes use the incoming cursor, so repeated successful `use` actions draw fresh results while preserving the owner identity. Save/load and same-identity target replacement preserve the cursor.

Placement-triggered merges derive versioned substreams from the enclosing settlement's deterministic gameplay stream. Nested merges and terminal selection/outcomes inherit this policy for that invocation, so fresh unpublished Item UUIDs cannot reroll a rejected retry. Ordinary player and Move merges outside that ancestry retain their identity/cursor seeds.

## Placement and merge

One Board placement policy serves ordinary drops, line outcomes, reserved-instance relocation and stored-input release:

```text
apply Board placement strategy
→ select empty locations
→ place one identity per cell
→ require the complete quantity
```

Initial placement uses exact authored Board cells. Runtime Item outcomes without `space` choose empty cells nearest-first around the physical origin. An explicit `space` uses the same return-portal drop origin policy as receiver-owned transport: prefer present portals pointing to the captured physical origin Space, then present `previous` portals, then the destination Board's center cell (`floor(width / 2)`, `floor(height / 2)`), even when the explicit destination equals the origin Space. Optional `position: { x, y }` with explicit `space` and `drop` overrides that policy: it is a zero-based search origin, not a reservation or exact-placement requirement. Occupied origins use the ordinary nearest-empty search. Authoring validates the initial destination dimensions; if a later Template changes those dimensions and the origin lies outside the current Board, placement still searches the current Board from that origin with ordinary capacity and overflow rules. Dimensions come from the target's active template or project fallback. Placement uses the evolving draft and does not navigate the player. `random` chooses a fresh Board origin for every resolved outcome item, including occupied cells. An Item outcome never falls back from its selected Board to another Space. Every existing item return preserves its identity and needs one empty cell. Ordinary placement requires enough cells for the complete outcome or return; a capacity failure rolls back the owning mutation.

An Item outcome with explicit `position` first completes ordinary placement for its entire quantity, including the existing capacity and overflow policy. It then visits those spawned identities in placement order and checks only the originally addressed cell in the evolving draft. A different Board identity there receives the standard directional merge: the new item is source, source-owned rules win before receiver-owned Space transport, and no matching rule leaves placement unchanged. It never swaps or searches nearby occupants. A missing, destroyed or transported-away source is skipped. Matching-rule rejection rolls back the entire owning settlement; ready Jobs and terminal work retain their ordinary local retry boundary. A full Board still rejects before merging even if the merge would consume the new item. Item outcomes without `position` retain ordinary placement alone. Successful placement-triggered merges emit `item:merged` with `via: "placement"`; all placement, nested lifecycle effects and events publish together from the final Runtime.

### Directional merge

Directional merge is one canonical gameplay command. The source item owns ordered rules; **the first exact target selector wins**, and reverse matching is never inferred. One source item is consumed, used, or has a unit spent through source `spend`; one Board target is kept, removed, replaced, or has a unit spent through target `spend`; and optional Item outcome uses ordinary placement from the target's captured Board location, including when the target is removed or replaced. Merge outcome rules use that same target origin against the pinned condition snapshot. Outcome ownership stays with the source (or receiver for Space transport), so Move and Inventory outcomes retain their existing owner identity; each participant's terminal line keeps its own origin.

Replacement retains the target identity and its cell. Replacing a finite-lifetime target discards its remaining lifetime and initializes the replacement's own canonical state. `use` preserves the source without spending units. After target effects and merge outcome, a surviving source still at its captured origin is dropped through ordinary existing-item placement, anchored at the target's captured Board location. Its original cell becomes available to that relocation; a nested Move that already relocated the same identity keeps its settled location, and a Template reset that removed it never resurrects it. This relocation preserves identity and emits `item:placed` with the target as origin.

Player- and Move-initiated `use` both retain the source's schedule, Units, Default selection, stored inputs, and outbound deliveries through that existing-item relocation. Active or queued production still blocks either use through ordinary idle-owner admission. Each `spend` spends one real unit from its participant and enters the shared terminal transition when the last unit is spent. A depleted source returns buffered inputs from its physical Board origin; a blocked return rolls the whole merge back.

Source action, target effect, outcome, return, validation, and events **commit together**. If the source action itself destroys the selected target through recursive Inventory removal or a terminal Template, that destruction supersedes the target effect and remaining merge outcomes. The operation retains those destruction facts without reloading the already removed target or resurrecting either participant.

**Receiver-owned transport** applies when no explicit source rule matches: the receiving item may own one `space` action merge without a target selector. It transports the original dragged identity and its owned state to the nearest available cell in the authored space. The drop origin is chosen uniformly among present destination Board items whose first Space merge points back to the incoming item's physical source Space, including an already bound Inventory destination. If none exist, present items whose first Space merge targets `previous` supply the origin instead; those anchors do not resolve player history. Without either kind of return portal, the origin is the destination Board's center cell (`floor(width / 2)`, `floor(height / 2)`). A sole anchor needs no selection randomness. The destination's active template supplies its dimensions, including a freshly initialized Inventory Space. Player drops and autonomous Move use this same policy, regardless of the viewed Space. A transport destination authored as `previous` still resolves from settled player navigation history; without history a player drop rejects and Move skips that candidate. It runs the same target effects and optional outcomes, with the receiver owning the outcome origin and random cursor. Transport itself does not navigate the player; a Space outcome still does.

Transport, target effects and outcomes commit atomically; unavailable placement rejects the whole interaction. A failed explicit merge never falls back to receiver transport, and failed receiver transport never swaps. Without either matching interaction, the two items swap.

A merge replacement may transform a target with partially spent units. When the result has units, it inherits the number already spent; a result with no units discards the old supply. A finite result with no units left after that transfer is rejected atomically. Replacement still rejects targets with owned production state such as stored inputs, active jobs or queued requests.

## Audio

`game.json.music.playlist` defines the initial global Music pool. Its entries are exact Music resource UIDs. `game.json.music.playlists` defines named pools; all their selected tracks are packaged alongside global and item-detail Music.

Native application entry starts the designated default Serapack's global pool after launcher sound preferences and package media are ready. Missing defaults, empty pools and audio failures remain silent without blocking startup. The document's `PackageAudio` owns one independently leased package mixer across launcher pages, tutorial, letter and installed Game presentation. The same package ID and content hash retain the actual media elements, track position and shuffle state. Selecting another Serapack or entering Studio retires the old mixer before replacement; opening My Games alone does not select another pack. Returning to the launcher with the same package retains the current background selection. A newly attached Game applies its canonical saved playlist before first unlock, or through the existing crossfade if the mixer is already playing. Retiring that Game stops its SFX and temporary detail music and revokes its controls without closing package background playback. Hosted Game and Studio retain their session-scoped audio. Autoplay denial retries on permitted pointer/key input and never marks the Music resource as damaged.

The canonical Runtime and saved State own optional `currentPlaylistUid`. Omission selects the initial global pool; a UID selects that named playlist. A Playlist outcome changes this value when its owning operation commits, independently of the Item or Space that requested it. The selection survives save/load and stays active until another Playlist outcome changes it. Missing named references reject config/save admission. Empty selected pools produce silence.

The audio mixer observes the committed selection, including the saved selection before initial unlock. A change draws a random track from the new pool and uses the ordinary two-slot crossfade. A handoff already fading finishes before applying the latest selection; superseded pending loads cannot take over the mixer. Selecting the same playlist leaves the current track and position intact. Audio selection and playback failures never alter gameplay randomness or roll back the committed command.

An optional item `music` resource UID temporarily requests its own track while its detail is open, without altering the selected background pool. The background track pauses with its position retained; opening another detail crossfades directly to its requested track. Closing the detail, or viewing an Item without its own music, resumes that background track if the playlist is unchanged. If a Playlist outcome changed the pool during detail music, the detail retains priority and its closing handoff instead crossfades into a random track from the new pool once that track is ready. Requests for the same detail track continue without restarting. Detail tracks begin at a fresh random position between 10–90% of their duration and crossfade to another random start after reaching the end; the selected background playlist retains its normal random playback policy.

SFX use their independent bounded voice mixer. Zero master or SFX volume skips new SFX loads and playback without queuing them for unmute. Music continues at zero gain so unmuting does not restart it. Each event retains one assigned SFX; per-cue variation is intentionally excluded. Sound-preference read failure logs a diagnostic and uses the default application mix without blocking startup or writing that fallback to storage.

Items with `ui: simple` or `ui: direct` suppress the entire job audio family: queued, started, autofill started, completed, aborted, and queue cleared. These committed gameplay events remain available to other observers.

Within one committed batch, `item:moved` owns that identity's relocation sound: its `item:placed` facts remain available to gameplay and presentation without additional placement SFX, including a Move-triggered merge return. Placements of other identities and Move-triggered merges retain their sounds.

Committed gameplay SFX play only for facts rooted in the currently presented Space at that commit. Each fact retains its physical Space at emission, before later movement, removal or ownership changes in the same replay. Owner-based and internally held facts capture this Space explicitly; Board-location facts already carry it. Audio never reconstructs event history from the two endpoint snapshots. Hidden Spaces continue simulating silently. Space navigation itself remains audible, and direct presentation SFX still follow visible player interaction.

Committed lifecycle events remain composable audio facts. Expiry and full unit depletion keep their own events. When the final visible item identity vanishes and its expiry, depletion, or authored removal outcome places no replacement, the same transaction additionally emits `item:disappeared`; configured outcome that rolls nothing or is fully discarded is not a replacement. An actually spawned lifecycle Item outcome suppresses only this additional event. A Space outcome is never an item replacement. Ordinary line outcome and released stored inputs are not lifecycle replacements. Merge source consumption and internal consumed production material do not emit disappearance because they are inputs to another surviving or replacement result.

## Game entry and tutorial

Serakki and Mini share a four-page player tutorial: directional Item interactions, an independently moving character, production through the ordinary Item detail, and travel between Boards through portals. Its embedded Boards use real gameplay sessions, Items, controls and default cursors. The practice configuration is checked by TypeScript against the canonical completed config types; it is not untyped data admitted only by a runtime parse. These disposable sessions cannot read or write the selected Serapack's saves and never acquire its installed Game resource.

Entry has two independent acknowledgements. The player's application preference `tutorialSeen` controls the four practice pages for a new game; Settings → Game exposes it as **Tutorial completed** and lets the player change it in either direction. Its changes save automatically. The exact save's monotonic `entrySeen` acknowledges the whole entry, including the authored letter. A save with `entrySeen=true` goes straight to gameplay regardless of the global preference; Settings cannot clear that save's acknowledgement. To replay entry, start a new game, with Tutorial completed unchecked if practice should also appear. Serakki and Mini share the global preference within the same player-preferences store; native system/Steam player roots and a hosted account retain their existing separate scopes, without additional synchronization.

Only the first successfully prepared real Board commits `entrySeen`, updates the global preference and flushes the ordinary save owner. Finishing practice, Skip, reaching the letter, failed loading and departure before Board readiness do not acknowledge entry. Main Menu remains available throughout the tutorial and letter; returning through it does not start the selected game. Board remounts and loading an acknowledged save never overwrite a manual global reset. A failed global preference receipt is diagnosed without invalidating gameplay; a failed actual save follows the existing Game save-failure policy.

The selected Serapack's nonblank `meta.introduction` is the final entry screen, rendered as scrollable Markdown with its authored translations. It appears only for a new or unacknowledged save, including a hard reset. Skip goes to this letter rather than acknowledging it. Ordinary scene remounts, Space changes and restoring an acknowledged save do not repeat it. An absent or whitespace-only introduction adds no empty letter screen.

The letter resolves `artwork:UID` and `image:UID` image sources through the selected package's scoped static media. Artwork occupies a square; Images preserve their original proportions within the letter's bounds. Missing or wrongly typed images display their caption or reference without preventing entry. These decorations acquire no selected-game Runtime or save writer.

For an unacknowledged save, entry owns only static package presentation and isolated practice sessions before **Enter world**. A read-only save admission can bypass entry for an acknowledged Current; it does not create a session or authorize recovery/deletion. A New Game intent ignores the previous save's acknowledgement. Entry creates no selected-game session, Board or save writer, so reading time cannot advance that game. Enter admits the ordinary installed-game load once; a fresh state initializes its world during bootstrap, while an existing save hydrates its saved state. Without a letter, finishing or skipping practice enters directly; when practice is globally completed, a package without a letter starts directly. Leaving entry retires its media leases and practice sessions. The Studio's live Board does not mount this player entry flow.

## Cheats, save, and presentation

Cheat availability is application preference; enabled cheat state, including Speed up, is Runtime state. A fresh Studio Board enables cheats with Default authored timing.

With cheats enabled, Backspace or Delete removes the actively dragged Item through the Cheat
command. Text editing, Ctrl/Alt/Meta, key repeat and an ordinary press do not admit removal.

Speed up uses the fixed shared `GameplaySpeedUpMultiplier`, passed by Game and Studio composition into the session and Tick. Tick requests one unchanged 100 ms simulation step at a wall-time cadence derived from the multiplier. Each accelerated wake publishes at most one step; when computation or the host falls behind, excess accelerated wall time is discarded rather than accumulated into catch-up bursts. The next wake accounts for computation time and always yields to the host.

Thus the configured acceleration is *a target under load, not a guarantee*; normal-speed elapsed-time replay stays complete. Switching the option does not advance or settle gameplay by itself. The multiplier is not player-configurable; individual domain timers do not read the shared constant.

**Hard reset** is renderer lifecycle: discard the exact Game without final save, clear its complete save set (Current, Manual, and all checkpoints), then acquire a fresh Game. It is not an authored item command.

Serializable State contains canonical world time, items with their optional inventory bindings, deliveries, jobs, queues, current space, optional previous space, and gameplay cheat state—not wall-clock timestamps, Tick observation cursors, transient events, or UI state. Hydration strictly validates the current shape and invariants. Matching-major compatibility is defined only by [`VERSION.md`](VERSION.md).

Hydration and Runtime commits admit only world addresses 0–9999 or Inventory addresses 20000–29999 owned by one live item and initialized with an active template. This applies to current and previous Space, active-template metadata, Board locations, Delivery origins and return origins, and departed Terminal origins. Unmapped world Spaces remain valid independently of the loaded configuration.

[`src/game-event`](src/game-event) owns strict transient facts projected from already-applied transition results. Event-only commits do not mutate Runtime. Transition subscribers observe current-plus-tail, while event subscribers discard that current replay. Slow presentation callbacks cannot delay Runtime, Tick, save, or another subscriber. A failing callback cannot roll back or stall its triggering commit or peer delivery; afterward, the existing fatal session fail-stop applies.

Committed gameplay feedback may trail canonical Runtime and may redirect, shorten, collapse, or skip choreography. It never determines readiness, validity, placement, queue/job state, Tick progress, save, or event publication; a new subscriber never receives old events merely because another surface is still animating them. Explicit Game Menu playback pause is separate from this feedback choreography.

Do not add queue reordering, wall-clock job timestamps, reverse reservation history, partial outcome, passive-storage production, or gameplay truth reconstructed from UI/events without an explicit new product design.

Production jobs never dim item artwork. Timed jobs project production progress; instant jobs preserve the item’s lifetime indicator without flashing a production state.


Installed games keep Current, a separate Manual save, and independent 5-minute, 30-minute and 4-hour checkpoints. Current autosaves changed gameplay every five minutes and flushes immediately on ordinary session finalization; explicit Game Menu Save writes only Manual immediately. Abrupt browser-tab closure may lose changes since the last successful save. On the local desktop/headless backend, opening a new Game or Studio tab replaces the previous application session; its unsaved progress is discarded without a final save. Hosted Game and Studio may run concurrently and do not retire each other's document session. A browser may notice this on its next backend request, while the backend immediately rejects writes from the obsolete session. Checkpoint intervals use real elapsed time and persisted snapshot timestamps, unaffected by Speed up. Each missing checkpoint is initialized on the first successful Current save; only due checkpoints are replaced on later saves, including after restart or a long gap. These are refresh intervals, not exact historical ages.

Game Menu Settings and Cheats open local cards above the retained, inert menu. The Board route and exact Game remain mounted; gameplay stays paused until the whole menu finishes closing. Game/Sound tabs and admitted native development controls reuse the same settings model and presentation as launcher Settings. Back and Escape close only the active card and return focus to its own menu button. Each card retains its synchronous menu action claim, so lower menu commands and F5/F9 cannot run behind it. Preference commands keep their existing acceptance and persistence owners across card closure. Cheats keeps its exact-save mutation owner and synchronously refuses Back while a mutation is pending, including before React renders that pending state. Availability revocation waits for accepted mutations before closing only the card. Neither card adds history or unmounts the Board. Launcher Settings remains independently routed.

Game Menu Load opens a dedicated card view inside the same paused menu. It lists every slot, including unavailable ones, with both the relative age and exact local saved-at time of each available save. Back, Escape and clicking its background return to Game Menu without resuming gameplay; the hidden menu cannot receive input. Each opening reads fresh slot metadata, and a recoverable read failure offers Retry without discarding the live session. Closing or replacing Game retires the previous read. F5 and F9 retain the existing save and quick-load command admission while the selector is open. Loading validates the selected save against the installed game's compatibility and runtime rules before discarding the live session. It restores the pinned selected snapshot as Current without first saving the abandoned world or rotating checkpoints. Normal startup still uses Current, with no silent fallback. Studio Board sessions remain ephemeral.

In the installed game, F5 writes Manual and F9 loads Manual through the same menu command and restore lifecycle. Held-key repeats and overlapping save/load actions are ignored. Missing Manual is reported without leaving the current game.

Applying a board template publishes its committed space and template identity. Presentation reveals the visible board’s items in reading order using the ordinary space-entry animation. This visual sequence does not delay or replay engine work.
