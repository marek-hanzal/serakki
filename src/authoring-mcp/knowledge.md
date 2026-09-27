# What You Can Build

Combine buildings into production chains, then let players prepare resources by hand through Merges and construct buildings from blueprints or direct recipes. A direct recipe can reward discovery with lower costs or shorter waits if authored that way. Pollution, disease, and other environmental effects can disrupt production, while friendly and hostile creatures move through the same Board and react to it: a wolf may eat sheep, or a bear may threaten a hive. Players can fight those threats through authored Merges. These systems can interact in one economy rather than separate minigames.

# MCP Authoring Workflow

Read the current project revision before editing, use focused Item, Line, and Template tools, and consult `schema_json` for exact write shapes. For Board authoring, find a Template with `template_collection`, inspect its map and free cells with `template_detail`, edit individual placements with `edit_template_cells`, and assign a starting Template with `set_start_space`. A stale revision requires a fresh read.

`artwork_collection` returns text metadata, not image bytes or previews: choose by titles and other listed facts, and never claim to have visually inspected an Artwork through MCP. Resource import and Build belong to the Editor or CLI.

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

Use that direction deliberately for puzzles or humor: dragging a Key onto a Door can unlock it, while dragging the Door onto the Key does nothing unless the Door owns a separate matching Merge.

A receiver-owned Space Merge transports any dragged Item to a Space or its Inventory, unless the source has a matching explicit Merge. Transport does not move the player; `space: "previous"` rejects the drop when no previous Space exists.

## Outcomes

Hint: Item Outcome, Move Outcome, Space Outcome, Template Outcome, Roll Order

Line and Merge Outcomes create Items, move their existing owner, navigate the player to a numbered Space, Previous Space, or Inventory, or apply a Template. Item outputs land in the owner's origin Space even after navigation; a Template outcome without `space` also targets that origin.

Move chooses a random eligible cell at its authored Chebyshev distance within the same Board. An empty cell relocates the same Item instance without resetting its state. An occupied cell is eligible only when the moving Item owns a matching explicit Merge; landing there runs that Merge with the mover as source. Without an eligible cell, Move does nothing.

One available weighted set is chosen; if none qualifies, nothing is emitted. Its guaranteed and chance rolls resolve in authored order. One chance check gates its entire roll, and outcome Rules may discard results without rerolling. Order matters: a Template reset erases earlier Item outputs in its Space, while later outputs use the new Board. The last successful Space outcome wins. `space: "previous"` refers only to the last committed navigation; without one, it does nothing.

## Rules

Hint: Item Query, Enable/Disable, Line Selection

Rules test Item queries with `exists`, exact `count`, or inclusive `range`. Query distances use Chebyshev steps (diagonals count) within the owner's Space: `self` is its cell, `close` one step, `near-close` one or two, `near` exactly two, and `far` any positive distance. Use `enable` to admit conditional behavior and `disable` to veto it; Line Rules can also change visibility or runtime, Clock Rules pause timers, and outcome Rules gate sets or results. Serakki's sheep adds a weighted `Disease Exposure` interval Line only when Disease is nearby; Forester Lines require a nearby Forest. Eligibility does not guarantee selection or successful production.

Item definitions have no global instance cap. To limit a building's creation, gate its production Line with an `exists` or `count` query over the intended Board distance. The limit applies to that query's scope, not globally across Spaces.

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

## Gateways and Changing Worlds

Hint: Weighted Outcome Sets, Template Outcome, Space Outcome, Random Item Placement

A Gateway can offer portals to farms, mines, shops, or tents on the starting Board or appear later. For a variable farm, give its portal Line weighted outcome sets that each apply one of several Templates to the farm's numbered Space and then navigate the player there. The chosen Template can contain chests or starter Items whose own outcomes scatter random supplies, creating a world that feels generated anew. Template outcomes can also target several numbered Spaces in one roll, even remaking all addressed world Spaces at a chosen moment. Each reset destroys the old Board contents and work in its target Space, so plan return routes and anything that must survive the change.

## Containers and Inventories

Hint: Inventory and Previous Space outcomes, Space Merge, Board Template, Move Outcome

1. Give the container a Line with a Space outcome targeting Inventory and a Template; this opens its own room.
2. Put an exit Item in that Template with a `space: "previous"` Line outcome to return the player.
3. Give the container a receiver-owned Space Merge targeting Inventory with the same Template, so dragged Items enter that room.
4. Give the exit Item a receiver-owned Space Merge to Previous Space, so dragged Items can leave. Without previous navigation, player return is a no-op and item transport rejects the drop.

The container can also move. A Caravan or mischievous Chest can run an interval Line with Move: its entrance wanders across the Board while the same Item instance keeps the same Inventory and contents. Move chooses among eligible cells rather than following a route; a collision Merge that removes the owner also destroys its Inventory recursively.

## Rooms, Dungeons, and Minigames

Hint: Board Template, Space Outcome, Merge, Clock Lifetime

Build a dungeon from addressed Spaces with distinct Templates, sizes, puzzles, and portal Items. Portal Lines navigate; Merges can unlock routes. It need not be an Inventory: fixed addresses allow revisits whenever a route is available. `Previous Space` remembers only the last committed navigation, not the route through the dungeon. A final exit from a multi-Space dungeon should use the fixed address of the outside world Space; give dragged Items a receiver-owned Space Merge to that address if they should leave too.

For a key puzzle, route the player through a portal Line to one Space while the portal's receiver-owned Space Merge sends the dragged Key through another. The player must discover how to reach the Key's destination; provide a route for both player and Key to reunite at a Chest, unlocked by a directional Merge. If the Chest opens an Inventory, its exit Item needs a receiver-owned Merge to Previous Space so loot can be dragged back out; player return uses its own Space outcome.

A dungeon can make that Chest or a loot-carrying creature wander with Move, turning a fixed room puzzle into an interception problem. Its Inventory remains bound to the moving instance, so catching it later still opens the same contents.

For a timed room, give an Item finite Clock lifetime and an `item-termination` Line with a Template outcome that replaces the room on expiry. A collapse can remove contents and exits but does not move the player. Provide an escape route unless being stranded and loading an earlier save is intentional.

## Interdependent Production Chains

Hint: Line Inputs, Item Outcomes, Jobs, Rules, Board Capacity

Build an economy as a network of producers: resource sources feed workshops, whose outputs become inputs for other buildings. For example, a mine supplies ore and a coal source supplies fuel to a foundry; its ingots then feed a tool workshop. Each building's Lines define what it consumes, how long work takes, and what it produces. The player can coordinate production through Jobs, while Rules and Clock can gate or automate selected steps. Plan Board space and output placement so one stage can actually supply the next; an authored dependency does not transport Items by itself.

## Item-Based Costs and Gates

Hint: Material Input, Rules, Item Outcome

There is no built-in global gold or mana balance. An Item's value comes from what a recipe or gate requires, so authors can make key resources act as currency without a special currency system. Serakki represents work and expertise with Labor and Knowledge Items: building a forge can require both, alongside physical materials. Use Line inputs when the cost should be consumed or reserved; use Rules when mere presence should unlock an action.

Tiers are an optional authoring convention, not an engine rank. Ordinary work might accept Labor Tier 1, while a precise masterwork requires Labor Tier 4; Knowledge and other resources can use the same idea. Each tier is an authored Item, and recipes must explicitly request the intended one. Authors decide whether tiers exist and how to obtain them.

## Item-Based Quests

Hint: Item Line, Material Input, Units Input, Item Outcome, Directional Merge

There is no dedicated Quest system. A Quest Item can own a Line that requires requested goods, spends its own Unit on completion, and produces rewards. This makes the contract a physical Board object whose cost includes the space it occupies. Offer a discard interaction when quests are optional: in Serakki, dragging an unwanted Quest onto a burning campfire consumes it.

## Merge-Based Resource Bundles

Hint: Explicit Merge, Target Replacement, Line Outcome, Board Capacity

Merges can form playful upgrade chains or practical bundles: dragging Wood onto Wood can consume one piece and replace the other with a bundled Item such as a Wood Stack. Since Items do not stack automatically, a bundle acts as a higher-value resource while freeing a Board cell. Give the bundle a Line that produces the component pieces again so players can spend them separately. How many bundle tiers exist, and which producers accept each tier, are authoring choices; allow enough free cells for splitting.

## Perishable Supply and Packaging

Hint: Clock Lifetime, Item Termination, Directional Merge, Target Replacement

Perishability belongs to the authored Item state. A finite Clock lifetime can turn unused goods into spoiled variants; packaging through Merge can create a new state with a longer lifetime or none. In Serakki, loose Grain Seed spoils sooner than Sack With Grain Seed, Raw Game Meat spoils, and Laboratory Glassware With Milk has no timer. These choices make storage and processing part of the economy: overproduction can occupy Board space and spoil before the player can use it.

## Hands-On Crafting Chains

Hint: Directional Merge, Source Action, Target Replacement, Item Outcome

Build a manual recipe as a sequence of Item states and directional Merges. For a stew, the player gathers wood, lights a prepared hearth, heats a water-filled pot, chops harvested vegetables on a cutting board, and adds them with meat obtained by hunting. Each step can consume an ingredient and replace the receiving Item with its next state; reusable tools can survive. The intermediate Items make preparation, order, and required supplies visible on the Board. A Clock or Line can add a waiting step if cooking should take time.

## Prepared Resource Loops

Hint: Merge, Units Input, Item Termination, Line Trigger

Prepare a finite resource by hand, then let a nearby producer repeatedly spend its Units through a `target` input, manually or at Clock intervals. On depletion, a terminal Line can create an empty version to prepare again. In Serakki, Compost and Corn Kernels prepare an Empty Corn Field; a nearby Corn Farm spends the planted field's Units, then depletion returns the empty field. Sheep Pen and Sheep Farm use the same restocking cycle.

## Autonomous Behavior

Hint: clock-interval, Move Outcome, Directional Merge, Distance Query

Use weighted `clock-interval` Lines, Move outcomes, Rules, and distance queries to react to surroundings. A wolf can wander as the same live Item; if it lands on a Sheep and owns the matching directional Merge, that interaction can transform the encounter and produce bones or meat. Other Lines can independently react to nearby Items. Move avoids destroying an actor and spawning a fresh copy just to change its position.

## Cascading Consequences

Hint: Directional Merge, Move Outcome, Item Outcome, Clock Lifetime, Weighted clock-interval Lines, Rules

One interaction can solve an immediate problem and create a delayed one. In Serakki, dragging a Bear onto a Beehive produces Bear Chased By Bees; after its Clock lifetime it becomes a Sick Bear. That bear usually idles but can emit Disease through a lower-weight interval Line, which can unlock sickness behavior in nearby Sheep. If the Bear has an interval Move, landing on the Beehive can trigger its explicit Merge without player input; mere proximity cannot. Use such chains to make players consider what their solution may unleash later.

## Primitive Combat and Wounded States

Hint: Directional Merge, Source/Target Units Spend, Target Replacement, Clock Lifetime, Weighted Termination Lines

Combat can be an authored interaction rather than a separate system. Dragging a Bow onto a Bear can spend one Bow Unit as ammunition and one Bear Unit as health; depletion can run the Bear's terminal outcome. A Sword Merge can instead replace the Bear with a Wounded Bear, changing its behavior and threat. Give that state finite Clock lifetime and weighted `item-termination` Lines: one may produce rotten meat when it dies, another may recreate a healthy Bear. A replacement with Units inherits the target's already spent Units, so choose the wounded variant's supply deliberately.

## Pollution and Reactive Production

Hint: Item Outcome, Move Outcome, Weighted clock-interval Lines, Units Input, Distance Query, Runtime Rule, Disable Rule

A heavy-industry producer can consume coal and raw ore, then emit an Air Pollution Item alongside its product. Give the pollution one Unit and weighted interval Lines: a common drift uses Move to relocate the same cloud; a rarer dispersal spends its Unit without replacement. Nearby farms can query for pollution and either slow their production with a runtime Rule or disable it entirely. This creates a reason to build a purifier whose Line consumes nearby pollution, possibly requiring a filter or other supply.

## Escalating Hazards

Hint: Clock Interval, Weighted Lines, Chance Roll, Item Outcome, Board Capacity

Give a hazard an interval Line that creates more of itself; weights or chance rolls can make spreading uncertain. New copies can spread too, pressing the player to contain them before they occupy the Board and block production or placement. Available cells still constrain successful outcomes, so design the threat and its cleanup route together. The game has no dedicated hard Game Over: installed games keep a current autosave, a separate manual save, and older checkpoints, allowing harsh scenarios that players may recover from by loading an earlier state.

For a timed ending, place a Moon Item with finite Clock lifetime on the same Space as a success marker such as a Lit Beacon. Give it two mutually exclusive `item-termination` Lines: enable the good result when the marker exists, and disable the bad result under that same condition. Their Template outcomes can remake the chosen Space into dawn or disaster when the Moon expires. Without exclusive Rules, both Lines remain eligible and their weights select the ending by chance.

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
