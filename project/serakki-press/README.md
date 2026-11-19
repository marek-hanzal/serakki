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

## External scene playback

[`tools/press/press.ts`](../../tools/press/press.ts) animates camera and native mouse
input in the actual Studio Board window. Each play prepares a fresh ephemeral
session. It does not record, capture screenshots, request saves or write evidence.
Record the application externally.
All 18 PR sets and three About chapters have named timelines. The player remains
source-only; its former root commands are unavailable and its mise task has not
been restored.
[`garden`](production/scenes/garden.json) plays the full water → magpie → dirty
sprout → shower gag. [`about-apple`](production/scenes/about-apple.json) follows
the returning roasted magpie wherever its ordinary movement takes it.

Build current Studio after engine/application changes. To open a scene manually
without the pending player task:

```sh
mise -C @studio run build-macos
mise -C @studio run preview-macos -- -- --studio ../project/serakki-press --space 3184766948 --paused --control 9222
```

`play` launches the prepared application with `--studio <project directory>`,
`--space <numeric Space definition UID>`, `--paused` and `--control <port>`.
It waits for the exact new session, expands the Board with F, sets the opening camera/cursor, counts
down three seconds and starts ordinary gameplay with directing. Completion or
interruption pauses the owned session. Interruption cancels a held drag before
releasing the native mouse button. Record the application externally.

The default application is `@studio/.out/desktop/release/mac-arm64/Serakki Studio.app`;
`--app` accepts another prepared `.app` or native executable. `--port` selects the
loopback Chromium control port (default 9222). An existing compatible application
accepts repeat launches from its plain Studio Board or main menu; return from
editing forms first. A running instance's control port cannot change.

For a separate instance alongside your normal Studio:

```sh
mise -C @studio run preview-macos -- -- --studio ../project/serakki-press --space 3184766948 --paused --control 9223 --port 32426 --data /absolute/path/to/.out/press-player/native
```

Explicit `--data` isolates application and Chromium data; native `--port` selects
its HTTP listener. Repeat the same command to prepare another clean take in that
instance. The normal application's project and live Board remain independent.
The source-only player owns its launch and needs no prior manual launch.
Scene discovery, timelines and short names belong to this project.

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
bursting through overdue frames. [`production/motion.ts`](../../tools/press/motion.ts)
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
another attempt. A pending admitted Board command pauses the directing timeline
until it settles, within the same eight-second limit; it does not retire the Board.
No Shift shortcut is used: click-driven scenes use ordinary left clicks on their Press `direct` actors.

Mouse press/move/release uses native Chromium input and the current game cursor.
Ordinary hit testing, merge rules and clocks remain active. A retired canvas,
hidden window or open menu stops animation. Interruption cancels a held drag
through ordinary pointer cancellation before release; camera and focus ownership
are released on exit.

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
mise -C @cli run compile
mise -C @cli run run -- game build --project ../project/serakki-press
```
