# Glossary

Short explanations of the terms used in Serakki and Studio. Each entry tells you what the term means, where to find it, and which guide explains the setup.

## Action

An Item interface or primary activation setting for an Item with exactly one Production recipe. The interface presents that recipe; primary activation tries to start it when clicked.

In Studio, open **Item → Item interface** or **Primary activation**. [Guide](studio/gameplay.md#present-the-action-to-the-player).

## Apply

An interaction defined on the incoming Item. Its selector chooses what that Item can be dropped onto. The first matching Apply takes priority over Receive.

In Studio, open **Item → Behavior → Apply**. [Guide](studio/interactions.md).

## Artwork

A square picture resource used by Materials and cursors. Items select a Material that supplies their Artwork.

In Studio, open **Visuals → Artwork** to import pictures, or an Item's **Visuals → Artwork** to choose its appearance. [Guide](studio/media.md).

## Atmosphere

A reusable definition of a room's light, shadows, background and daily appearances. Each Space chooses one, and an Atmosphere Outcome can change the selection during play.

In Studio, open **Game → Atmospheres**, then assign it through **Space → Atmosphere**. [Guide](studio/atmospheres.md).

## Atmosphere phase

A named daily part of an Atmosphere, such as Dawn or Night. With several phases, it begins at **Phase start** and lasts until the next phase. Its incoming visual blend finishes at that start time. One phase is active all day.

In Studio, open **Atmospheres → Timeline → Edit → Phases → Create phase**. [Guide](studio/atmospheres.md#build-a-day-night-cycle).

## Available

A Condition that permits an action. For Production it is checked at start. For an Interval it is checked at each pulse; a weighted set uses it to qualify for selection.

In Studio, open **Available → Set up rules** on the action or result you are editing. [Guide](studio/rules.md).

## Background

Decorative color and optional centered or repeating Material behind a Board, visible around its edges and through holes. Camera parallax makes it move more slowly than the Board.

In Studio, open an **Atmosphere → Timeline → Edit**, select a phase, then open **Background**. [Guide](studio/backgrounds.md).

## Background period

How long one horizontal repeat of an Atmosphere's Background Material takes at normal playback speed. Studio shows seconds. The period is shared by all phases; zero stops drift while camera parallax remains active.

In Studio, open **Atmosphere → General → Edit → Background period (seconds)**. [Guide](studio/backgrounds.md#make-clouds-drift).

## Bloom

A soft halo around bright visual content. Material bloom spreads Emissive or Glow; Atmosphere bloom controls the lit world's halo. A Background's Bloom scales its selected Material's existing halos for that phase.

In Studio, open **Materials → Emissive / Glow** or an **Atmosphere phase**'s lighting settings. [Guide](studio/materials.md#make-eyes-glow).

## Board

The playable grid of one Space instance, containing its live Items. Studio's Board runs a temporary game for testing.

In Studio, open **Board** to play, or **Space → Board** to edit the starting layout. [Guide](studio/board.md).

## Board AO

A soft contact shadow beneath the Board outline and its mask holes. Its color darkens the scenery underneath; white turns it off. It is independent of lamps and Bloom.

In Studio, open an **Atmosphere → Timeline → Edit**, select a phase, and set **Board AO**. [Guide](studio/atmospheres.md#shape-the-light).

## Build

Prepare a playable Serapack from the saved project, with its required game resources.

In Studio, open **Project → Build**. [Guide](studio/inspect-and-build.md#export-or-build).

## Cheats

A global player permission for cheat tools in the current and subsequent installed games. Enabling it marks the loaded save as having used cheats. Speed up remains a choice saved with that game and works while permission is enabled.

In the game, open **Settings → Game → Cheats**. Studio's test Board supplies its own permission. [Guide](engine/game.md#player-settings).

## Condition

A named requirement on one Item, built from a Rule or nested AND/OR groups. Fields such as Available, Run while and Visible use Conditions.

In Studio, open **Set up rules** or **View rules** in the field using it. [Guide](studio/rules.md).

## Connections

The inspection view showing an Item's direct authored relationships. Chain follows relationships through several steps; Paths shows discovered structural routes.

In Studio, open **Item → Explore → Connections, Chain or Paths**. [Guide](studio/inspect-and-build.md#find-a-relationship).

## Counter

A project-wide named identity such as Health or remaining Units. Each live Item independently owns its present Counter values and effective limits. Item Initial Counters supply starting equipment; explicit Transfer Counter Outcomes may carry values and limits through Replace.

In Studio, open **Counters** for identities and **Item → Initial Counters** for starting equipment. Rule and Outcome pickers select the catalogue. [Guide](studio/counters.md).

## Cursor

The pointer picture for an interaction state, such as grabbing or waiting. Its hotspot is the exact point used for clicking.

In Studio, open **Visuals → Cursors**. [Guide](studio/media.md#give-the-world-custom-cursors).

## Direct outcomes

An ordered sequence of changes. Each admitted Outcome runs in list order, and a later blocked result rolls the whole attempt back.

In Studio, choose **Direct outcomes** when setting up an action's Outcomes. [Guide](studio/outcome-flow.md).

## Drop

An Outcome that places new Item copies, or moves exact Self when **Place → Self** is selected. Local Drop searches near an anchor; Random Drop chooses a random starting cell.

In Studio, choose **Create outcome → Drop - Local** or **Drop - Random**. [Guide](studio/movement.md#drop-placement-is-different).

## Emissive

A Material's own visible surface emission, such as glowing eyes. Its map or base silhouette defines the emitting area.

In Studio, open **Visuals → Materials → Emissive**. [Guide](studio/materials.md#make-eyes-glow).

## Export

Save an editable project copy, including Notes and authored resources, for backup or another author.

In Studio, open **Project → Export**. [Guide](studio/inspect-and-build.md#export-or-build).

## Game time

The shared world clock used by every Space and its Atmosphere. Timers and Production use simulation time; unseen rooms advance their local activity more slowly.

In Studio, set **Project → General → Initial time** for a new game, or **Board time** for a temporary test. [Guide](studio/board.md).

## Glow

A separate visual emission layer supplied by a Material's Artwork map. It can extend beyond the base picture and have its own offset and bloom.

In Studio, open **Visuals → Materials → Glow**. [Guide](studio/materials.md#choose-the-surface).

## Ground fog

A decorative layer of mist above the Board. Density sets its thickness near the floor, Height sets where it fades out, and its ambient color combines with light from Item lamps. It does not change gameplay Conditions.

In Studio, open an **Atmosphere → Timeline → Edit**, select a phase, then open **Ground fog**. [Guide](studio/atmospheres.md#shape-the-light).

## Group

A shared catalogue entry with a stable identity and editable name. Item definitions join it through membership; a selector can match any definition in that Group. A Group can exist without members.

In Studio, open **Game → Groups** to create, rename and manage members. **Item → Group** changes only that Item’s membership. [Guide](studio/authoring.md#reuse-a-group).

## Held Item

The exact live Item being dragged. It still occupies its starting cell and satisfies presence Rules, while other actions cannot consume or change it. Paid work may advance; completion waits for release and Interval outputs are skipped while held.

In Studio, drag an Item on the live **Board** to try this behavior. [Guide](studio/interactions.md#while-an-item-is-held).

## Illumination

The visual ambient and Item light reaching a Board cell. Rules can require a lit Item or Group within a chosen reach, or an Atmosphere and daily phase. They do not compare numeric incident light.

Author a lamp under **Visuals → Lighting → Emit light**. [Rules guide](studio/rules.md#active-light-sources).

## Image

A picture resource with a free aspect ratio, used for the Hero and authored text.

In Studio, open **Visuals → Images**. [Guide](studio/media.md).

## Input

An ingredient requirement on a Production recipe. The complete quantity of every Input is consumed from eligible Board Items when the Job starts. Reusable tools can instead be checked through Conditions.

In Studio, open **Production recipe → View inputs → Create input → Materials**. [Guide](studio/inputs.md).

## Interval

A repeating timer on an Item. At each period it attempts its Outcomes. Available gates that pulse; a refused attempt tries again at the next period.

In Studio, open **Item → Behavior → Interval → Create interval** and set **Period (mm:ss)**. [Guide](studio/gameplay.md#configure-an-interval).

## Inventory

A Space instance owned by one live Item, such as a chest's interior. Two chests can use the same Space design and keep separate contents.

In Studio, choose an **Inventory** Outcome for player entry, or a Drop's **Destination → Inventory** for Item transport. [Guide](studio/inventories.md).

## Item

A reusable design for an object, creature, tool or controller. Its definition supplies appearance, Counters and behavior for the live copies created from it.

In Studio, open **Game → Items**. [Guide](studio/authoring.md#make-an-item).

## Item instance

One live copy of an Item on a Board, with its own identity, Counter values, timers, work and Inventories. Several copies can share one Item definition.

In Studio, play on **Board** and open the placed Item's detail to inspect that copy. [Guide](studio/authoring.md).

## Item interface

The panel opened for a live Item. **Detail** shows information, **Action** presents its sole recipe, and **Production** offers multiple visible recipes.

In Studio, choose **Item → Item interface**. [Guide](studio/gameplay.md#present-the-action-to-the-player).

## Item phase

An authored behavior state represented by a separate Item definition, such as Dry pipe, Filling pipe and Wet pipe. Replace enters the next phase as a fresh instance.

In Studio, create each form under **Items** and connect them with **Replace** Outcomes. [Guide](studio/examples/water-pipe.md).

## Job

One active, already-paid run of a Production recipe. Inputs are spent at start; the Job finishes its work and attempts its Outcomes on an eligible Tick. A blocked output keeps it ready to retry.

In Studio, start work on **Board** and inspect the producer's live detail. [Guide](studio/orders.md#start-and-completion).

## Material

A reusable visual surface made from base Artwork and optional normal, roughness, metallic, specular, translucency, Emissive and Glow settings. Items and Atmosphere backgrounds can share it.

In Studio, open **Visuals → Materials**, then assign one through an Item's **Visuals → Artwork**. [Guide](studio/materials.md).

## Mini-PBR

Serakki's surface lighting model for Artwork. Maps describe how surface relief, reflection and translucency respond to light. Emissive and Glow add visible emission and can have their own Bloom.

In Studio, choose the channels you need in **Visuals → Materials**. [Guide](studio/materials.md#choose-the-surface).

## Move

An Outcome that advances exact Self by one neighboring step or contact. It can wander or approach a reachable target selected by Item, Group or Any.

In Studio, add **Move** to a Production recipe or Interval and choose **Destination → Wander / Target**. [Guide](studio/movement.md).

## Notes

Authoring documents for plans and reminders. A Note can attach to Items or resources and stays with the editable project.

In Studio, open **Project → Notes**. [Guide](studio/inspect-and-build.md#keep-design-notes).

## Order

An Outcome that attempts to start one exact Production recipe on idle Self or a selected ready Item. A successful start creates paid work; the recipient completes it on a later eligible Tick.

In Studio, choose **Create outcome → Order**, then its **Target** and **Production Line**. [Guide](studio/orders.md).

## Outcome

One change made by an action, such as creating a Plank, replacing a door, changing a Counter or starting another Item's recipe through Order.

In Studio, open an action's **Set up outcomes** or **View outcomes**, then **Create outcome**. [Guide](studio/outcomes.md).

## Pattern

A Rule checking selected cells in the eight-cell neighborhood around the acting Item. Set at least one neighbor to require an Item, Group, any occupant, or an empty cell.

In Studio, choose **Pattern** in a Condition's Rules panel and select the cells to check. [Guide](studio/examples/water-pipe.md).

## Playlist

A named selection of Music tracks. A project may choose one default for new games, and a Playlist Outcome can select another during play.

In Studio, open **Audio → Playlists**. [Guide](studio/sound.md).

## Primary activation

What a normal Board click does. **Open** displays the chosen Item interface. **Action** tries the Item's sole Production recipe and opens its interface when it cannot start.

In Studio, open **Item → Primary activation**. [Guide](studio/gameplay.md#present-the-action-to-the-player).

## Production

An Item capability containing named recipes. Each live producer can run one Job at a time. Starting a recipe requires an idle owner, ready Inputs and passing start requirements.

In Studio, open **Item → Behavior → Production**. [Guide](studio/gameplay.md#configure-production).

## Production recipe

One named action owned by Production, also labelled **Production Line** in Studio. It defines Inputs, Outcomes, fixed duration and optional Available, Run while and Visible Conditions.

In Studio, open **Production → View Production Lines** and select a recipe. [Guide](studio/inputs.md).

## Receive

An interaction defined on the target Item. Its selector chooses which incoming Items it accepts, after the incoming Item's Apply rules have been checked.

In Studio, open **Item → Behavior → Receive**. [Guide](studio/interactions.md).

## Remove

An Outcome that destroys exact Self, including its work and owned Inventories.

In Studio, choose **Create outcome → Remove**. [Guide](studio/item-lifecycle.md).

## Replace

An Outcome that retires exact Self and creates a fresh copy of the selected Item in the same cell. The new copy starts with its own initial Counter values and timers. Subsequent explicit Transfer Counter Outcomes in that same plan may copy selected Counter values and bounds from the retired Self.

In Studio, choose **Create outcome → Replace** and select the new Item. [Guide](studio/item-lifecycle.md).

## Roll and Chance

A Roll groups Outcomes under one Chance check. Chance is the probability that the whole group runs. Several Rolls are checked in their authored order.

In Studio, choose **Rolls** in an action's Outcomes, then create a Roll and set **Chance**. [Guide](studio/outcomes.md#control-the-result).

## Rule

One fact checked by a Condition, such as Item presence, Counter value, a Pattern or the active Atmosphere. NOT reverses its answer.

In Studio, open a Condition's **Set up rules / View rules** panel and choose the fact. [Guide](studio/rules.md).

## Run while

A Production Condition required both to start and to continue work. A false result pauses the Job; a true result lets it resume.

In Studio, open **Run while** on the Production recipe. [Guide](studio/gameplay.md#configure-production).

## Search area

The reach of a query from its origin. **Close** checks the eight neighboring cells; **Any** covers the current Space. The available distances depend on the operation.

In Studio, set **Search area** in the Rule, Input or Outcome using the query. [Guide](studio/rules.md#choose-the-search-area).

## Selector

A choice of which Item definitions may match. **Item** selects one design, **Group** selects its members, and **Any** accepts a present Item within the operation's reach.

In Studio, choose **Item / Group / Any** in a Rule, Input or interaction selector. [Guide](studio/authoring.md#reuse-a-group).

## Self

The exact Item running an operation. In Apply / Receive, Dragged Item and Target Item branches each have their own Self.

In Studio, follow the participant heading when editing an interaction's Conditions and Outcomes. [Guide](studio/counters.md#self-follows-the-participant).

## SFX

Short sound effects assigned to gameplay or interface events, such as starting work or interacting with an Item.

In Studio, open **Audio → SFX** and assign a recording to an event slot. [Guide](studio/sound.md#assign-sound-effects).

## Simple mode

A global player setting that highlights matching Apply / Receive targets during a drag by dimming unrelated Items. Actual requirements still decide whether the interaction succeeds.

In the game, open **Settings → Game → Simple mode**. A recipe's **Interface → Simple** is configured separately in Studio and controls ingredient display. [Guide](engine/game.md#player-settings).

## Space

A reusable room design with Board dimensions, enabled cells, starting Items and an Atmosphere. The shared global room and Item-owned Inventories can use the same design.

In Studio, open **Game → Spaces**. [Guide](studio/authoring.md#put-it-in-a-space).

## Subsurface scattering

Also called SSS. Light entering a thin material spreads through it, as when a lamp makes wax or a leaf appear lit from within. A transmission mask selects where light can pass. A thickness map controls how much is absorbed.

In Studio, open the Material's **Translucency** tab. [Guide](studio/materials.md#let-light-pass-through-wax).

## Tick

One step of the simulation that advances time and eligible work. Even a zero-duration Job completes through an eligible Tick.

In Studio, choose **Board → Manual** and use **Tick** to advance the temporary game. [Guide](studio/board.md).

## Transfer Counter

An Outcome that copies one Counter's current value and bounds to the successor created by an earlier Replace in the same plan. It can give the new Item a Counter absent from its Initial Counters.

In Studio, choose **Create outcome → Transfer Counter** after Replace. [Guide](studio/counters.md#transfer-through-a-transformation).

## Transition

A timed visual change. An Atmosphere phase's incoming transition finishes at its Phase start. An Atmosphere Outcome's transition changes the room from one selected Atmosphere to another.

In Studio, edit **Transition duration** on a phase or Atmosphere Outcome. [Guide](studio/atmospheres.md#build-a-day-night-cycle).

## UID

The stable identifier of an authored definition or resource. References use it to keep pointing to the same entry after a rename.

In Studio, copy the **UID** shown in an Artwork or Image entry to reference that picture in text. [Guide](studio/media.md#put-a-picture-in-text).

## Variant

A conditional Material choice on one Item. The first matching variant changes its appearance while the live copy keeps its identity and state.

In Studio, open **Item → Visuals → Artwork → Variants**. [Guide](studio/materials.md#change-appearance-with-a-condition).

## Visible

A Production Condition controlling whether the recipe is shown to the player. Available and Run while control whether that recipe can start or continue.

In Studio, open **Visible** on the Production recipe. [Guide](studio/gameplay.md#configure-production).

## Weighted sets

Alternative groups of Outcomes. One eligible set is selected per attempt; **Set weight** gives its likelihood relative to the other eligible sets.

In Studio, choose **Weighted sets** in an action's Outcomes, then **Create outcome set**. [Guide](studio/outcomes.md#control-the-result).
