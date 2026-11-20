# What You Can Build

Production chains, hand crafting through Apply/Receive, buildings from blueprints, pollution and disease, wandering friendly and hostile creatures (a wolf eats sheep, a bear raids a hive) and fights against them all share one Board and one economy rather than separate minigames. Finding existing content: `item_collection`.

## Design from principles, not examples

- Examples show what the primitives can express; they are not content to copy. Serakki's animals, mines and buildings are authored content, not engine systems.
- Start from the pressure and the player decision the request needs, then sketch several mechanics that could deliver it in the requested theme.
- Decide which problems live in which Spaces, where Items and routes start, and how production, movement, scarcity and consequences connect. Name things and write recipes last.
- Example pressures: a central Item with a phase-ending Interval (prepare before the scheduled change); a nonrenewable source (which branch gets the limited material, what remains after it runs out).
- Make choices legible, budget Board capacity and return routes, and prove the paths on the Studio Board (`board`).

# Worlds and routes

## Navigation and portals

Hint: Space Outcome, Receive, Drop Self, Inventory Destination, Reset Space Outcome, homeland, black hole

- Player navigation = Space Outcome in a recipe. Item transport = a Receive rule whose `dragged` branch does Drop Self to an explicit destination. They are independent.
- **Both travel:** give the portal a navigation recipe and a transport Receive rule to the same Space. **Player only:** omit the transport rule. **Split route:** different destinations for player and Items, each with its own return.
- Independence is a design tool: a dungeon can bar equipment, a black hole can admit Items but not players. Weighted, gated or paid destinations make mazes and searches.
- Resetting the destination after transport erases the moved Item. Arrival never triggers Receive again. Portals have no implicit return anchor: choose one homeland Space and point shared return routes at its UID.
- Portable containers (bags, chests, caravans): complete values in `gameplay-spaces`. A container that wanders with Move keeps its room and contents.

## Rooms, dungeons and minigames

Hint: Board Space, Reset Space Outcome, Apply/Receive interaction, Interval, key puzzle

- Build dungeons from named global Spaces with their own sizes, puzzles and portals; fixed addresses allow revisits. A multi-room dungeon's final exit names the outside Space (`"previous"` semantics: `gameplay-spaces`).
- Key puzzle: the portal sends the player one way and the dragged Key another; they reunite at a Chest opened by an Apply rule. A Chest that wanders with Move turns it into an interception.
- Timed room: a phase-ending Interval with a Reset Space Outcome collapses the room (contents and exits) without moving the player. Provide an escape unless reloading is intended.

## Adventure scenes: switches, doors and time travel

Hint: lever switch door state Replace Interval Action

- **Lever opens a secret door:** Off/On lever Items each have one zero-duration Action recipe that Replaces itself with the other form. Closed/Open Bookcase Items each have a 1 s Interval gated on the opposite lever state that Replaces itself. The Open Bookcase's Action recipe navigates into the archive.
- **Time lever:** a Past/Present/Future selector has recipes whose inputs consume chosen room objects; the outcome Replaces the selector with its next form and drops the objects' aged versions at fixed positions. Gate prerequisites (a repaired clock) with an `available` Condition and hint.
- Keep state in Item forms: separate forms remember a lamp's switch or a taken key, so revisiting an age does not recreate rewards.
- **Change without a countdown:** a 1 s Interval gated on the fact (e.g. a lit Lamp nearby) Replaces the waiting Item. Give the other form the opposite gate for a reversible change.

## Wandering through portals

Hint: Move Outcome, Interval, Receive rule, Inventory Destination, Item States

- A creature crosses Spaces by Moving onto a portal whose Receive rule transports it; another portal brings it back. A Ghost bumps the castle's exit Door and emerges outside.
- A Locked Door form omits transport, so locking before leaving keeps the Ghost in. Provide an unlock route if return matters.
- Layout and distance make arrival possible, never guaranteed in time.

## Changing worlds and timed transitions

Hint: Weighted Outcome Sets, Space Outcome, Reset Space Outcome, Random Item Placement, Moon dawn disaster

- A Gateway's portal recipe uses a weighted `roll-set` of Reset Space Outcomes to rebuild the farm from one of several definitions, then navigates there. Random-placement Drops make it feel newly generated. Plan return routes and what must survive.
- A Moon's Interval is a `roll-set` with one set gated on the success Condition (a Lit Beacon exists) and one on its negation; each Removes the Moon, then Resets the Space into dawn or disaster. Without mutually exclusive gates, weights decide by chance.

# Economy

## Production chains and routes

Hint: Line Inputs, Item Outcomes, Jobs, Rules, Board Capacity, alternative recipes, Order

- A network of producers: mine → ore, coal → fuel, foundry → ingots, workshop → tools. A Job starts only when every material input is in reach, consuming them atomically.
- Plan where outputs land and which input reaches cover them. Order Items, tickets and automation: `gameplay-lines`.
- Alternative routes: one producer with several recipes for the same product. A mine's slow route consumes a Candle; its fast route consumes a lit Lantern and drops an Empty Lantern, which another recipe refills.

## Items as costs, quests and bundles

Hint: Material Input, Rules, Item Outcome, Quest Item, stack bundle Labor Knowledge currency

- There is no built-in currency; Items act as currency. Serakki uses Labor and Knowledge Items (Tier 1 … Tier 4 are separate Items) alongside physical materials.
- Use inputs when the cost is consumed; use Rules when presence alone unlocks.
- A Quest Item's recipe takes the requested goods and outputs the reward; its cell is part of the cost. Make optional quests discardable (dragging one onto a campfire consumes it).
- Items never stack. Wood on Wood can Remove the dragged piece and Replace the target with a Wood Stack, freeing a cell; give each bundle a split recipe that needs room for every piece.

## Perishables and preservation

Hint: Interval, Item Phase, Directional Apply/Receive interaction, Target Replacement, spoil Cooling Packaging

- Spoilage is a phase-ending Interval that Replaces goods with a spoiled form. Chilling or packaging (an Apply/Receive Replace) gives a form with a longer Interval or none.
- The fresh identity starts its own timers. Overproduction can spoil before use, which makes storage and processing matter.

## Hands-on crafting and triggered producers

Hint: Directional Apply/Receive interaction, Source Action, Target Replacement, Item Outcome, Wishing Well

- A manual recipe is a chain of Item states and Apply rules: light the hearth, heat a water pot, chop vegetables, add meat. Each step consumes an ingredient and Replaces the receiver with its next state; tools survive.
- Use an Interval for a later automatic change, or a recipe when cooking should take Job time.
- A one-time payment can turn an Item into a temporary producer: a Coin on a Well makes a Wishing Well whose Interval drops weighted rewards until a phase-ending Interval restores the Well.

# Creatures and consequences

## Autonomous behavior

Hint: Interval, Move Outcome, Directional Apply/Receive interaction, Target Selector

- Put Move in an Interval plan: no target wanders, `target` Sheep hunts the nearest reachable Sheep.
- Each pulse advances one step or contact; Apply/Receive rules on contact define the consequences (meat, bones, phase change).
- Tune with periods, weights, chances, selectors and layout. Verify unreachable targets and rejected contacts on the Board.

## Cascades, combat and containment

Hint: Directional Apply/Receive interaction, Move Outcome, Interval, Weighted Outcome sets, Wounded Bear Haunted Bed disease

- A Bear applied to (or Moving into) a Beehive becomes Bear Chased By Bees; its Interval later makes a Sick Bear, and a rarer set drops Disease that unlocks sickness in nearby Sheep. A treatment recipe contains the spread.
- A Sword applied to a Bear Replaces it with a Wounded Bear and survives; the wounded form's Interval rolls rotten meat or a healthy Bear again.
- A Ghost applied to an Empty Bed becomes a Haunted Bed whose phase-ending Interval releases it; a better-prepared target holds longer.

## Pollution, waste and hazards

Hint: Item Outcome, Move Outcome, Weighted Outcome sets, Distance Query, Chance Roll, Board Capacity

- Heavy industry drops Air Pollution with its product. Its Interval: a common Move drifts, a rarer Remove clears, an empty sequence idles. Nearby producers can gate on its absence.
- Waste Items occupy cells; give byproducts a fate (reuse, processing or disposal) or space itself becomes the challenge.
- A hazard whose Interval drops more of itself spreads uncertainly, and copies spread too: design containment and cleanup together.
