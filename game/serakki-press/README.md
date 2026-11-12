# Serakki Press

Standalone Studio authoring project for PR sets and press-kit resources. Open
`game/serakki-press` in Studio. It owns a one-time copy of Mini gameplay
definitions and the physical media those definitions use; it has no source links,
inheritance or synchronization with the other projects.

The PR sets are independently arranged adaptations, **not a current real Mini
playthrough**. The scenes use the current engine's gameplay clocks, movement and
cross-space outcomes. Click-driven Items use `trigger: default-production`.
The Archaeologist and Present Time Selector have explicit Press Defaults for
Trace The Western Observatory and Turn To The Past.

The Library capture has its own Present, Past and Future selector Items, with fresh
Line UIDs and exact self/transition references. Their positioned outputs
target only the `press-archive-time-travel` global instance; the canonical Clock
Archive and its original selectors remain unchanged. The Library timeline anchors
the capture-specific Present selector.

Archive time-transition Lines use `ui: simple`, as in Mini. Their furniture and
prop inputs stay hidden in Item Detail; requirements, consumption, timing and
outcomes retain their ordinary gameplay behavior.

## Scenes

| Play name | Scene | Space UID | Global instance |
| --- | --- | --- | --- |
| `garden` | PR 01 — Garden — an unwelcome gift | `press-garden-magpie-shower` | `press-garden-magpie-shower` |
| `mine` | PR 02 — Mine — bring a brighter idea | `press-mine-light-reveal` | `press-mine-light-reveal` |
| `gargoyle` | PR 03 — Castle — tickled gargoyle | `press-gargoyle-tickle` | `press-gargoyle-tickle` |
| `gallery` | PR 04 — Galleries — try another colour | `press-gallery-colours` | `press-gallery-colours` |
| `observatory` | PR 05 — Observatory — a slightly dirty star | `press-observatory-star` | `press-observatory-star` |
| `library` | PR 06 — Library — even through time | `press-archive-time-travel` | `press-archive-time-travel` |
| `possession` | PR 07 — Castle — borrow some armour | `press-castle-possession` | `press-castle-possession` |
| `castle` | PR 08 — Castle — a room with company | `press-castle-overview` | `press-castle-overview` |
| `nightlight` | PR 09 — Castle — a rather bright nightlight | `press-castle-nightlight` | `press-castle-nightlight` |
| `discovery` | PR 10 — Homeland — open a new path | `press-hub-discovery` | `press-hub-discovery` |
| `homeward` | PR 11 — Homeland — a way home | `press-homeward-portal` | `press-homeward-portal` |
| `hedge` | PR 12 — Garden — lunch over the hedge | `press-garden-hedge-lunch` | `press-garden-hedge-lunch` |
| `socks` | PR 13 — Underworld — lost property | `press-underworld-socks` | `press-underworld-socks` |
| `reception` | PR 14 — Underworld — reception is open | `press-underworld-reception` | `press-underworld-reception` |
| `slippers` | PR 15 — Underworld — a little comfort | `press-underworld-slippers` | `press-underworld-slippers` |
| `grim` | PR 16 — Forest — an unexpected visitor | `press-forest-grim` | `press-forest-grim` |
| `feather` | PR 17 — Garden — ask for a feather | `press-magpie-feather` | `press-magpie-feather` |
| `duel` | PR 18 — Castle — a very civil duel | `press-bouquet-duel` | `press-bouquet-duel` |

Each scene has a timeline under [`production/scenes/`](production/scenes) and
a Studio Note explaining its action → result, staging and ordinary random risks.
The production-desk Note
links the whole workflow. The 26 original Mini Spaces remain available because
authored rules and supporting Spaces refer to them.

`argc press play <name>` opens Studio directly on a fresh, paused session of that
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

| Play name | Space definition | Space | Action and result |
| --- | --- | --- | --- |
| `about-stick` | `press-about-01-stick` | `press-about-01-stick` | Stick → Magpie → Magpie On Stick |
| `about-fire` | `press-about-02-fire` | `press-about-02-fire` | Magpie On Stick → Fire → roasted bird and Corruption |
| `about-apple` | `press-about-03-apple` | `press-about-03-apple` | Stone interaction, then Apple → ordinary Magpie |

## Screenshot sets

Eight additional Spaces match the subjects and order of the selected Steam
gallery. They are editable starting layouts, not pixel-exact recreations of old
screenshots. Each has a dedicated Studio Note with framing and UI instructions.

| Space definition | Space | Subject |
| --- | --- | --- |
| `screenshot-colour-galleries` | `screenshot-colour-galleries` | Colour Galleries |
| `screenshot-haunted-castle` | `screenshot-haunted-castle` | Haunted Castle |
| `screenshot-backpack-ui` | `screenshot-backpack-ui` | Inventory Door detail and Return Outside |
| `screenshot-royal-nursery` | `screenshot-royal-nursery` | Royal Nursery |
| `screenshot-shrine-garden` | `screenshot-shrine-garden` | Shrine Garden |
| `screenshot-observatory` | `screenshot-observatory` | Observatory |
| `screenshot-mirror-archive` | `screenshot-mirror-archive` | Mirror Archive |
| `screenshot-clearing` | `screenshot-clearing` | Clearing |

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
| Press World Landscape | `zhipt16sqcilq3wdvc08m7e0` |
| Press World Portrait | `hs9qavz1gmg27nndtj5e41cq` |
| Press World Library Hero | `fv1f1izsg47ko3f3weh1gaof` |

These generated illustrations are not gameplay screenshots. Their original PNGs
were imported once through the supported CLI; decoded RGBA pixels match exactly.
Author future plate changes here. Steam uses this project's knight and magpie
Artwork too;
[`production/steam-mini.json`](production/steam-mini.json) owns their composition.

The two complete About illustration sources are also portable Images:
`e4bl6b6l0f6p0nxs7hisaohb` (Magpie What If) and
`xtshszugujftrbq9zpdh9p0o` (Your Next What If). Their PNGs under Steam assets
remain channel exports. Both imports preserve decoded RGBA pixels exactly.

## Static channel exports

[`production/graphics.ts`](production/graphics.ts) and its manifest own static
composition and format conversion. Run from the repository root:

```sh
argc tool game/serakki-press/production/graphics.ts
```

The root command file forwards tool entrypoints and arguments; it owns no scene
names, crops, hashes or screenshot repairs. The 14 Mini Store/Library/icon exports
remain unchanged. Working files stay under `.out/press/graphics/`.

## External scene playback

[`production/press.ts`](production/press.ts) animates camera and native mouse
input in the actual Studio Board window. Each play prepares a fresh ephemeral
session. It does not record, capture screenshots, request saves or write evidence.
Record the application externally.
All 18 PR sets and three About chapters have named timelines.
[`garden`](production/scenes/garden.json) plays the full water → magpie → dirty
sprout → shower gag. [`about-apple`](production/scenes/about-apple.json) follows
the returning roasted magpie wherever its ordinary movement takes it.

Build the current native application once after engine/application changes:

```sh
argc build-macos --project game/serakki-press
argc press list
argc press play garden
```

`play` launches the prepared application with `--studio <project directory>`,
`--space <Space UID>`, `--paused` and `--control <port>`. It waits for the exact
new session, expands the Board with F, sets the opening camera/cursor, counts
down three seconds and starts ordinary gameplay with directing. Completion or
interruption pauses the owned session. Interruption cancels a held drag before
releasing the native mouse button. Record the application externally.

The default application is `.out/preview/macos/game/mac-arm64/Serakki Preview.app`;
`--app` accepts another prepared `.app` or native executable. `--port` selects the
loopback Chromium control port (default 9222). An existing compatible application
accepts repeat launches from its plain Studio Board or main menu; return from
editing forms first. A running instance's control port cannot change.

For a separate instance alongside your normal Studio:

```sh
argc press play garden --port 9223 --app-port 32426 --data .out/press-player/native
```

Explicit `--data` isolates application and Chromium data; `--app-port` selects
its HTTP listener. Repeat the same command to prepare another clean take in that
instance. The normal application's project and live Board remain independent.
`argc press start` remains an optional development launch; `play` needs no prior
manual launch. Scene discovery, timelines and short names belong to this project.

The player supplies an invocation UUID through `--launch` and accepts only the
matching acquired Studio session. Failed launches cannot replay an old matching
Board. Playback uses the exact mounted `StudioBoardPlayback` event bridge to
acknowledge automatic/manual simulation changes; it installs no runtime global.
Keep the window visible while playing.

Camera keyframes carry the ordinary `camera` pose command: Board-relative center
and absolute zoom. Pointer keyframes use continuous **cell coordinates**, so
cell (7, 3)'s center is (7.5, 3.5). Geometry comes from the selected Space definition and
the existing Board layout operation.
The player projects cell offsets through the renderer's fixed isometric view and
inverts that projection for located visual centers, including raised artwork.
Playback targets 60 Hz from elapsed time and skips missed deadlines rather than
bursting through overdue frames. [`production/motion.ts`](production/motion.ts)
owns the pointer path: gently curved approaches, asymmetric acceleration and
small, smooth irregular drift while moving. A stationary hold stays still, with
at most one subpixel nudge after a longer pause, then settles before the next
action. Drift is measured in CSS pixels. The timeline's hash
seeds the motion so repeated takes follow the same path. Button contacts have explicit pointer keyframes; drift settles around each
grip/drop. An optional `itemUid` on a pointer keyframe binds its cell hint to the
nearest live matching actor. The read-only `locate` canvas event returns the
actual visible center after the camera pose. The approach pins the actor’s exact
runtime ID and follows its motion; disappearance never switches to a duplicate.
Consecutive anchors with the same UID and hint share that binding. After another
anchor, a later occurrence resolves anew, which handles the returned About bird.
The departure point stays fixed while dragging, so the held source cannot feed
cursor movement back into itself.

A contact targeting an Item waits up to eight seconds for that exact actor to be
visible and finish positional travel. The directing timeline pauses during that
wait; ordinary gameplay continues. A missing/retired target then stops playback.
Live clock choices and random outcomes remain gameplay, so some takes need
another attempt. No Shift shortcut is used: click-driven scenes use ordinary
left clicks on their Press `direct` actors.

Mouse press/move/release uses native Chromium input and the current game cursor.
Ordinary hit testing, merge rules and clocks remain active. A retired canvas,
hidden window or open menu stops animation. Interruption cancels a held drag
through ordinary pointer cancellation before release; camera and focus ownership
are released on exit.

```sh
argc tool node_modules/typescript/lib/tsc.js \
  -p game/serakki-press/production/tsconfig.json --noEmit
```

**Trailer work remains paused.** Future recording must use the newly created
game cursors and the owner’s revised workflow. Capture the actual Game/Board
window. A Board canvas screenshot omits the DOM cursor. This project does not
publish, render a trailer or alter the real Mini/full game saves.

The old custom recorder, replay/gallery-save helpers, screenshot retouches and
trailer-rendering scripts have been removed. New footage comes from this project
in the actual Game/Board. Necessary frozen trailer metadata and selected exports
remain for reference, and superseded material has a recovery archive outside Git.

Keep channel copy and delivery records under `.pr/` / `.steam/`. Keep raw footage
in a persistent archive outside Git and generated exports/evidence under `.out/`.
Studio Build writes the existing ignored `build/` output. See
[development commands](../../wiki/_internal/engineering/development.md) for validation, Build and Preview.

```sh
argc build-game --project game/serakki-press
```
