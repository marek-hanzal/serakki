# Lines, Production and timers

## Lines

Hint: Line Definition, Production Binding, Default Production, Job Queue

A Line defines a name, description, inputs and Outcomes. The Production capability owns its queue, timed Production Lines and optional authored Default. Each Production Line carries its recipe, UID, work duration, optional Artwork, interface, availability, visibility and Influences. Interval and Lifetime each own a duration and either direct Outcomes or an ordered pool of weighted Line candidates. Reactions use the same weighted candidate shape.

An optional Reaction binds an Item-local Condition to its weighted pool of `{ uid, title, description?, input, outcome?, weight, available? }` candidates. For example, a lever can watch for a nearby marker and choose an eligible Line that changes the room. A true Condition opens an armed activation. It waits until one chosen Line succeeds or returns no-op; missing inputs or a blocked Outcome leave it pending for a later fixed step. False cancels/rearms it, while a completed activation does not repeat merely because the Condition stays true. The pool must contain at least one Line, with each local Line listed once. Candidates can consume direct Board materials, check Reserve presence or pay a Counter, with no Job or delivery. Fresh instances start armed; saved activation state resumes without dispatch during load. Each Reaction has its own identity and activation state.

A Production Line can select Artwork for its visual backdrop in Item Detail. This Artwork assignment belongs to the timed Line.

A Production Line’s `ui` is independent of the Item interface. The **Default** interface shows inputs. **Simple** hides that panel while retaining the requirements and normal work controls.

Select **Default** on the intended Production Line. Studio sets `production.defaultLineUid` to that row’s UID and clears it if the row is removed. The Default Production trigger follows the effective selection. A player can override it for one live Item. That choice belongs to Runtime and saves.

Only Production owns Jobs, queued requests, material buffers and Autofill deliveries. Its requests can wait for missing materials, and `production.maxQueueSize` counts active and pending work across the owner. A zero-duration Production still uses normal dispatch and settlement. Timer Lines select input-ready candidates and pay immediate inputs atomically with Outcomes. Direct timers apply their Outcomes in order. An unavailable or blocked Interval attempt consumes that pulse; it never creates a waiting request, Job, buffer or delivery. Lifetime fires once at positive-to-zero and does not remove its owner or retry at zero. Explicit Outcomes decide what that reaction changes.

Order is `{ type: "order", target: { type: "query", itemUid: targetItemUid, distance: "near-close" }, productionUid, available? }`, or `target: { type: "self" }` for the actual Item subject. Choose an exact Production Line UID from that target's `production.lines`. Order addresses a specific Production Line independently of Default selection. Self belongs to the actual Apply/Receive participant, not the author; every possible subject must own the selected Production. Space Lines support query Order but have no Self Item.

One Order tries current Board candidates in reach from the captured physical origin, nearest first with deterministic ties, and uses ordinary player enqueue admission on each. An expected rejection such as full capacity, unavailable Conditions or unaffordable Counter tries the next candidate. The first acceptance appends exactly one ordinary intent; nobody accepting blocks the whole owning attempt. Missing Material supply remains queueable, Autofill and Jobs follow normal Production lifecycle, Counter affordability is checked at enqueue and payment happens only at start. A Reaction can consume its order ticket and enqueue atomically; a later blocked sibling also rolls both back. Waiting Reactions retry against current Runtime. There is no priority, queue fill, recursive Tick, extra queue pass or completion wait. Invalid references and engine errors are errors, never silently skipped candidates. Graph `order-outcome` is an exact command reference, not an Item-producing relationship.

Use `consume` for ingredients: successful Production start permanently destroys their exact identities, passive owned state and Inventories without firing completion or Lifetime reactions. The Job is already paid; completion or abort neither consumes again nor refunds them. Unpaid Input/Delivery material remains alive and ages, while consumed material cannot spoil or count in later Conditions. Start gates keep their pre-start snapshot. Use `reserve` for tools: the same living instance stays exclusively held and returns near the producer, so leave a free cell or completion waits. Its Lifetime continues, and explicit reserved-tool removal aborts the Job.

## Item Lifetime and Interval

Hint: Interval, Lifetime

The Lines branches use `{ intervalMs, lines }` and `{ durationMs, lines }`. The direct branches use `{ type: "sequence", intervalMs, available?, outcome }` and `{ type: "sequence", durationMs, available?, outcome }`. Each duration is at least 100 ms. Their clocks continue in ordinary held storage, independently of Line availability, while the exact identity remains alive. A Condition on a candidate Line does not pause either clock.

Each Interval pulse attempts the configured action. A weighted pool chooses one eligible Line by weight. A direct sequence runs its Outcomes in order after its optional Available Condition passes. Item and Space timers filter candidates by Conditions and immediate input readiness. Selected Material and Counter costs are paid atomically with Outcomes; unavailable candidates spend nothing. If no Line is available or the chosen attempt is blocked, that pulse is skipped without a fallback choice, partial result, queued request, Job, buffer or delivery. A pulse outside the Board earns no catch-up work.

Lifetime fires only on its positive-to-zero transition. It attempts its configured action once with the same atomic boundary. An unavailable or blocked timer attempt consumes the event; remaining at zero never retries it. The owner remains unless an explicit Outcome removes or transforms it. Its Interval continues and its Production stays open under their own requirements after Lifetime reaches zero. There are no death scans, termination modes, work-draining phases or automatic removal at zero.
