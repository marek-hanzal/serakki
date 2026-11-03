# Lines, Production and timers

## Lines

Hint: Line Definition, Production Binding, Default Production, Job Queue

An Item owns standalone Lines with a name, description, availability Conditions, inputs and Outcomes. A definition has no duration, Default, Artwork, player interface, visibility or Influences. Optional `production: { maxQueueSize, lines }` supplies manual uses: each row has its own immutable `uid`, local `lineUid`, `runtimeMs`, Default, Artwork, visibility, interface and Influences. Several uses can share one definition. Interval and Lifetime instead reference local Lines through `{ lineUid, weight }` pairs, with each weight owned by that consumer; those references add no work duration or Production settings.

An optional Reaction binds an Item-local Condition to a weighted pool of local Lines: `{ uid, title, conditionUid, lines: [{ lineUid, weight }] }`. For example, a lever can watch for a nearby marker and choose an eligible Line that changes the room. A true Condition opens an armed activation. It waits until one chosen Line succeeds or returns no-op; missing inputs or a blocked Outcome leave it pending for a later fixed step. False cancels/rearms it, while a completed activation does not repeat merely because the Condition stays true. The pool must contain at least one Line, with each local Line listed once. Candidates can consume direct Board materials, check Reserve presence or pay a Counter, with no Job or delivery. Fresh instances start armed; saved activation state resumes without dispatch during load. Two Reactions sharing Lines still have separate immutable UIDs and activation state.

For visible Production rows on a `default` UI Item, choose fitting Artwork for the row's `artwork` field. It gives that Production use a visual backdrop in Item Detail. The shared Line definition has no Artwork.

Production `ui` is independent of Item `ui`. Default shows inputs; Simple hides that panel while retaining all requirements and normal work controls. The definition supplies its title, description, inputs and Outcomes; the Production row supplies Artwork.

Mark a Production row Default when it is the intended engine selection. The Default Production trigger follows that effective selection. At most one row is authored Default; a standalone Line has no Default flag.

Only Production owns Jobs, queued requests, material buffers and Autofill deliveries. Its requests can wait for missing materials, and `production.maxQueueSize` counts active and pending work across the owner. A zero-duration Production still uses normal dispatch and settlement. Timer consumers instead select input-ready Lines and pay their immediate inputs atomically with Outcomes. An unavailable or blocked Interval attempt consumes that pulse; it never creates a waiting request, Job, buffer or delivery. Lifetime fires once at positive-to-zero and does not remove its owner or retry at zero. Explicit Outcomes decide what that reaction changes.

Order is `{ type: "order", target: { type: "query", query: { selector: { type: "item", itemUid: targetItemUid }, distance: "near-close" } }, productionUid, enable, disable }`, or `target: { type: "self" }` for the actual Item subject. Choose an exact Production UID from that target's `production.lines`; several uses may share one Line with distinct durations/settings. Groups, bare Line UIDs, timer/Reaction uses and Default selection cannot address this action. Self belongs to the actual Apply/Receive participant, not the author; every possible subject must own the selected Production. Space Lines support query Order but have no Self Item.

One Order tries current physical candidates in reach from the captured physical origin, nearest first with deterministic ties, and uses ordinary player enqueue admission on each. An expected rejection such as full capacity, unavailable Conditions or unaffordable Counter tries the next candidate. The first acceptance appends exactly one ordinary intent; nobody accepting blocks the whole owning attempt. Missing Material supply remains queueable, Autofill and Jobs follow normal Production lifecycle, Counter affordability is checked at enqueue and payment happens only at start. A Reaction can consume its order ticket and enqueue atomically; a later blocked sibling also rolls both back. Waiting Reactions retry against current Runtime. There is no priority, queue fill, recursive Tick, extra queue pass or completion wait. Invalid references and engine errors are errors, never silently skipped candidates. Graph `order-outcome` is an exact command reference, not an Item-producing relationship.

Use `consume` for ingredients: completion or abort destroys them without automatically firing their Lifetime reactions. Use `reserve` for tools: the same instance returns near the producer, so leave a free cell or completion waits.

## Item Lifetime and Interval

Hint: Interval, Lifetime

`interval: { intervalMs, lines }` and `lifetime: { durationMs, lines }` each contain only a duration of at least 100 ms and a unique ordered pool of local `{ lineUid, weight }` references. Their clocks continue in ordinary held storage, independently of Line availability, while the exact identity remains alive. A Condition on a candidate Line does not pause either clock.

Each Interval pulse chooses one eligible Line by its reference weight and attempts it atomically. Item and Space timers filter candidates by Conditions and immediate input readiness. Selected Material and Counter costs are paid atomically with Outcomes; unavailable candidates spend nothing. If no Line is available or the chosen attempt is blocked, that pulse is skipped without a fallback choice, partial result, queued request, Job, buffer or delivery. A pulse outside the Board earns no catch-up work.

Lifetime fires only on its positive-to-zero transition. It chooses and attempts one eligible Line once, with the same atomic immediate-input boundary. An unavailable or blocked timer attempt consumes the event; remaining at zero never retries it. The owner remains unless an explicit Outcome removes or transforms it. Its Interval continues and its Production stays open under their own requirements after Lifetime reaches zero. There are no death scans, termination modes, work-draining phases or automatic removal at zero.
