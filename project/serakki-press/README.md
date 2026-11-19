# Serakki Press

Standalone Studio authoring project for PR sets and press-kit resources. Open
`project/serakki-press` in Studio. It owns a one-time copy of Mini gameplay
definitions and the physical media those definitions use; it has no source links,
inheritance or synchronization with the other projects.

The PR sets are independently arranged adaptations, **not a current real Mini
playthrough**. The scenes use the current engine's gameplay clocks, movement and
cross-space outcomes. Click-driven Items use `trigger: default-production`.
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

The source-only Press player opens Studio directly on a fresh, paused session of that
scene's named Space. Supporting startup rooms stay available. Project Start is
never rewritten, and no per-take game Build is needed. Repeating the command
creates a new session even for the same scene.

Spaces store dimensions and placements. The timeline JSONs separately own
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
The three illustration plates are Images owned here and used directly by Steam
composition recipes:

| Image | Resource UID |
| --- | --- |
| Press World Landscape | `1243880164` |
| Press World Portrait | `1237384944` |
| Press World Library Hero | `2813569994` |

These generated illustrations are not gameplay screenshots. Their original PNGs
were imported once through the supported CLI; decoded RGBA pixels match exactly.
Author future plate changes here. Steam uses this project's knight and magpie
Artwork too;
[`production/steam-mini.json`](production/steam-mini.json) owns their composition.

The two complete About illustration sources are also portable Images:
`1930882653` (Magpie What If) and
`3889790747` (Your Next What If). Their PNGs under Steam assets
remain channel exports. Both imports preserve decoded RGBA pixels exactly.

## Static channel exports

[`tools/press/graphics.ts`](../../tools/press/graphics.ts) and its manifest own static
composition and format conversion. Its mise entrypoint has not been restored;
there is no current repository command for these exports.

The script owns composition and format conversion. Working files stay under
`.out/press/graphics/`.

## Studio scene playback

The 21 timelines under [`production/scenes/`](production/scenes) use Studio's
shared JSONL [Board command contract](../../@studio/src/studio-command/README.md).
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
