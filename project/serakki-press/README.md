# Serakki Press

Standalone Studio authoring project for PR sets and press-kit resources. Open
`project/serakki-press` in Studio. It owns a one-time copy of Mini gameplay
definitions and the physical media those definitions use; it has no source links,
inheritance or synchronization with the other projects.

The PR sets are independently arranged adaptations, **not a current real Mini
playthrough**. The scenes use the current engine's gameplay clocks, movement and
cross-space outcomes.
The Archaeologist and Present Time Selector have explicit Press Defaults for
Trace The Western Observatory and Turn To The Past.

The Library capture has its own Present, Past and Future selector Items, with fresh
Line UIDs and exact self/transition references. Their positioned outputs
target only the global Space created from definition `2126152985`; the canonical Clock
Archive and its original selectors remain unchanged. The Library timeline anchors
the capture-specific Present selector.

Archive time-transition Lines use `ui: simple`, as in Mini. Their furniture and
prop inputs stay hidden in Item Detail; requirements, consumption, timing and
outcomes retain their ordinary gameplay behavior.

## Scenes

| Play name | Scene | Space definition UID |
| --- | --- | --- |
| `garden` | PR 01 — Garden — an unwelcome gift | `3184766948` |
| `mine` | PR 02 — Mine — bring a brighter idea | `447902259` |
| `gargoyle` | PR 03 — Castle — tickled gargoyle | `728338017` |
| `gallery` | PR 04 — Galleries — try another colour | `3273541581` |
| `observatory` | PR 05 — Observatory — a slightly dirty star | `353510396` |
| `library` | PR 06 — Library — even through time | `2126152985` |
| `possession` | PR 07 — Castle — borrow some armour | `3078830225` |
| `castle` | PR 08 — Castle — a room with company | `816186721` |
| `nightlight` | PR 09 — Castle — a rather bright nightlight | `3177623574` |
| `discovery` | PR 10 — Homeland — open a new path | `1837755685` |
| `homeward` | PR 11 — Homeland — a way home | `884330054` |
| `hedge` | PR 12 — Garden — lunch over the hedge | `3230510927` |
| `socks` | PR 13 — Underworld — lost property | `3762490450` |
| `reception` | PR 14 — Underworld — reception is open | `1376615013` |
| `slippers` | PR 15 — Underworld — a little comfort | `3570044624` |
| `grim` | PR 16 — Forest — an unexpected visitor | `150036157` |
| `feather` | PR 17 — Garden — ask for a feather | `2514208812` |
| `duel` | PR 18 — Castle — a very civil duel | `2779834211` |

Runtime Space IDs are issued per prepared session. Playback captures the exact
prepared Board instance; the definition UIDs in these tables do not identify it.

Each scene has a timeline under [`production/scenes/`](production/scenes) and
a Studio Note explaining its action → result, staging and ordinary random risks.
The production-desk Note
links the whole workflow. The 26 original Mini Spaces remain available because
authored rules and supporting Spaces refer to them.

Open this project in Studio and run a JSONL timeline through `serakki-cli studio play`.
Each recipe explicitly resets the ephemeral Board into its named Space. Supporting
startup rooms stay available. Project Start is never rewritten, and no per-take
game Build is needed.

Spaces store dimensions and placements. The JSONL timelines separately own
camera paths, gestures and timing. Original clocks, random movement, job duration
and Lifetime
bars remain; the old recorder’s per-take overrides were not imported. Observe
the actual result rather than reusing its old timeout assumptions.

## About chapters

The three existing magpie loops now have their own resettable Spaces and
directing Notes. They use normal Item rules; old recorder overrides are gone.

| Play name | Space definition UID | Action and result |
| --- | --- | --- |
| `about-stick` | `2595935927` | Stick → Magpie → Magpie On Stick |
| `about-fire` | `2262542561` | Magpie On Stick → Fire → roasted bird and Corruption |
| `about-apple` | `1477190130` | Stone interaction, then Apple → ordinary Magpie |

## Screenshot sets

Eight additional Spaces match the subjects and order of the selected Steam
gallery. They are editable starting layouts, not pixel-exact recreations of old
screenshots. Each has a dedicated Studio Note with framing and UI instructions.

| Space definition UID | Subject |
| --- | --- |
| `3144426898` | Colour Galleries |
| `1127499987` | Haunted Castle |
| `2767984307` | Inventory Door detail and Return Outside |
| `2560364470` | Royal Nursery |
| `3471448300` | Shrine Garden |
| `1146368494` | Observatory |
| `880665844` | Mirror Archive |
| `3422894659` | Clearing |

The backpack set starts with the actual Inventory Item in the clearing. Activate
Open Backpack, then open the Inventory Door's detail in the actual Game/Board.
An open panel, camera and runtime progression cannot be saved in a Space definition.
Use a real window capture for UI shots. A Board canvas capture omits UI panels.

Studio Board supports **F** (or **Fullscreen F** in its toolbar) to fill the
editor window with the retained Board. Press **F** again to return to the tools.
Use this view for native window recording without cropping away editor panels.
The session and canvas remain mounted; the native window mode stays independent.

## Media and capture

`artwork/`, `image/`, `music/` and `sfx/` contain ordinary portable resource
bodies. The project uses `cursors: {}` so current application-owned cursors are
used without a copied pointer implementation. Wordmark PNG masters remain under
[`.pr/brand`](../../.pr/brand/README.md); imported logo Images here are derivatives.
The library includes both official wordmarks as portable AVIF derivatives and the
canonical **Silverwood Sugar Circuit B** Music source already used by Mini. Full
Serakki’s logo is unassigned; the copied Mini global playlist remains unchanged.
The three illustration plates are Images owned here and available for Steam
composition:

| Image | Resource UID |
| --- | --- |
| Press World Landscape | `1243880164` |
| Press World Portrait | `1237384944` |
| Press World Library Hero | `2813569994` |

These generated illustrations are not gameplay screenshots. Their original PNGs
were imported once through the supported CLI; decoded RGBA pixels match exactly.
Author future plate changes here. Knight and magpie Artwork are available from
the same project.

The two complete About illustration sources are also portable Images:
`1930882653` (Magpie What If) and
`3889790747` (Your Next What If). Their PNGs under Steam assets
remain channel exports. Both imports preserve decoded RGBA pixels exactly.

## Static channel exports

Prepare one-off compositions and format conversions under `.out/press/`.
Finished channel exports belong under `.steam/<product>/assets/`.

## Studio scene playback

The 21 timelines under [`production/scenes/`](production/scenes) use Studio's
shared JSONL [Board command contract](../../docs/domains/studio-command.md).
Open this project in a current Studio build, then run:

```text
serakki-cli studio play --file project/serakki-press/production/scenes/garden.jsonl
```

The CLI targets the project already open in Studio; there is no project flag,
application launcher or external browser controller. Local MCP need not be enabled.
Use the CLI's global `--data` for an isolated existing Studio instance.

Each nonblank row is one canonical Board command with an `id`, `type`, optional
`data`, and `atMs`. Camera/pointer keyframes interpolate in the renderer. Pointer
coordinates are continuous Board cells; an optional `itemUid` follows the exact
located runtime instance. Button commands use ordinary primary pointer input.

These Press recipes explicitly reset the ephemeral Board, select their authored
Space, prepare the camera/pointer, resume ordinary gameplay and pause at the end.
Generic playback does none of those implicitly. Record the application externally;
playback itself does not record or save a game. Expand the Board manually with F
when desired. [`garden`](production/scenes/garden.jsonl) directs the water → magpie
→ dirty sprout → shower gag; [`about-apple`](production/scenes/about-apple.jsonl)
follows the returning roasted magpie.

The game retains ordinary clocks and random outcomes, so some takes need another
attempt. A held gesture is cancelled on interruption. Leaving the Board or
replacing its session stops directing without targeting its successor.

## Notes

### Serakki Press — production desk

This standalone project owns its Items, Spaces and portable media. Author it directly in Studio; there is no synchronization with Mini, full Serakki or the web project.

#### Playback

Open `project/serakki-press` in Studio, save authoring changes, then run from the repository root:

```text
serakki-cli studio play --file project/serakki-press/production/scenes/garden.jsonl
```

The CLI targets the project already open in Studio. Its global `--data` selects an isolated existing Studio instance. Keep the Studio window visible and focused during playback. Local MCP need not be enabled.

Each Press recipe explicitly resets the ephemeral Board into the Space definition listed below, prepares its camera and pointer, resumes ordinary gameplay and pauses at the end. Supporting startup Spaces stay available. Project Start remains unchanged; no per-take Game build is needed.

Spaces own placements and dimensions. `production/scenes/*.jsonl` owns timing, camera and primary pointer commands; each corresponding Note explains its action and result. The renderer interpolates camera/pointer tracks, and Item anchors pin the actual runtime identity. Ordinary gameplay clocks, lifetimes, movement and random outcomes remain active until the final pause, so some takes need another attempt.

Archaeologist's authored Default is Trace The Little Western Observatory; the Present Time Selector's Default is Turn To The Past.

| Timeline name | Reset Space definition UID |
| --- | --- |
| `about-apple` | `1477190130` |
| `about-fire` | `2262542561` |
| `about-stick` | `2595935927` |
| `castle` | `816186721` |
| `discovery` | `1837755685` |
| `duel` | `2779834211` |
| `feather` | `2514208812` |
| `gallery` | `3273541581` |
| `garden` | `3184766948` |
| `gargoyle` | `728338017` |
| `grim` | `150036157` |
| `hedge` | `3230510927` |
| `homeward` | `884330054` |
| `library` | `2126152985` |
| `mine` | `447902259` |
| `nightlight` | `3177623574` |
| `observatory` | `353510396` |
| `possession` | `3078830225` |
| `reception` | `1376615013` |
| `slippers` | `3570044624` |
| `socks` | `3762490450` |

#### Sources and delivery

Screenshot Spaces remain editable starting layouts. The project README lists them and the media sources. Wordmark PNG masters live in `.pr/brand/`; portable AVIF derivatives are here. Channel copy and delivery records live under `.pr/` and `.steam/`. Keep raw recordings in a persistent archive outside Git and generated outputs under `.out/`. Build uses the ignored project `build/` directory.

Record the Studio Board externally so its game cursor is included. Trailer production remains paused; preparing timelines does not authorize rendering, upload or publication. Real Mini and full Serakki saves retain their separate owners.

### PR 01 — Garden — an unwelcome gift

Space definition UID: `3184766948`. Timeline: `production/scenes/garden.jsonl` (12.4 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/garden.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `3184766948`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Water Pitcher → stone, then Magpie → the sprout. Hold the perched bird and its dirty gift. Wash the dirty sprout with the second Water Pitcher, then hold the clean result. Finish before the clean sprout starts wandering.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Return To The Root Antechamber, Neglected Ritual Altar, Flowering Root Bench, Blossoming Bonsai Planter, Circular Fern Garden, Notes by the Resting Bench, A Page Left for Neri, Grass Stepping Stone, Clover Stepping Stones, Leaf Rosette Stone, Round Hedge, Fern Border, Willow Sapling, Low Hedge, Terracotta Flowerpot With Flowers, Blossom Sapling, Painted Pitcher With Water, Magpie._

### PR 02 — Mine — bring a brighter idea

Space definition UID: `447902259`. Timeline: `production/scenes/mine.jsonl` (6.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/mine.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `447902259`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Flint → the lamp rack. Keep both the rack and the surrounding siding visible so the lighting change reads. The ordinary light flickers and fades; do not frame only the lit lamp.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Return From The Mine, Mine Foreman's Warning, Carpenter's Workbench, Cracked Mine Support, Miner's Forgotten Lunchbox, Lamp Rack — Unlit, Hand Winch, Warning Gong, Riveted Stone Paving, Stone Inspection Grate, Pithead Shift Notice, Reverse of a Timber Delivery Slip, Mine Siding — Dark, Flint And Steel, Hand Saw._

### PR 03 — Castle — tickled gargoyle

Space definition UID: `728338017`. Timeline: `production/scenes/gargoyle.jsonl` (8.8 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/gargoyle.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `728338017`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Feather → the grumpy gargoyle. Keep the laughing result and nearby audience readable. The porter can wander; this is a live set.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Crossed-Key Banner, Sleepy Ancestor Portrait, Shutter Lantern — Closed, Cracked Blue-Grey Flagstones, Crowned Keys Paving, Candelabrum — Unlit, Dozing Gargoyle, Feather, Gilded Suit Of Armour, Restless Castle Porter._

### PR 04 — Galleries — try another colour

Space definition UID: `3273541581`. Timeline: `production/scenes/gallery.jsonl` (8.8 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/gallery.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `3273541581`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Clean brush → blue barrel; blue brush → the orb; dirty brush → the rinse bucket. The camera must keep the barrel visible before moving up to the orb. Hold the blue orb and clean brush result.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Return To The Previous Chamber, Clean Painter's Brush, Colorless Orb, Green Pedestal, Dormant Gallery Portal, Painter's Easel, Yellow Paint Barrel, Colourful Mosaic Fragments, Mosaic Stone Bench, Painter's Rinsing Bucket, Abstract Colour Sculpture, Rolled Paintings Rack, Stone Paving With Coloured Inlays, Regular Inlaid Flagstones, Irregular Inlaid Flagstones, Floral Mosaic Paving, Blue Paint Barrel, A Painter's Washing Notice, Tess's Supper Colours._

### PR 05 — Observatory — a slightly dirty star

Space definition UID: `353510396`. Timeline: `production/scenes/observatory.jsonl` (8.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/observatory.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `353510396`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Dirty Lens → incomplete telescope, then ordinary left click on the assembled Dirty Brass Telescope. Its Default Observe job takes three seconds plus deliveries. Finish on the dirty star, with enough room for its arrival.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Observatory Courtyard Return, Incomplete Brass Telescope, Dirty Blue Lens, Bent Armillary Sphere, Miniature Orrery, Celestial Dust Catcher, Empty Glass Jar, Sun Oculus, Stargazer Chair, Eclipse Lantern, Comet Mobile, Optical Lens Rack, Lens Workshop Notice, Tess's Observing Book, Cotton Fabric, Sealed Mirror Archive Stairs, Blank Star Chart, Cracked Blue-Grey Flagstones, Blue-Grey Flagstones, Crescent Flagstones, Constellation Flagstones._

### PR 06 — Library — even through time

Space definition UID: `2126152985`. Timeline: `production/scenes/library.jsonl` (8.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/library.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `2126152985`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Ordinary left click on Time Selector — Present. Its authored Press Default is Turn To The Past. The scene uses the capture-specific Present/Past/Future selectors; their self references and transition outputs stay in this named PR room, while the original Clock Archive definitions and Items remain independent. The three-second job and deliveries replace eight Items in the same `press-archive-time-travel` global instance and the same 13×7 Board. Pull back and upward from the lever, then hold the changed room. This is not navigation to a new Space.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Back To The Workroom, Repaired Clockwork Clock, The Old Ledger — Faded, Dry Fern, Sealed Survey Archive, The Clockkeeper’s Note, Green Reading Armchair, Dusty Book Pile, Green Glass Reading Lamp, Suspended Hourglass, Walnut Parquet Tile, Stone Tile with Book Inlay, Library Courtyard Portal, Time Selector — Present._

### PR 07 — Castle — borrow some armour

Space definition UID: `3078830225`. Timeline: `production/scenes/possession.jsonl` (4.2 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/possession.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `3078830225`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Restless Porter → the armour before the porter wanders. Keep the possession result readable; its ordinary rapid clock may let the ghost leave again.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Green Reading Armchair, Candelabrum — Unlit, Velvet-Curtained Window, Sleepy Ancestor Portrait, Crossed-Key Banner, Regular Limestone Paving, Crowned Keys Paving, Restless Castle Porter, Gilded Suit Of Armour._

### PR 08 — Castle — a room with company

Space definition UID: `816186721`. Timeline: `production/scenes/castle.jsonl` (7.8 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/castle.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `816186721`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Show the living castle room, then ordinary left click on the nightlight. Keep the surrounding actors visible; the porter can wander and extinguish the light later.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Castle Gate To Homeland, Restless Castle Porter, Nightlight — Unlit, Locked Nursery Stair, Sleepy Ancestor Portrait, Crossed-Key Banner, Candelabrum — Unlit, Dozing Gargoyle, Regular Limestone Paving, A Notice For Arrivals, Crowned Keys Paving, Irregular Flagstone Paving, The Courtyard Loan Book, Gilded Suit Of Armour, Green Reading Armchair, Linen Coffer, Velvet-Curtained Window, Clay Vase With Flowers, Feather._

### PR 09 — Castle — a rather bright nightlight

Space definition UID: `3177623574`. Timeline: `production/scenes/nightlight.jsonl` (3.4 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/nightlight.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `3177623574`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Ordinary left click on the unlit nightlight. Hold the nearby knight shielding his eyes, with the light and knight both in frame.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Castle Gate To Homeland, Restless Castle Porter, Nightlight — Unlit, Locked Nursery Stair, Sleepy Ancestor Portrait, Crossed-Key Banner, Candelabrum — Unlit, Dozing Gargoyle, Regular Limestone Paving, A Notice For Arrivals, Crowned Keys Paving, Irregular Flagstone Paving, The Courtyard Loan Book, Gilded Suit Of Armour, Green Reading Armchair, Linen Coffer, Velvet-Curtained Window, Clay Vase With Flowers, Feather._

### PR 10 — Homeland — open a new path

Space definition UID: `1837755685`. Timeline: `production/scenes/discovery.jsonl` (7 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/discovery.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `1837755685`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Ordinary left click on Archaeologist. Its authored Press Default is Trace The Little Western Observatory. Hold the real three-second job and deliveries, then the new entrance and returned Gallery Insight Token.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Return Portal, Archaeologist, Tess's Colour Galleries, Tree, Stone Outcrop, Cuckoo Nest, Clay Vase With Flowers, Empty Wooden Crate, Mossy Root Bench, Well, Forest, Rocks, Clay Deposit, Sand Deposit, Gallery Insight Token._

### PR 11 — Homeland — a way home

Space definition UID: `884330054`. Timeline: `production/scenes/homeward.jsonl` (8 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/homeward.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `884330054`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Stardust → the homeward bridge. Hold the portal lighting up and the empty jar result; do not cut away immediately after contact. Keep the supporting `l3y9r2cky10eu8ghgt321fr9` global Space (Ending — A Place by the Fire) in `initialSpaceUids`.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Return Portal, Ancient Architect Ruins, Tess's Colour Galleries, Tree, Stone Outcrop, Cuckoo Nest, Clay Vase With Flowers, Empty Wooden Crate, Mossy Root Bench, Well, Forest, Rocks, Clay Deposit, Sand Deposit, Homeward Bridge — Ready To Kindle, Jar of Stardust._

### PR 12 — Garden — lunch over the hedge

Space definition UID: `3230510927`. Timeline: `production/scenes/hedge.jsonl` (12.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/hedge.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `3230510927`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Scissors → the hedge. Flowers appear beside the sprout; returned scissors appear at (4,0). Let the ordinary sprout choose to eat, then hold its full belly. The first five-second pulse chooses eating/movement with 80% probability, so this take can need another attempt.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Terracotta Flowerpot With Flowers, Fern Border, Mossy Salamander Statue, Floral Mosaic Paving, Mossy Root Bench, Circular Fern Garden, Leafstone Cap Sprout, Blooming Low Hedge, Blossom Sapling, Flower Scissors._

### PR 13 — Underworld — lost property

Space definition UID: `3762490450`. Timeline: `production/scenes/socks.jsonl` (4.8 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/socks.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `3762490450`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Let the sock-carrying ghost enter the adjacent urn. The staged blockers guide its contact; hold the sock-filled urn and the freed ghost before its later wandering.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Cushioned Waiting Bench, Winged Sock Gravestone, Linen Coffer, Pumpkin Crate, Moon Nap Gravestone, Worn Cobblestones, Curled Iron Fence With Sleepy Bat, Ghost Carrying Purple Sock, Empty Socks Urn._

### PR 14 — Underworld — reception is open

Space definition UID: `1376615013`. Timeline: `production/scenes/reception.jsonl` (4.9 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/reception.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `1376615013`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Let the capped ghost enter the booth, then hold the open reception. Later five-second pulses can close it again; this short take ends before relying on that random state.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Department Of Minor Departures, Curled Iron Fence With Sleepy Bat, Everlasting Candle, Plum Flagstones, Cushioned Waiting Bench, Empty Pumpkin Field, Ghost Wearing Receptionist Cap, Closed Ticket Booth._

### PR 15 — Underworld — a little comfort

Space definition UID: `3570044624`. Timeline: `production/scenes/slippers.jsonl` (5.7 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/slippers.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `3570044624`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Slippers → the keeper. Hold the comfortable result. The supporting `ocorn4h6vnhdzj601ydz39h8` (Homeland) and `l3y9r2cky10eu8ghgt321fr9` (Ending — A Place by the Fire) global Spaces retain the real offscreen rewards; keep both in `initialSpaceUids`.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Staff Lounge Notice, Scythe Rack, Everlasting Candle, Cushioned Waiting Bench, Ghost Seal Floor Tiles, Grim's Off Duty Slippers, Sleepy Medal Keeper._

### PR 16 — Forest — an unexpected visitor

Space definition UID: `150036157`. Timeline: `production/scenes/grim.jsonl` (5.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/grim.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `150036157`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Ghost → Magpie before the first three-second hop. Frame the whole small Board: the Grim result can perform two random close moves.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Leafy Tree, Forest, Rocks, Weathered Rocks, Ghost, Magpie._

### PR 17 — Garden — ask for a feather

Space definition UID: `2514208812`. Timeline: `production/scenes/feather.jsonl` (4 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/feather.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `2514208812`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Ordinary left click on Magpie. Its authored Default is Ask For A Feather; let the one-second job finish before its first three-second hop, then hold the feather.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Willow Sapling, Blossom Sapling, Fern Border, Grass Stepping Stone, Clover Stepping Stones, Magpie._

### PR 18 — Castle — a very civil duel

Space definition UID: `2779834211`. Timeline: `production/scenes/duel.jsonl` (4.3 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/duel.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `2779834211`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Move the right bouquet knight from (5,1) to the EMPTY cell (3,1). This is deliberately a move, not a merge. It then contacts the other knight and the ordinary three-second duel plays.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Regular Limestone Paving, Crowned Keys Paving, Sleepy Ancestor Portrait, Suit Of Armour With Flowers._

### Brand Images — portable derivatives

The sole editable PNG wordmark masters remain in `.pr/brand/serakki-logo.png` and `.pr/brand/serakki-mini-logo.png`. The Image library contains portable AVIF derivatives for use in this independent project:

- Serakki Image `t7gotajnzi1aokgvtn405yng`: full Serakki wordmark, copied once from the official Serakki portable derivative; currently unassigned.
- Mini Image `z4meqyk32iy2mivhfrr00h2s`: Mini wordmark, copied once from the official Mini portable derivative; currently assigned as Hero.

Do not edit these AVIF copies as competing logo masters. For an approved wordmark change, replace the derived Image from the corresponding canonical PNG, retaining its resource UID. No automatic project synchronization is present.

_Linked: Serakki Mini Hero, Hero._

### Silverwood Sugar Circuit B

Music `k3whowb594fbtwshrw9c4mx4` is the exact canonical Ogg/Opus body and metadata already present in the current Mini source. Its SHA256 is `c8bf652d937e5d27a37a1868df59b2e72b588f45af2895b953334a859aefc774`, identical to full Serakki. The copied Mini global playlist already includes this track; that playlist remains unchanged.

The earlier approved trailer used a 25.723-second source offset. That is a historical editorial reference, not approval to render or resume trailer work. Trailer production remains paused pending the owner’s revised approach and current game cursors.

_Linked: Serakki Silverwood Sugar Circuit B._

### Press illustration plates

These three Images own the garden/mine/observatory marketing illustrations. They are generated illustration, not gameplay screenshots. The original PNGs were imported once through the supported CLI image importer; decoded RGBA pixels match exactly. Author replacements in this project. Prepare one-off Steam compositions and conversions under `.out/press/`; finished exports belong under `.steam/<product>/assets/`. No Mini/full sync is required.

- Landscape: `1243880164`
- Portrait: `1237384944`
- Library Hero: `2813569994`

PNG logo masters remain in `.pr/brand`; the portable logo Images are derivatives, not competing masters. Raw video belongs in a durable archive outside Git and generated exports under `.out/`. Trailer recording remains paused.

_Linked: Press World Landscape, Press World Portrait, Press World Library Hero._

### Screenshot 01 — Colour Galleries

Space definition: `screenshot-colour-galleries`. Authored Global instance: `screenshot-colour-galleries`.

#### Prepare

In Project Start, select `screenshot-colour-galleries` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

Compose the paint barrels, brushes and coloured-orb mechanism together. Keep recognisable room context; stage an experiment only through actual gameplay.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Return To The Previous Chamber, Clean Painter's Brush, Colorless Orb, Green Pedestal, Dormant Gallery Portal, Painter's Easel, Yellow Paint Barrel, Colourful Mosaic Fragments, Mosaic Stone Bench, Painter's Rinsing Bucket, Abstract Colour Sculpture, Rolled Paintings Rack, Stone Paving With Coloured Inlays, Regular Inlaid Flagstones, Irregular Inlaid Flagstones, Floral Mosaic Paving, Blue Paint Barrel, A Painter's Washing Notice, Tess's Supper Colours._

### Screenshot 02 — Haunted Castle

Space definition: `screenshot-haunted-castle`. Authored Global instance: `screenshot-haunted-castle`.

#### Prepare

In Project Start, select `screenshot-haunted-castle` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

Show the furnished vestibule and its characters. A visible comic interaction can be prepared through the real lamp/knight or feather/gargoyle interaction.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Castle Gate To Homeland, Restless Castle Porter, Nightlight — Unlit, Locked Nursery Stair, Sleepy Ancestor Portrait, Crossed-Key Banner, Candelabrum — Unlit, Dozing Gargoyle, Regular Limestone Paving, A Notice For Arrivals, Crowned Keys Paving, Irregular Flagstone Paving, The Courtyard Loan Book, Gilded Suit Of Armour, Green Reading Armchair, Linen Coffer, Velvet-Curtained Window, Clay Vase With Flowers, Feather._

### Screenshot 03 — Backpack and Inventory Door UI

Space definition: `screenshot-backpack-ui`. Authored Global instance: `screenshot-backpack-ui`.

#### Prepare

In Project Start, select `screenshot-backpack-ui` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

This Space definition stages the clearing and its real Inventory backpack at (3,3). Activate its Open Backpack Default line to enter the owned Backpack Inventory, then open the Inventory Door Item detail with the normal detail gesture. Keep the Return Outside action readable. The Space definition does not store an open panel or the created Inventory runtime; prepare them in the actual Game/Board before capturing.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Inventory, Tree, Stone Outcrop, Boarded Portal, Magpie With Key, Dusty Sign, Mossy Root Bench, Clay Vase With Flowers, Empty Wooden Crate, Rocks, A Note For The Road, Campfire._

### Screenshot 04 — Royal Nursery

Space definition: `screenshot-royal-nursery`. Authored Global instance: `screenshot-royal-nursery`.

#### Prepare

In Project Start, select `screenshot-royal-nursery` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

Frame the nursery props and their characters so the room is clearly different from the castle vestibule. Preserve the scene layout and use actual interactions for any desired result.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Stair Down To Vestibule, Shy Royal Spirit, Nightlight — Lit, Servants' Stair To Homeland, Empty Royal Rocking Cradle, Velvet-Curtained Window, Empty Linen Coffer, Regular Limestone Paving, Irregular Flagstone Paving, A Bedside Courtesy, Low Bookshelf, Green Reading Armchair, Sleepy Ancestor Portrait, Crowned Keys Paving, Comet Mobile, Teddy Bear, Clay Vase With Flowers._

### Screenshot 05 — Shrine Garden

Space definition: `screenshot-shrine-garden`. Authored Global instance: `screenshot-shrine-garden`.

#### Prepare

In Project Start, select `screenshot-shrine-garden` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

Use the full green shrine-garden composition. The separate PR Garden gag Space definition is available for a comic result; this screenshot Space definition begins with the ordinary room layout.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Return To The Root Antechamber, Neglected Ritual Altar, Flowering Root Bench, Blossoming Bonsai Planter, Circular Fern Garden, Notes by the Resting Bench, A Page Left for Neri, Grass Stepping Stone, Clover Stepping Stones, Leaf Rosette Stone, Round Hedge, Fern Border, Willow Sapling, Low Hedge, Terracotta Flowerpot With Flowers, Blossom Sapling._

### Screenshot 06 — Observatory

Space definition: `screenshot-observatory`. Authored Global instance: `screenshot-observatory`.

#### Prepare

In Project Start, select `screenshot-observatory` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

Keep the telescope and lens-workshop props visible together. If showing the dirty star, produce it through actual gameplay or use the separate PR star Space definition and its instructions.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Observatory Courtyard Return, Incomplete Brass Telescope, Dirty Blue Lens, Bent Armillary Sphere, Miniature Orrery, Celestial Dust Catcher, Empty Glass Jar, Sun Oculus, Stargazer Chair, Eclipse Lantern, Comet Mobile, Optical Lens Rack, Lens Workshop Notice, Tess's Observing Book, Cotton Fabric, Sealed Mirror Archive Stairs, Blank Star Chart, Cracked Blue-Grey Flagstones, Blue-Grey Flagstones, Crescent Flagstones, Constellation Flagstones._

### Screenshot 07 — Mirror Archive

Space definition: `screenshot-mirror-archive`. Authored Global instance: `screenshot-mirror-archive`.

#### Prepare

In Project Start, select `screenshot-mirror-archive` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

Compose the archive and mirror apparatus with enough room context. Avoid a wide diagram-like view where the puzzle cannot be read.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Return To The Lens Workshop, Silver Mirror, Sealed Celestial Cabinet, Observatory Courtyard Exit, Chipped Stone Bench, Star Chart Rolls, Moon Specimen Tray, Crescent Lancet Window, Constellation Bow Window, Celestial Tapestry, Mirror Archive Label, Cracked Blue-Grey Flagstones, Blue-Grey Flagstones, Constellation Flagstones._

### Screenshot 08 — Clearing

Space definition: `screenshot-clearing`. Authored Global instance: `screenshot-clearing`.

#### Prepare

In Project Start, select `screenshot-clearing` as the current Space and include that same UID in `initialSpaceUids`. Preserve the other supporting startup Spaces. Save and reset the Board, or Build and start a new Game. The live Board Space definition selector explicitly rebuilds the current instance; it does not select another room. Use Manual mode while arranging, then allow real gameplay to settle if an interaction is wanted.

Show the backpack, magpie, portal and readable woodland context. Keep UI closed for this clean overview; the separate backpack screenshot Space definition covers Item Detail.

#### Capture

This is an editable starting set, not an exact reconstruction of an older published screenshot. Spaces store placements and dimensions, not camera, open UI panels, hover or runtime progression. Compose a readable 16:9 view with the actual camera and UI; avoid OS chrome and parked cursors/halos over subjects. Record the real window for UI and cursor content. A Pixi-only Board capture omits the DOM cursor and UI panels. Keep native source captures in a durable archive outside Git, generated crops/exports under `.out/`.

These sets are owned independently by Serakki Press and are not evidence of a continuous Mini playthrough. No screenshot upload or publication is authorized by this preparation.

_Linked: Inventory, Tree, Stone Outcrop, Boarded Portal, Magpie With Key, Dusty Sign, Mossy Root Bench, Clay Vase With Flowers, Empty Wooden Crate, Rocks, A Note For The Road, Campfire._

### About 01 — a stick for the magpie

Space definition UID: `2595935927`. Timeline: `production/scenes/about-stick.jsonl` (5.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/about-stick.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `2595935927`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Stick → Magpie before its first three-second hop. Hold Magpie On Stick.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Apple, Roasted Magpie, Magpie, Wooden Stick, Magpie On Stick, Campfire Burning, Roasted Magpie On Stick, Stone, Roasted Magpie Holding Stone, Corruption, Blooming Round Hedge, Blooming Low Hedge._

### About 02 — a warmer reception

Space definition UID: `2262542561`. Timeline: `production/scenes/about-fire.jsonl` (6.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/about-fire.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `2262542561`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Magpie On Stick → Fire before its lifetime expires. Hold the roasted bird, surrounding Corruption and its ordinary Jump Off result.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Apple, Roasted Magpie, Magpie, Wooden Stick, Magpie On Stick, Campfire Burning, Roasted Magpie On Stick, Stone, Roasted Magpie Holding Stone, Corruption, Blooming Round Hedge, Blooming Low Hedge._

### About 03 — an apple apology

Space definition UID: `1477190130`. Timeline: `production/scenes/about-apple.jsonl` (11.5 s).

#### Prepare and play

Open `project/serakki-press` in Studio, then run `serakki-cli studio play --file project/serakki-press/production/scenes/about-apple.jsonl` from the repository root.

The recipe explicitly resets the ephemeral Studio Board into Space definition `1477190130`, starts ordinary gameplay and pauses at the end. Supporting startup Spaces remain available. Save authoring changes before a take. Keep Studio visible and focused; use the CLI's global `--data` to target an isolated existing Studio instance.

#### Action and result

Stone → Roasted Magpie. Wait for the real six-second Throw Stone lifetime and the returned Roasted Magpie. Apple → that returned bird wherever it has hopped. This later approach resolves a new runtime identity; it never assumes the old (3,3) position. Hold the ordinary Magpie result.

#### Direction

The JSONL timeline owns camera poses, continuous-cell pointer keyframes and primary-button commands. An `itemUid` anchor follows the visible actor and pins its exact runtime identity. Camera and pointer tracks interpolate in the renderer. Leaving or replacing the Board, changing the displayed Space, or hiding/unfocusing the window stops directing.

Record the Studio Board externally, including its game cursor. Gameplay clocks, random movement and job outcomes remain active until the final pause; ordinary random outcomes can require another take. This independently arranged set is not a continuous Mini playthrough.

_Linked: Apple, Roasted Magpie, Magpie, Wooden Stick, Magpie On Stick, Campfire Burning, Roasted Magpie On Stick, Stone, Roasted Magpie Holding Stone, Corruption, Blooming Round Hedge, Blooming Low Hedge._

### About illustration sources

The standalone Press library owns two complete illustrated About banners: Magpie What If (`e4bl6b6l0f6p0nxs7hisaohb`) and Your Next What If (`xtshszugujftrbq9zpdh9p0o`). They were imported once through the supported CLI as lossless Images; decoded RGBA pixels match their PNGs exactly. The PNG files under `.steam/serakki-mini/assets/` are channel exports used by the Store description, not separate editable masters. These illustrations are not gameplay screenshots.

The three About magpie chapters are ordinary `press-about-*` Spaces with their own Notes. Existing loop exports stay frozen; use the actual Game/Board for any new capture. PNG logo masters remain solely in `.pr/brand`.

_Linked: About — Magpie What If, About — Your Next What If._
