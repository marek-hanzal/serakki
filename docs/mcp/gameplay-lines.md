# Lines, Production and timers

## Lines

Hint: Line Definition, Production Binding, Action Production, Immediate Start

- `production.lines[]` holds an Item's recipes: `{ uid, title, description?, input, outcome, runtimeMs, ui?, artwork?, available?, runWhile?, visible? }`.
- `input[]` entries are `{ type: "materials", query: { selector, distance }, quantity }`: an exact number of matching Board Items consumed at start.
- `outcome` is an Outcome plan (`gameplay-outcomes`); an empty sequence consumes inputs and does nothing else.
- `runtimeMs` is fixed work time in whole milliseconds, captured at start.
- `ui: "default"` shows the input panel; `"simple"` hides it but keeps the same requirements.
- `artwork` is an optional Artwork UID shown as the recipe's backdrop in Item Detail.
- One recipe + Item `ui`/`trigger` `"action"` makes a one-click action. Several recipes need `ui: "production"`; the player picks one. There is no default recipe.

## Gates

Hint: available runWhile visible gate Condition pause

- `available`: Condition checked only when work starts.
- `runWhile`: checked at start and throughout; work pauses while false and resumes when true.
- `visible`: only hides the recipe from the player.
- Omitted gates always pass. Each is a Condition UID on the same Item (`authoring-logic`).
- Reusable tools: require their presence with a `range` Rule in `runWhile` (must stay) or `available` (start only). Tools are not consumed, may be busy elsewhere, and any matching replacement resumes paused work.

## Jobs

Hint: Job start paid work Tick complete blocked output

- An instance runs at most one Job. A start needs an idle owner, passing `available` and `runWhile`, and every input present now.
- A start atomically consumes all inputs (destroying them and their Inventories) and creates a paid Job. Refusal changes nothing and leaves no pending request.
- Every Job, even `runtimeMs: 0`, completes on a later Tick. If its outcome is blocked (e.g. no free cell) the Job stays and retries; it never charges again.
- Cancelling a Job (Board debug) refunds nothing.
- Counters are never recipe inputs. To spend one, gate on it and add a negative Counter Outcome; a recipe's Outcome applies at completion, not at start.

## Order Outcome

Hint: Order productionUid start remote Production automation

- `{ type: "order", target: { type: "query", itemUid, distance }, productionUid, available? }` starts a recipe on a nearby Item; `target: { type: "self" }` uses the current Self.
- `productionUid` must be a recipe on every possible target.
- Candidates are tried nearest first; the first that can start does. If none can, the whole owning attempt is blocked.
- Order only starts paid work; its output appears on a later Tick, never for sibling Outcomes in the same attempt.

## Item Intervals

Hint: Intervals, periodic, phase, UID

- `interval[]` entries are an Outcome plan plus `{ uid, intervalMs, available? }`, e.g. `{ uid: 1739204658, intervalMs: 30000, type: 'sequence', outcome: [{ type: 'replace', itemUid: spoiledUid }] }`.
- `intervalMs` is at least 100. Every Interval repeats forever on its instance; nothing pauses its clock.
- Each pulse is one atomic attempt. A false `available` or a blocked Outcome consumes the pulse; the next period tries again. There is no catch-up.
- Success never disables an Interval. To stop, Remove or Replace the owner, consume a token Item, or gate on a Counter or other state.
- Due Intervals run in authored order and see earlier results. New instances start their own timers.
- Intervals own no Job and have no inputs; use Order to start paid Production.
- A behavior phase is another Item definition reached by Replace, e.g. dry seed → (watering Apply) → growing seed → (growth Interval Replace) → plant.

## Order Items, tickets and automation

Hint: ticket Order Item automation Counter Units consume order-driven production progression

- A product request can be a physical Order Item consumed as a recipe input (corn Order + water + seeds). Nothing starts until everything is present; a failed Interval Order leaves the Order Item and retries next pulse.
- A ticket can instead carry a Units Counter: its Apply/Receive or gated Interval Orders a factory, and a sibling Counter Outcome decrements Units. An Interval gated on zero Units removes the exhausted ticket.
- An automation marker Item can gate a factory's Interval that Orders Self; a busy factory just consumes that pulse.
- Progression: manual Production → tickets → automation markers.
