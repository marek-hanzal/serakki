# Core Model

## Items

Hint: Item Definition, Runtime Instance, Item UI

An Item definition is the canonical source of game behavior and presentation. Each placed copy is a distinct runtime instance with its own identity. Optional Units, Clock state, and Inventories, plus stored inputs, queued requests, and Jobs, belong to that identity and follow its lifecycle; copies of the same definition do not share them.

An Item's `ui` mode changes presentation, not engine behavior. Use `ui: "default"` for buildings and other Items whose full set of Lines should be visible. Consider what their titles and descriptions reveal, including spoilers or intentional jokes. `ui: "simple"` keeps Item Detail compact; when an effective Default Line exists, it still shows its title and required materials, alongside Item facts such as remaining Units on a tree.

## Spaces

Hint: Space, Board

Each Space is an isolated Board with its own contents. All Spaces continue simulating, including those the player is not currently viewing.

## Inventories

Hint: Item Instance, Space

An Inventory is a Space bound to a specific Item instance. Two instances of the same Item definition, such as two boxes, have separate Inventories and do not share their contents. Each instance creates at most one Inventory per Template UID: the Template initializes it on first use, and later entries preserve its contents. Destroying an Item destroys its Inventories and all their contents, recursively through Inventories owned by contained Items. Nested and self-referential Inventories are allowed because their Spaces are created only when first used.

## Board Templates

Hint: Start Space, Template Outcome, Inventory, Board Capacity

A Board Template defines the dimensions and initial Item layout used to create or remake one Space's Board. Assign Templates to starting Spaces through `start.spaces`; the selected `start.currentSpace` must have an assignment before Build. Other assigned Spaces can use different Templates, while unmapped Spaces start empty at the project's fallback dimensions. Reusing one Template across Spaces creates independent Item instances. An Item-owned Inventory instead expands its chosen Template on first use and preserves that room on later visits.

A Template outcome can replace an existing Board or initialize another Space, even while the player is elsewhere. Replacement destroys the target Space's Items and work, then creates fresh instances from the Template. Board area is a gameplay resource: Items, outputs, deliveries, and returned inputs need cells, so choose dimensions and layout with room for the interactions the Space must support. Resizing through a Template can deliberately tighten or expand those possibilities.

# Operations

## Lines

Hint: Line Trigger, Default Line, Job Queue

An Item can own multiple Lines, each with its own inputs, runtime, rules, weight, and outcome; they share one production model and queue. Each Line has one `trigger`: `manual` accepts player requests, `clock-interval` is selected at configured Clock pulses, and `item-termination` is selected when finite Clock lifetime expires or Units deplete. An interval Line requires `clock.intervalMs`; a termination Line has no activation source without finite `clock.durationMs` or depletable Units. At most one manual Line is `default`, the initial choice for player production. Visibility controls what the player sees; availability rules control what can run.

Mark a Line `default` when players should be able to trigger it directly from the Board. That may be an Item's only Line or the main thing it produces. The flag is optional; leave it unset unless direct Board activation is an intentional part of that Item's behavior.

A manual Line command records a request: no materials or Units are spent, and no runtime begins. If materials are missing, the request can wait while Tick arranges Autofill deliveries; a Job starts only after its inputs settle. `maxQueueSize` counts the active Job and pending requests across all Lines. A Clock pulse with missing inputs is skipped without leaving a request.

Use `consume` for ingredients: Job start claims the input, and completion or abort destroys it without spending its Units or starting a terminal line. Use `reserve` for tools or catalysts: the same Item instance and its owned state normally return to a free Board cell from the producer's current position. Reserve needs room for that return; if ordinary completion cannot place the Item, the Job remains ready for retry.

## Merges

Hint: Space Merge, Source Action, Target Effect

An explicit Merge belongs to the dragged source: `use` keeps it without spending Units, `consume` destroys it, and `spend` removes one Unit. The target effect independently keeps, removes, replaces, or spends one Unit from the receiver. A surviving source is placed near the target. Merge direction is not inferred in reverse.

A receiving Item can instead transport a dragged Item through a receiver-owned Space Merge. Set the destination to another Space or the receiver's Inventory. A matching explicit Merge rule on the dragged Item takes precedence; the receiver's transfer rule applies only when no such rule matches. Transport does not move the player; `space: "previous"` without navigation history rejects the drop.

## Outcomes

Hint: Item Outcome, Space Outcome, Template Outcome, Roll Order

Outcomes create Items with a quantity and placement, move the player to an exact Space, Previous Space, or an Item-owned Inventory, or apply a Board Template to a Space. Lines and Merges use the same outcome mechanism, including automated and terminal Lines. A Template outcome replaces the target Space's board and contents; without an explicit `space`, it targets the outcome origin, even if the player is elsewhere.

An outcome table selects one available weighted set, then resolves its guaranteed and chance rolls in authored order. A chance roll gates its whole group; individual outcome rules can discard results without a reroll. Outcomes apply in authored order within each roll: a later Template reset can erase earlier Item outputs in its Space, while later outputs land on the replacement board. The last successful Space outcome determines the player's destination. `space: "previous"` uses the last committed navigation, not a history stack; without it, that navigation does nothing.

## Rules

Hint: Item Query, Enable/Disable, Line Selection

Rules test game state through Item queries and `exists`, exact `count`, or inclusive `range` conditions. Use them to gate progression and choose conditional behavior: an `enable` rule can make a Line eligible, while an active `disable` rule vetoes it. Line Rules can also control visibility or runtime; Clock Rules pause its timers; outcome Rules filter weighted sets or individual results. For example, Serakki's sheep has a disabled `Disease Exposure` interval Line that joins weighted selection only when a Disease Item is nearby. The Forester's planting Lines require a nearby Forest. Eligibility does not guarantee selection or successful production.

## Units

Hint: Item Units, Units Input, Merge Spend, Item Termination

`units.amount` is a finite supply on each Item instance, distinct from outcome `quantity`, which creates separate instances. A Line's Units input can charge its owner (`self`) or a queried Board Item (`target`) when the Job starts; a Merge `spend` removes one Unit from its source or target when the interaction commits. Reaching zero enters the Item termination lifecycle. In Serakki, an Axe uses a Merge to spend one of a Tree's ten Units and produce wood; a nearby Lumber camp uses a Units input to spend a Tree's Unit for the same purpose. The Tree's terminal Line emits a seed on depletion.

## Clock

Hint: Clock Interval, Clock Lifetime

`clock.intervalMs` produces pulses that select among eligible `clock-interval` Lines by weight. A finite `clock.durationMs` ends the Item's lifetime and signals the shared termination boundary described under Lines; Units depletion can signal that same boundary without a Clock.

# Authoring Patterns

## Containers and Inventories

Hint: Inventory and Previous Space outcomes, Space Merge, Board Template

1. Give the container a Line with a Space outcome targeting Inventory and a chosen Template. Activating it opens that Item instance's Inventory.
2. Place an exit Item in the Template. Give its Line a Space outcome with `space: "previous"` to return the player to the Space they came from. Without a previous Space, this outcome does nothing.
3. Give the container a receiver-owned Space Merge targeting Inventory with the same Template, so dragged Items enter the room the player opens.
4. Give the exit Item a receiver-owned Space Merge with `space: "previous"`, so dragged Items can leave the Inventory. Without a previous Space, this transport is rejected.

## Rooms, Dungeons, and Minigames

Hint: Board Template, Space Outcome, Merge, Clock Lifetime

Build a dungeon as a network of addressed Spaces with separate Templates, sizes, puzzles, and portal Items. Portals use ordinary Lines with Space outcomes; Merges can unlock routes or solve room puzzles. The dungeon need not be an Inventory: fixed Space addresses let players revisit it whenever an accessible route exists. Reserve Space 0 as the homeland by convention, so authored routes have a simple home destination.

For a timed room, place an Item with finite Clock lifetime and an `item-termination` Line whose Template outcome replaces that room's Board on expiry. The replacement can represent a collapse, removing its contents and exits, but it does not move the player. Provide an escape route if intended; otherwise the player can be stranded and may need to load an earlier save.

## Manual Setup and Repeated Production

Hint: Merge, Units Input, Item Termination, Line Trigger

Let the player prepare a finite resource by hand, then let a nearby producer draw from it repeatedly. Its Line queries the prepared Item through a `target` Units input; each Job spends part of that instance's supply without moving it. The producer can use a manual or `clock-interval` trigger. On depletion, the resource's terminal Line can create an empty version that needs preparation again. Serakki's Corn Field is prepared from an Empty Corn Field with Compost and Corn Kernels; a nearby Corn Farm spends its Units to produce corn, and depletion returns the empty field. Sheep Pen and Sheep Farm follow the same supply-and-restock cycle.

## Autonomous Behavior

Hint: clock-interval, item-termination, Distance Query

Use multiple weighted `clock-interval` Lines with Rules and distance based input queries to let an Item react to nearby Items and other conditions. A wolf can appear to hop around the Board when an `item-termination` Line creates a fresh wolf instance with random placement on expiry; this is replacement with fresh state, and the new instance may land on the same cell. Another interval Line can require a nearby sheep, consume it, and produce bones. A fed-wolf Item outcome would create an additional instance unless another mechanism removes the original.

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

## Order-driven Production

Hint: clock-interval, Order Item, Line Inputs

Represent a request for a specific product as a physical Order Item. Make a `clock-interval` Line require that Order and the recipe's materials—for example, a corn Order, water, and seeds. Prefer gating production on the Line rather than when creating the Order. Each pulse attempts ordinary admission: if the inputs are available, the Job claims the Order at start and destroys it on completion or abort; otherwise no request is queued, and the next interval tries again. This controls automated production without a complex queue UI.
