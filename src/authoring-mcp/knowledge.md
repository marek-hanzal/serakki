# Core Model

## Items

Hint: Item Definition, Runtime Instance, Item UI

An Item definition sets behavior and presentation; each placed copy is an independent instance. Its Units, Clock, Inventories, and production state are not shared with other copies.

Item `ui` changes presentation only. Use `default` when players should see all Lines, and check whether titles reveal spoilers or jokes. Use `simple` for compact details; it still shows the effective Default Line's title and required materials, plus facts such as remaining Units.

## Spaces

Hint: Space, Board

Each Space is an isolated Board with its own contents. All Spaces continue simulating, including those the player is not currently viewing.

## Inventories

Hint: Item Instance, Space

An Inventory is a Space owned by one Item instance: two boxes never share contents. Each instance creates at most one room per Template UID, initialized on first use and preserved on later visits. Destroying the owner recursively destroys its Inventories and their contents. Nested or self-referential Inventories work because rooms are created lazily.

## Board Templates

Hint: Start Space, Template Outcome, Inventory, Board Capacity

A Board Template defines the size and Item layout used to create or remake a Space's Board. Assign Templates through `start.spaces`; the selected `start.currentSpace` needs one before Build. Other Spaces may use different Templates; unmapped ones start empty at the project's fallback size. Reusing a Template creates independent Items in each Space. An Inventory initializes from its Template on first use; later visits keep its contents.

A Template outcome can replace a Board or initialize another Space while the player is elsewhere. Replacement destroys that Space's Items and work, then creates fresh Items. Board area is a gameplay resource: leave cells for outputs, deliveries, returned inputs, and movement. A full Board can block an otherwise valid interaction; resizing with a Template can deliberately tighten or expand those possibilities.

# Operations

## Lines

Hint: Line Trigger, Default Line, Job Queue

An Item can own multiple Lines with separate inputs, runtime, rules, weight, and outcomes. Each Line has one `trigger`: `manual` accepts player requests, `clock-interval` joins selection at configured Clock pulses, and `item-termination` joins selection when finite Clock lifetime expires or Units deplete. Interval Lines need `clock.intervalMs`; termination Lines need finite `clock.durationMs` or depletable Units. Only manual Lines can be `default`, at most one per Item. Visibility controls what players see; availability rules control what can run.

Mark a manual Line `default` only when direct Board activation is intentional, such as an Item's sole or main action.

Manual requests can wait for missing materials and Autofill; no Units are spent until a Job starts. `maxQueueSize` includes the active Job and pending requests across all Lines. A Clock pulse with missing inputs is skipped, without a waiting request. On lifetime expiry or depletion, `loose-kill` lets accepted work finish before removal; `kill-switch` cancels it. Other removal, including Merge consumption, does not run a termination Line.

Use `consume` for ingredients: completion or abort destroys them without triggering terminal Lines. Use `reserve` for tools: the same instance returns near the producer, so leave a free cell or completion waits.

## Merges

Hint: Space Merge, Source Action, Target Effect

An explicit Merge belongs to the dragged source: `use` keeps it without spending Units, `consume` destroys it, and `spend` removes one Unit. The target effect independently keeps, removes, replaces, or spends one Unit from the receiver. A surviving source is placed near the target; `use` cannot relocate a source with Clock, spent Units, or pending production state. Merge direction is not inferred in reverse.

A receiver-owned Space Merge transports any dragged Item to a Space or its Inventory, unless the source has a matching explicit Merge. Transport does not move the player; `space: "previous"` rejects the drop when no previous Space exists.

## Outcomes

Hint: Item Outcome, Space Outcome, Template Outcome, Roll Order

Line and Merge Outcomes create Items, navigate the player to a numbered Space, Previous Space, or Inventory, or apply a Template. Item outputs land in the owner's origin Space even after navigation; a Template outcome without `space` also targets that origin.

One available weighted set is chosen; if none qualifies, nothing is emitted. Its guaranteed and chance rolls resolve in authored order. One chance check gates its entire roll, and outcome Rules may discard results without rerolling. Order matters: a Template reset erases earlier Item outputs in its Space, while later outputs use the new Board. The last successful Space outcome wins. `space: "previous"` refers only to the last committed navigation; without one, it does nothing.

## Rules

Hint: Item Query, Enable/Disable, Line Selection

Rules test Item queries with `exists`, exact `count`, or inclusive `range`. Query distances stay in the owner's Space: `self` is its cell, `close` one step, `near-close` one or two, `near` exactly two, and `far` any positive distance. Use `enable` to admit conditional behavior and `disable` to veto it; Line Rules can also change visibility or runtime, Clock Rules pause timers, and outcome Rules gate sets or results. Serakki's sheep adds a weighted `Disease Exposure` interval Line only when Disease is nearby; Forester Lines require a nearby Forest. Eligibility does not guarantee selection or successful production.

## Units

Hint: Item Units, Units Input, Merge Spend, Item Termination

`units.amount` is finite supply per Item instance; outcome `quantity` creates separate instances. A Line can spend Units from `self` or a queried Board `target` when its Job starts; Merge `spend` removes one Unit from source or target. Zero triggers termination. In Serakki, an Axe spends a Tree's Units through Merge, while a nearby Lumber camp uses a target Units input. Depletion runs the Tree's terminal Line, producing a seed.

## Clock

Hint: Clock Interval, Clock Lifetime

`clock.intervalMs` pulses select eligible `clock-interval` Lines by weight; `clock.durationMs` gives an Item a finite lifetime. Clock Rules can pause both timers. Time continues even when the Item is stored or its Space is not visible, but interval pulses outside the Board cannot start production or queue catch-up work. Lifetime expiry uses the shared termination behavior under Lines; Units depletion can trigger it without a Clock.

# Authoring Patterns

## Navigation and Portals

Hint: Space Outcome, Space Merge, Inventory Destination, Template Outcome

Player navigation and Item transport are independent; a Template outcome creates or resets a Board but never navigates.

- **Both:** Give the portal Line a Space outcome and its Item a receiver-owned Space Merge. Point both mechanisms at the same numbered Space, or at the same Inventory Template UID. Inventory initializes on first use. A Template reset in the transporting Merge would erase the moved Item.
- **Player only:** Keep the Space outcome and omit receiver-owned Space Merge. The portal provides no general dragged-Item transport, as useful for equipment-restricted dungeons.
- **Split route:** Deliberately give player and Items different destinations for a puzzle. Configure each return route separately.

## Containers and Inventories

Hint: Inventory and Previous Space outcomes, Space Merge, Board Template

1. Give the container a Line with a Space outcome targeting Inventory and a Template; this opens its own room.
2. Put an exit Item in that Template with a `space: "previous"` Line outcome to return the player.
3. Give the container a receiver-owned Space Merge targeting Inventory with the same Template, so dragged Items enter that room.
4. Give the exit Item a receiver-owned Space Merge to Previous Space, so dragged Items can leave. Without previous navigation, player return is a no-op and item transport rejects the drop.

## Rooms, Dungeons, and Minigames

Hint: Board Template, Space Outcome, Merge, Clock Lifetime

Build a dungeon from addressed Spaces with distinct Templates, sizes, puzzles, and portal Items. Portal Lines navigate; Merges can unlock routes. It need not be an Inventory: fixed addresses allow revisits whenever a route is available.

For a timed room, give an Item finite Clock lifetime and an `item-termination` Line with a Template outcome that replaces the room on expiry. A collapse can remove contents and exits but does not move the player. Provide an escape route unless being stranded and loading an earlier save is intentional.

## Prepared Resource Loops

Hint: Merge, Units Input, Item Termination, Line Trigger

Prepare a finite resource by hand, then let a nearby producer repeatedly spend its Units through a `target` input, manually or at Clock intervals. On depletion, a terminal Line can create an empty version to prepare again. In Serakki, Compost and Corn Kernels prepare an Empty Corn Field; a nearby Corn Farm spends the planted field's Units, then depletion returns the empty field. Sheep Pen and Sheep Farm use the same restocking cycle.

## Autonomous Behavior

Hint: clock-interval, item-termination, Distance Query

Use weighted `clock-interval` Lines, Rules, and distance queries to react to surroundings. A wolf can appear to hop when expiry runs a terminal Line that creates a fresh wolf at random placement; it may land on the same cell. Another Line can require and consume a nearby sheep, producing bones. Producing a fed wolf also creates a new instance unless the original is removed separately.

# Discovery

## Finding Item Possibilities

Hint: Graph Paths, Placement/Production

Use graph discovery for broad questions such as where an Item can be found, what can be done with it, or how another Item can be obtained. Trace each possibility to its authored operation and distinguish placement from production: a bucket in a haunted castle chest is a possible find, while a Carpenter's Line explains how to make one. Lead with the route that answers the user's intent, then mention relevant alternatives and conditions. A graph path alone does not prove runtime reachability.

## Reading Interaction Stories

Hint: Merge, Outcome, Downstream Paths

For questions about Item interactions, start with directional Merges, then inspect the surrounding graph for participant effects, replacements, outcomes, and downstream paths. Use the graph tools to gather that context yourself and answer broad requests such as “Tell me Fawn's stories” in one coherent response, without asking the user for narrower queries. Preserve conditions and alternatives: an authored possibility is not an observed gameplay event.

# Weird Stuff (Intended)

## Spaces and Inventories

Hint: Space Outcome, Space Merge, Rules

Outcomes can choose among weighted Space or Inventory destinations, subject to Rules. Entry can also require inputs or spend Units, since it remains an ordinary Line. Player navigation and item transport are configured independently: admit a player to a dungeon without their equipment, send Items into a black hole the player cannot enter, or send the player and dragged Items to different Spaces. Together, Spaces, Inventories, and Templates can express mazes, searches, quests, and other elaborate scenarios without special mechanics.

# Serakki Tips

## Homeland Space

Hint: Space Outcome

Reserve Space 0 as the homeland by convention, giving authored routes a simple return destination.

## Order-driven Production

Hint: clock-interval, Order Item, Line Inputs

Represent a product request as a physical Order Item. Require it alongside materials on a `clock-interval` Line—for example, a corn Order, water, and seeds. Gate production on the Line. When inputs exist, the Job claims and consumes the Order; otherwise that pulse leaves no queued request and the next pulse tries again. This controls automation without a complex queue UI.
