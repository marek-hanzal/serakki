# Lines, Production and timers

## Lines

Hint: Line Definition, Production Binding, Action Production, Immediate Start

A Line defines a name, description, inputs and Outcomes. The Production capability owns its timed Production Lines. Each Production Line carries its recipe, UID, work duration, optional Artwork, interface, availability and visibility. Intervals each own a duration and direct Outcome plans.

An optional Reaction binds an Item-local Condition to direct Outcomes in `sequence`, `roll` or `roll-set` form. For example, a lever can watch for a nearby marker and change the room. A true Condition opens an armed activation. The optional plan Available Condition must pass, and all selected Outcomes settle atomically. An unavailable plan or blocked Outcome leaves it waiting for a later fixed step. Success or no-op completes the activation. False cancels/rearms it; a completed activation stays settled while true. Fresh instances start armed, and saved activation state resumes without dispatch during load. Each Reaction retains its own identity and activation state. Reactions have no Lines, Material/Counter inputs or Lock; reusable requirements use ordinary Available Conditions.

A Production Line can select Artwork for its visual backdrop in Item Detail. This Artwork assignment belongs to the timed Line.

A Production Line’s `ui` is independent of the Item interface. The **Detailed** interface (`ui: "default"`) shows inputs. **Simple** hides that panel while retaining the requirements and normal work controls.

Choose **Item interface → Action** to show the Item’s single recipe as one action, or **Primary activation → Action** to start it directly on click. Either choice requires exactly one Production recipe. For multiple recipes, choose **Production** interface and **Open** activation; the player selects an exact recipe. No recipe is a fallback or favorite.

Only Production owns paid Jobs. A manual action or Order starts immediately when the owner is idle, Available and Run while pass and the complete recipe is ready. It atomically pays Counter costs and consumes materials, or refuses without retaining a request. Every Job, including zero-duration work, completes during a later eligible Tick; blocked output retains the paid Job. Interval outcomes remain atomic; a refused start consumes that pulse and retries only at the next period.

Order is `{ type: "order", target: { type: "query", itemUid: targetItemUid, distance: "near-close" }, productionUid, available? }`, or `target: { type: "self" }` for the actual Item subject. Choose an exact Production Line UID from that target's `production.lines`. Order addresses a specific Production Line by its exact identity. Self belongs to the actual Apply/Receive participant, not the author; every possible subject must own the selected Production.

One Order tries current Board candidates in reach from the captured physical origin, nearest first with deterministic ties. It immediately starts the first idle candidate with passing Available and Run while and complete material/Counter inputs. Nobody ready blocks the whole owning attempt. Start and sibling Outcomes commit atomically; a later blocked sibling rolls payment and work back. Waiting Reactions retry under their existing activation policy; Intervals try again at their next pulse. Order only starts paid work; zero-duration output also waits for a later eligible Tick. Earlier Orders cannot provide outputs to later siblings of the same attempt. Invalid references and defects retain their error channel. Graph order-outcome is a command reference, not an Item-producing relationship.

Material inputs always consume ingredients. Successful Production start pays all Counter costs first and destroys the complete selected Board cohort and its Inventories atomically with the Job. Failure leaves every identity and Counter unchanged. A paid Job never consumes or charges again, including output retry and cancellation. Reusable tools use ordinary Range Rules in Run while when they must remain present, or Available for start-only presence. They stay on the Board, may be busy, and may serve multiple Lines. Losing a tool pauses ongoing work; any matching replacement resumes it, without retaining its identity.

## Item Intervals

Hint: Intervals, periodic, phase, UID

`interval` is an ordered array of `{ uid, intervalMs, ...action }`. Each period is at least 100 ms. An action uses a direct `sequence`, `roll` or `roll-set` Outcome plan, with optional direct Available Condition. Every entry repeats; conditions never pause its phase.

Each pulse is one atomic attempt. Weighted Outcome sets filter their Available Conditions before drawing one alternative; blocked or unavailable work leaves no partial changes and tries again next period. An Interval owns no Job or catch-up debt; an Order leaf may start ordinary paid work synchronously. No pending Production request is retained.

Each exact Item identity saves a phase and random ordinal per Interval UID. Due entries run in authored order and see earlier settled actions. Remove/Replace/reset retires later work from the old owner. A fresh phase is another Item definition: dry seed → watering Apply/Receive → growing seed with a growth interval → plant through Replace.

A physical order ticket may be consumed as a recipe input, or own a Counter that the Production pays exactly once per successful start. An exhausted ticket can remove itself through its own Reaction. A reusable automation marker can gate an Interval with Order Self; no idle Rule or repeated Reaction semantics are required.
