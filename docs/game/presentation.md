# Game presentation contract

Player-facing presentation and application behavior of the installed Game and Studio Board. [game.md](game.md) owns gameplay rules, which presentation never changes; [authoring.md](authoring.md) owns authoring syntax; [game-scene](../domains/game-scene.md) owns the canvas input contract and [`createBoardCameraFx`](../../@game/src/game-scene/fx/createBoardCameraFx.ts) the camera controls.

## Principles

- Presentation observes committed Runtime and facts. It never determines readiness, validity, placement, Job state, Tick progress, save or event publication, and never delays simulation settlement or engine commits.
- Feedback may trail canonical Runtime and may redirect, shorten, collapse or skip choreography. A new subscriber never receives old events because another surface is still animating them.
- Explicit Game Menu playback pause is separate from feedback choreography.
- Player commands go through the same engine admission regardless of presentation mode ([game.md](game.md#player-commands-and-item-triggers)).
- Website frame scaling belongs only to the website and never changes the native Game or Studio layout.

## Board rendering

- The Board mask clips ground, ambient and local illumination and relevant Board effects. Excluded cells stay transparent; enabled empty cells still receive light. The mask adds neither walls nor light occlusion: light may reach another enabled region across a hole.
- Pointer targets follow canonical cell validity, never rendered pixels; shadows and cosmetic hover, assistance and drop feedback never affect hit geometry, source energy or position.
- Board Items cast soft artwork-alpha silhouettes around their visible foot. Each local source loses only its own light through its mask; overlapping silhouettes max-combine; ambient and other sources fill the shadow. Sun/Moon shadows reduce only atmospheric ground light and fade toward their tips.
- Competing illumination smoothly suppresses local shadows according to authored shadow capacity, independently of display exposure. During an incoming phase blend the outgoing directional shadow fades as the incoming one gains strength; matching angles share one shadow.
- Artwork uses flat or authored mini-PBR maps, never inferred image geometry. Upright cards and the floor use native isometric depth ordering; held artwork renders above other Items until release.
- Drop highlighting is a muted one-pixel outline without a filled cell.
- The renderer interpolates committed time and command progress within a bounded window and never extrapolates past engine state; a paused world settles. Explicit clock changes use a separate presentation handoff.
- Production Jobs never dim Item artwork. Timed Jobs show Board progress only after remaining duration first falls below authored duration; zero-duration Jobs show none.

### Atmosphere rendering

- An empty daily timeline gives zero ambient; one phase gives a constant appearance. Each additional phase defines an exact appearance and its incoming daily transition, blending the whole scene, including Background, with one linear progress across the authored window. Between windows the last appearance holds.
- One environment display ceiling protects highlights throughout the cycle. Saturation grades visible color without changing physical light; incident linear luminance weights each source's surface saturation against ambient and other sources. Local sources keep their physical energy and range in every environment.
- Atmosphere, Sun/Moon presentation and visual lighting observe the committed clock; visual illumination follows the blend while gameplay phases switch immediately ([game.md](game.md#atmosphere-state-and-phase-rule)).
- Atmosphere Background is decorative scenery behind the Board, including mask holes. It follows timeline and environment-transition weights and a quarter-depth projection of the real camera, with no own clock, playable cells, local Item lighting or gameplay emission ([authoring.md](authoring.md#background-fog-and-board-ao)).

## Board cursor

- The Board draws application-owned cursor artwork ([`BuiltinGameCursors`](../../@game/src/game-scene/constant/BuiltinGameCursors.ts)) across the playable shell and its overlays; outside its viewport and on other screens ordinary cursors resume. Cursor presentation changes no hit geometry or command admission.
- Priority: right-button Pan, Item drag/preview, current DOM surface/control, edge navigation, Item hover, Default.
- Hover cues: default arrow on empty cells and non-interactive shell; open hand on a grabbable Item; pointing hand on an idle Item with the Action trigger whose sole recipe can currently start; Wait on an Item with a running Job, before either idle cue. Unavailable Action recipes fall back to the open hand.
- Cursor selection follows the canonical Item under the pointer, even while its artwork settles. Metadata and camera changes refresh hover under a stationary pointer; modifier keys do not change hover. Overlays, pointer exit and teardown retire hover.
- Controls: enabled controls in Item Detail and Game Menu show the pointing hand, unavailable ones the prohibition symbol, and an accepted UI command awaiting settlement the hourglass, which wins over a control disabled by that operation. The renderer follows actual disabled/inert state.
- The dismissible backdrop around Item Detail and the cheat picker shows a return arrow on the exact backdrop target only; an exiting Item Detail offers no return.
- Pan crossfades to a move cross after the pan threshold. Drag uses a pinch; the drop preview shows sparkles for interaction, exchange arrows for Swap and prohibition for Reject. Released drops show Wait over their own canvas until confirmation settles; cancellation returns directly to hover; source removal, blocking and teardown clear it immediately.
- Edge navigation shows the actual camera motion direction while movement is available; the stronger axis wins at corners, horizontal on ties.
- Transitions never delay input. Wait artwork flips around its hotspot in a CSS cycle and pauses while hidden.
- Cursor size ([Player settings](#player-settings)) scales images, hotspots, shadows and animation together, independent of Board zoom.

## Drag assistance

- Active when Simple mode is enabled. During an admitted Item drag, the held identity, Items whose definition matches one of its Apply selectors, and targets with a matching Receive selector stay fully readable; other Board Items dim ([`dragAssistanceDimAlpha`](../../@game/src/tile-rendering/constant/dragAssistanceDimAlpha.ts)).
- Reverse rules, ordinary Move/Swap and current execution requirements add no targets; drop admission still decides execution.
- Canonical changes refresh the hint without pointer movement; new faces receive it before their first visible frame. Drop, cancel, source removal, Space change and scene departure retire it.
- Rejected Board drops play `item-drop:rejected`; ignored drops and cancelled gestures stay silent.

## Item Detail

- `ui` chooses the interface ([game.md](game.md#player-commands-and-item-triggers)); production-use `ui: "default" | "simple"` chooses input presentation without changing requirements or admission.
- Both interfaces use the available modal size; the description scrolls internally while title and controls stay outside.
- Counters show committed values and effective bounds. Material thumbnails project current Board availability and offer no storage, delivery or withdrawal action. No interface adds an Item-removal control.
- A gone Item keeps its artwork and facts but shows no input panel, progress, Lines or action button.
- Item artwork is the Material's flat Artwork image, never a lit render ([Item Artwork](authoring.md#item-artwork)).

### Action interface

- `ui: "action"` exposes only the sole visible recipe: a Simple recipe shows one named action below the description, a Detailed recipe also its inputs and description. A hidden recipe leaves Item facts without an action.
- A visible unavailable recipe shows its authored blocker hint from the failed Available Condition, respecting Rule and group NOT, behind a subtle separator.
- It projects live Board input availability without peer Lines, Stop or static duration. Title, description, action and hint fit within the artwork's height; the description scrolls with a visible scrollbar.

### Production interface

- `ui: "production"` shows Item information followed by visible manual Lines in one scrollable detail without tabs. The first Line reserves its height at the bottom; scrolling the introduction away reveals a pinned artwork and title. Scrollbars are hidden so overflow never changes width.
- With no visible manual Lines, Item information centers and the artwork expands, without an empty-state message. Bounds animate when the first Line appears or the last leaves.
- Explicit opening aligns the first visible Line below the pinned header. Automatic successors, transformations and Gone transitions keep the scroll position; shorter content clamps it.

### Line controls

- Lines show active paid work and a start action; a separate Stop cancels the displayed Job without refunds or return placement.
- Before start, failed Available or Run while disables a Line; after payment only Run while does. A rule-disabled Line is inert (no start, cancellation, tooltips or hover) and shows the Blocked cursor; its inputs dim and hide their badges. Missing material alone prevents starting without rule-disabled presentation.
- Input badges combine amount or availability and any distance; a full slot shows only a checkmark. Input artwork keeps authored colors at every fill level.
- The input strip scrolls horizontally with edge fades and never wraps or widens Detail. Clickable rows use a pink hover gradient when materials are available, muted gray otherwise; readiness reads the same Board supply as start admission without claiming it. A startable Line shows a Play cue.
- Invariant: no pending count, fill or clear control exists.

### Following and transitions

- Detail observes every committed change, whoever initiated it. Same-identity transformations keep the target. When the viewed Item is removed, Detail follows the Item occupying its last cell in the same Space after that commit; an empty cell ends following.
- The exact terminal snapshot supplies Gone facts. Identity, definition and Gone changes coalesce in fixed windows that later changes never extend, then one crossfade covers the whole Detail; only one live content tree is mounted.
- Live values update immediately. Superseded controls become inert immediately and cannot submit against the replacement.
- After a committed change of current Space or an explicit rebuild of its Board, Detail disables its controls and exits once the Board transition settles. Starting a Line alone leaves Detail open.
- Detail never changes playlist selection or playback.

## Space change notices

- Space navigation and an explicit rebuild use the ordinary whole-Board transition, without delaying or replaying engine work.
- When the viewed room is destroyed, a brief non-blocking message names the lost room and the actual final destination; it claims home only when the final instance is home. Nested or simultaneous destruction produces one explanation; offscreen destruction none.
- A reset of the viewed room shows a rebuild notice naming the surviving instance's final active definition.
- Only destruction of the previously published view explains the final navigation.
- Rollback, subscription replay and save/load publish no historical notices.

## Move and consumption feedback

- Move presentation keeps each source's active and newest pending contact, releasing superseded visual dependencies. A removed target may stay visible until an incoming Move reaches it.
- Consumed material may slide toward its exact consumer on the same visible Board when contact and replacement feedback do not take precedence.
- Cancellation and geometry rebase retire pending visual ownership; obsolete callbacks cannot revive a retired actor. Feedback follows causal contact order.

## Audio

### Music

- A new game without a default playlist starts in silence ([authoring.md](authoring.md#music-and-playlists)). The mixer observes the committed selection ([game.md](game.md#playlist-selection)).
- Native application entry starts the default Serapack's default playlist once sound preferences and package media are ready. Missing defaults, empty playlists and audio failures stay silent without blocking startup or rolling back commands.
- [`PackageAudio`](../../@game/src/game-audio/service/PackageAudio.ts) leases one package mixer across launcher pages, tutorial, letter and installed Game; the same package ID and content hash keep media, track position and shuffle. Selecting another Serapack or entering Studio retires it.
- A newly attached Game applies its saved playlist before first unlock, or through the crossfade if already playing. Retiring a Game stops its SFX without closing package playback.
- Autoplay denial retries on permitted input. A change draws a random track from the new pool and crossfades; selecting the same playlist keeps the track and position.

### SFX

- SFX use an independent bounded voice mixer. Zero master or SFX volume skips new loads and playback; Music continues at zero gain.
- Each event has one assigned SFX in a global map. Item `ui` and `trigger` never mute committed event sounds.
- Within one batch, `item:moved` owns that identity's relocation sound; its surviving `item:placed` adds none.
- Committed gameplay SFX play only for facts rooted in the presented Space at that commit; hidden Spaces simulate silently. Audio never reconstructs history from endpoint snapshots.
- Live navigation emits one sound. A navigation that reports destination initialization uses the assigned Space initialized sound in preference to Space changed. Initial loading, reopening Board and resync snapshots are silent.
- Sound-preference read failure uses the default mix without persisting the fallback.

## Game entry and tutorial

- Serakki and Mini share a three-page tutorial of real practice sessions from the bundled tutorial pack: dragging (axe onto log, and a pillow onto a puppy that moves by itself), production (making a campfire at the camp) and portals (camp and clearing), closed by a note that other initialized places keep simulating at the same pace, pausing stops the whole world and day/night uses one shared clock. The dragging and portal examples carry a translated heading and copy ([`TutorialPages`](../../@game/src/game-onboarding/constant/TutorialPages.ts) owns their source); the production example shows only its Board. A missing example shows as unavailable without blocking entry. Practice never touches the selected Serapack's saves or installed Game.
- Outside New Game, a Current save skips entry; New Game ignores Current and Enter replaces it; Hard reset clears it. Main Menu from a New Game entry leaves the old Current in place. When entry is shown, the `tutorialSeen` preference decides the start: unset shows the tutorial pages, set starts at the letter, and set without a letter skips entry.
- Entering the world from entry sets `tutorialSeen` when it is still unset: **Enter world** on the letter, or finishing or skipping the tutorial of a pack without a letter. Page navigation, Skip to the letter and Main Menu do not. A failed preference write never blocks entering.
- Letter: the nonblank `meta.introduction` is the final entry screen, as scrollable Markdown with authored translations. Skip goes to the letter. Missing or wrongly typed images show their caption without blocking entry.
- Before **Enter world**, entry owns only static package presentation and isolated practice; it creates no session, Board or save writer. Enter admits the ordinary installed-game load once. Leaving entry retires its media leases and practice sessions.
- Main Menu stays available through tutorial and letter. Studio's live Board never mounts the entry flow.

## Player settings

- Settings → Game and Sound are global application preferences, independent of saves and Serapacks; Game Menu reuses the same model.
- **Simple mode**: one global choice applying to the current and later installed Games; State never stores it. Studio Board, tutorial and public demos use explicit isolated inputs. Effect: [Drag assistance](#drag-assistance).
- **Tutorial completed** exposes `tutorialSeen` in both directions; Serakki and Mini share it within one preferences store.
- **Cheats**: one global choice for the current and later installed Games; State never stores it. Effect: [Cheat controls](#cheat-controls).
- **Cursor size**: one slider ([`CursorSize`](../../@game/src/settings/constant/CursorSize.ts)) with a passive preview.

## Game Menu and pause

- The installed Board opens Game Menu on system suspend or screen lock. Game Menu pauses automatic Tick throughout entering, open and exiting phases; leaving Board pauses its exact session.
- Newly loaded, restored and reset installed sessions start paused until Board is ready. Playback resumes only after completed menu closure on Board or an actual return to Board; time on other pages is discarded. Studio resumes its original mode, including Manual.
- Settings, Cheats and Load open local cards above the retained, inert menu without adding history or unmounting the Board. Back and Escape close only the active card. Each card keeps its menu action claim, so lower menu commands and F5/F9 cannot run behind it.
- Cheats refuses Back synchronously while a Speed up mutation is pending.
- Preference commands keep their acceptance and persistence across card closure.

## Save and load controls

Slots and cadence belong to [version.md](../engineering/version.md#save-slots).

- Game Menu Save writes only Manual, immediately. F5 writes Manual and F9 loads Manual through the same menu command and restore lifecycle; held-key repeats and overlapping save/load actions are ignored, and missing Manual is reported in game.
- The Load card lists every slot, including unavailable ones, with relative age and exact local saved-at time. Each opening reads fresh metadata; a recoverable read failure offers Retry without discarding the session.
- Loading validates the selected save before discarding the live session, then restores it as Current without saving the abandoned world or rotating checkpoints. Normal startup uses Current, with no silent fallback.
- Opening a new Game or Studio document replaces the previous application session and discards its unsaved progress without a final save ([architecture.md](../engineering/architecture.md#process-and-runtime-roots)).

## Cheat controls

- The Cheats preference is the only gate ([game.md](game.md#cheats-and-speed-up)). While it is on, Game Menu shows the Cheats card, the item picker opens, and Backspace or Delete removes the actively dragged Item through `item.remove`; text editing, modifiers, key repeat and an ordinary press never admit removal. Studio Board offers the picker and drag removal unconditionally.
- Turning Cheats off closes the Cheats card and the item picker and returns the simulation speed to 1×.
- The cheat Item picker captures the viewport center at confirmation as the Drop anchor; the command carries only the Space instance and origin. Scene transition or retirement admits no spawn.

## Hard reset

- Game Menu Hard reset is renderer lifecycle, not an authored Item command: it discards the exact Game without a final save, clears its complete save set (Current, Manual, checkpoints) and returns to entry, which then follows the `tutorialSeen` preference.
- Settings Hard reset removes the whole selected data root through a main-process relaunch ([`requestApplicationHardResetFx`](../../@game/main/requestApplicationHardResetFx.ts)).
