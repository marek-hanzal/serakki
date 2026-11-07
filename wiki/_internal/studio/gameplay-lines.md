# Lines, Production and timers

## Lines

Hint: Line Definition, Production Binding, Default Production, Job Queue

A Line defines a name, description, inputs and Outcomes. The Production capability owns its queue, timed Production Lines and optional authored Default. Each Production Line carries its recipe, UID, work duration, optional Artwork, interface, availability and visibility. Intervals each own a duration and either direct Outcomes or an ordered pool of weighted Line candidates. Reactions use the same weighted candidate shape.

An optional Reaction binds an Item-local Condition to its weighted pool of `{ uid, title, description?, input, outcome?, weight, available? }` candidates. For example, a lever can watch for a nearby marker and choose an eligible Line that changes the room. A true Condition opens an armed activation. It waits until one chosen Line succeeds or returns no-op; missing inputs or a blocked Outcome leave it pending for a later fixed step. False cancels/rearms it, while a completed activation does not repeat merely because the Condition stays true. The pool must contain at least one Line, with each local Line listed once. Candidates consume Board materials and pay Counter costs with Outcomes, without a Job. Ordinary Available Conditions express reusable tools. Fresh instances start armed; saved activation state resumes without dispatch during load. Each Reaction has its own identity and activation state.

A Production Line can select Artwork for its visual backdrop in Item Detail. This Artwork assignment belongs to the timed Line.

A Production Line’s `ui` is independent of the Item interface. The **Default** interface shows inputs. **Simple** hides that panel while retaining the requirements and normal work controls.

Select **Default** on the intended Production Line. Studio sets `production.defaultLineUid` to that row’s UID and clears it if the row is removed. The Default Production trigger follows the effective selection. A player can override it for one live Item. That choice belongs to Runtime and saves.

Only Production owns Jobs and queued requests. Requests wait for a complete Board material cohort without claiming partial supply; `production.maxQueueSize` counts active and pending work across the owner. Zero-duration Production still uses normal dispatch. Immediate timer inputs and Outcomes commit together. Unavailable or blocked Interval attempts consume that pulse without a waiting request or Job. Intervals repeat at the next period; explicit Remove or Replace ends the Item phase.

Order is `{ type: "order", target: { type: "query", itemUid: targetItemUid, distance: "near-close" }, productionUid, available? }`, or `target: { type: "self" }` for the actual Item subject. Choose an exact Production Line UID from that target's `production.lines`. Order addresses a specific Production Line independently of Default selection. Self belongs to the actual Apply/Receive participant, not the author; every possible subject must own the selected Production. Space Lines support query Order but have no Self Item.

One Order tries current Board candidates in reach from the captured physical origin, nearest first with deterministic ties, and uses ordinary player enqueue admission on each. An expected rejection such as full capacity, unavailable Conditions or unaffordable Counter tries the next candidate. The first acceptance appends exactly one ordinary intent; nobody accepting blocks the whole owning attempt. Missing Material supply remains queueable, Board input payment and Jobs follow normal Production lifecycle, Counter affordability is checked at enqueue and payment happens only at start. A Reaction can consume its order ticket and enqueue atomically; a later blocked sibling also rolls both back. Waiting Reactions retry against current Runtime. There is no priority, queue fill, recursive Tick, extra queue pass or completion wait. Invalid references and engine errors are errors, never silently skipped candidates. Graph `order-outcome` is an exact command reference, not an Item-producing relationship.

Material inputs always consume ingredients. Successful Production start pays all Counter costs first and destroys the complete selected Board cohort and its Inventories atomically with the Job. Failure leaves every identity and Counter unchanged. A paid Job never consumes or charges again, including output retry and cancellation. Reusable tools use ordinary Range Rules in Available. They stay on the Board, may be busy, and may serve multiple Lines. Losing a tool pauses ongoing work; any matching replacement resumes it, without retaining its identity.

## Item and Space Intervals

Hint: Intervals, periodic, phase, UID

`interval` is an ordered array of `{ uid, intervalMs, ...action }`. Each period is at least 100 ms. An action uses a weighted `lines` pool or a direct `sequence`, `roll` or `roll-set` Outcome plan, with optional direct Available Condition. Every entry repeats; conditions and missing inputs never pause its phase.

Each pulse is one atomic attempt. Ready candidates are filtered before the weighted draw. Materials and Counter costs settle with Outcomes; blocked or unavailable work leaves no partial changes and tries again next period. No pulse creates a Job, pending request or catch-up debt.

Each exact owner identity/generation saves a phase and random ordinal per Interval UID. Due entries run in authored order and see earlier settled actions. Remove/Replace/reset retires later work from the old owner. A fresh phase is another Item definition: dry seed → watering Apply/Receive → growing seed with a growth interval → plant through Replace.
