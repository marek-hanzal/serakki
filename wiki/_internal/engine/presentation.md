# Game presentation contract

This document owns player-facing presentation and application behavior of the installed Game and Studio Board.

- [`game.md`](game.md) owns gameplay rules. Presentation never changes them.
- [`game-config` README](../../../@game/src/game-config/README.md) owns authoring syntax.
- [Game Scene](../../../@game/src/game-scene/README.md) owns the exact external canvas input contract.

## Contents

- [Principles](#principles)
- [Board camera](#board-camera)
- [Board rendering](#board-rendering)
  - [Atmosphere rendering](#atmosphere-rendering)
- [Board cursor](#board-cursor)
- [Drag assistance](#drag-assistance)
- [Item Detail](#item-detail)
  - [Action interface](#action-interface)
  - [Production interface](#production-interface)
  - [Line controls](#line-controls)
  - [Following and transitions](#following-and-transitions)
- [Space change notices](#space-change-notices)
- [Move and consumption feedback](#move-and-consumption-feedback)
- [Audio](#audio)
  - [Music](#music)
  - [SFX](#sfx)
- [Game entry and tutorial](#game-entry-and-tutorial)
- [Player settings](#player-settings)
- [Game Menu and pause](#game-menu-and-pause)
- [Saves and slots](#saves-and-slots)
- [Cheat controls](#cheat-controls)
- [Hard reset](#hard-reset)

## Principles

- Presentation observes committed Runtime and facts. It never determines readiness, validity, placement, Job state, Tick progress, save or event publication.
- Feedback may trail canonical Runtime and may redirect, shorten, collapse or skip choreography.
- A new subscriber never receives old events because another surface is still animating them.
- Presentation never delays simulation settlement or engine commits.
- Explicit Game Menu playback pause is separate from feedback choreography.
- Player commands go through the same engine admission regardless of presentation mode ([game.md](game.md#player-commands-and-item-triggers)).
- Website frame scaling belongs only to the website and never changes the native Game or Studio layout.

## Board camera

- Pointer-anchored wheel/pinch zoom, right drag, WASD/arrow movement, edge navigation and `0` to fit.
- WASD and arrows work while dragging an Item and while zooming.
- Keyboard movement accelerates smoothly and coasts briefly after release; diagonals move at straight-line speed.
- Keyboard screen travel slows when zoomed out and speeds up when zoomed in.
- Keyboard and external analog direction share one camera movement owner.
- External analog intensity controls speed, preserves arbitrary direction and responds immediately, independent of zoom.
- One external camera port controls simultaneous pan/zoom, exact Board-relative framing (percentages select the view center), whole-Board fit and release.
- Zero external input holds the view still; releasing the port restores ordinary navigation.
- Held WASD/arrow keys take priority and never resume a stale external command afterward.
- Text editing and blocking overlays retire camera movement.

## Board rendering

- The Board mask clips ground, ambient and local illumination and relevant Board effects.
- Excluded cells stay transparent; enabled empty cells still receive light.
- The mask adds neither walls nor light occlusion: light may reach another enabled region across a hole. Hop travel presentation is unchanged.
- Pointer targets follow canonical cell validity, never rendered pixels.
- Board Items cast soft artwork-alpha silhouettes onto the Board in the isometric view around their visible foot.
- Each local source loses only its own light through its mask. Overlapping silhouettes max-combine instead of darkening twice. Ambient and other sources fill the shadow.
- Sun/Moon shadows reduce only atmospheric ground light and soften and fade toward their tips.
- Competing illumination smoothly suppresses local shadows according to authored shadow capacity, independently of display exposure.
- Timeline phases author directional shadow angle and strength. During an incoming blend the outgoing shadow fades as the incoming one gains strength at its own angle; matching angles share one shadow.
- Shadows stay below artwork and never affect hit geometry.
- The stylized lighting model keeps two-dimensional source falloff and alpha silhouettes.
- Artwork uses flat or authored mini-PBR maps, never inferred image geometry.
- Upright cards and the floor use native isometric depth ordering. Held artwork renders above other Items and returns to depth ordering on release.
- ACES Filmic supplies the final display response.
- Cosmetic hover, assistance and drop feedback never change physical source energy or position.
- Drop highlighting is a muted one-pixel outline without a filled cell.
- The renderer interpolates committed time and command progress for at most 100 ms and never extrapolates past engine state. A paused world settles.
- Explicit clock changes use a separate 300 ms presentation handoff.
- Production Jobs never dim Item artwork.
- On the Board, timed Jobs show production progress only after remaining duration first falls below authored duration; zero-duration Jobs show no progress indicator.

### Atmosphere rendering

- An empty daily timeline gives zero ambient; one phase gives a constant appearance.
- Each additional phase defines an exact appearance and its incoming daily transition.
- A nonzero daily transition blends the whole scene, including Background, with one linear progress across the complete authored window, reaching the new appearance at the phase time.
- Between windows, the last appearance holds.
- One environment display ceiling protects highlights throughout the cycle.
- Saturation grades visible color without changing physical light.
- Each source has its own surface saturation; incident linear luminance weights its contribution against ambient and other sources.
- Local sources keep their physical energy and range in every environment.
- Weather particles are separate work.
- Atmosphere, Sun/Moon presentation and visual lighting observe the committed clock; visual illumination follows the blend while gameplay phases switch immediately ([game.md](game.md#atmosphere-state-and-phase-rule)).
- Atmosphere Background is decorative scenery behind the Board, including mask holes.
  - Each timeline phase can supply one appearance.
  - Visibility, color, optional Material, repeating tile scale and illumination are independent of ground and Item light.
  - It follows timeline and environment-transition weights and a quarter-depth projection of the real camera.
  - It has no own clock, playable cells, local Item lighting or gameplay emission.
  - [game-config README](../../../@game/src/game-config/README.md#background-fog-and-board-ao) owns its schema, tiling and coordinates.

## Board cursor

- The Board draws application-owned cursor artwork across the playable shell and its overlays. The shell suppresses native cursors; outside its viewport ordinary application cursors resume. Other screens keep ordinary cursors.
- Cursor presentation changes no hit geometry or command admission.
- Priority: right-button Pan, Item drag/preview, current DOM surface/control, edge navigation, Item hover, Default.
- Hover cues:
  - Default arrow: empty cells and non-interactive shell areas.
  - Open right hand: a grabbable Board Item.
  - Pointing right hand: an idle Item with the Action trigger whose sole recipe can currently start. Modifiers keep the ordinary Grab for Open.
  - Hourglass (Wait): a Board Item with a running Job, before either idle cue; its click and drag admission are unchanged.
  - Unavailable Action recipes fall back to the open hand while grabbing is available.
- Key changes refresh a stationary pointer; native pointer events sync held modifiers on entry; blur clears the preview.
- Click intent is captured at press. A short press keeps the hover cursor until drag admission.
- Metadata and camera changes refresh hover under a stationary pointer.
- Cursor selection follows the canonical Item under the pointer, even while its artwork settles; hover growth and input admission wait for travel and pending-drop ownership.
- Overlays, pointer exit and teardown retire hover.
- Controls:
  - Enabled controls in Item Detail and Game Menu show the pointing hand.
  - Unavailable controls show the prohibition symbol.
  - An accepted UI command awaiting settlement (saves, save-slot reads, Item controls) shows the hourglass; pending intent wins over a control disabled by that operation.
  - The renderer follows actual disabled/inert state, including changes under a stationary pointer.
- The dismissible backdrop around Item Detail and the cheat picker shows a return arrow, on the exact backdrop target only. An exiting Item Detail offers no return. A pending picker may close while its admitted spawn completes.
- Pan: after right drag crosses the pan threshold, the cursor crossfades to a centered move cross. Release, cancellation, blocking and camera teardown restore the gesture cursor.
- Drag: an admitted Item drag uses a right-hand pinch with its hotspot between the fingertips.
  - The drop preview shows two large magic sparkles for interaction, circular exchange arrows for Swap and a prohibition symbol for Reject. Ordinary Move and same-location drops keep the pinch.
  - Release and cancellation publish the canonical hover target before clearing the drag cursor.
  - Released drops show Wait over that drop's own canvas only until confirmation settles, then restore hover. Cancellation returns directly to hover.
  - Source removal, blocking and teardown clear it immediately.
  - A new drag or pan may override a pending Wait without changing admission.
- Edge navigation shows the direction of actual camera motion only while movement is available; the stronger axis wins at corners, horizontal on ties.
- Opacity transitions last 75 ms and never delay input.
- Wait artwork holds and flips 180 degrees in a 2.4 s CSS cycle around its hotspot, including authored replacements. Hidden or unselected Wait pauses. Its soft shadow stays below the rotating artwork.
- Authored `cursors` slots override the pointer, pan, drag/drop and four edge-navigation built-ins, with their own image-relative hotspots.
- Size: see [Player settings](#player-settings). Images, hotspots, shadows and Wait animation scale together and stay aligned to the same screen click point during crossfades, independent of Board zoom.

## Drag assistance

- Active when Simple mode is enabled ([Player settings](#player-settings)).
- During an admitted Item drag, the held identity, Items whose definition matches one of its Apply selectors, and targets with a matching Receive selector stay fully readable. Other Board Items use 50% opacity.
- Opacity blends from the current visible state and can reverse mid-fade when a drag starts or ends.
- Reverse rules, ordinary Move/Swap and current execution requirements add no targets. Drop admission still decides execution.
- Canonical changes refresh the hint without pointer movement; new and replaced faces receive it before their first visible frame, including arrival/travel.
- Drop, cancel, source removal, Space change and scene departure retire the hint.
- Rejected Board drops play the shared `item-drop:rejected` SFX; ignored drops and cancelled gestures stay silent.

## Item Detail

- `ui` chooses the interface ([game.md](game.md#player-commands-and-item-triggers)); engine Production commands never branch on it.
- Production-use `ui: "default" | "simple"` chooses input presentation inside the selected interface without changing requirements or admission.
- Both interfaces use the available modal width and height inside their displayed parent. The description has a maximum height and scrolls internally; title and controls stay outside that scroll.
- Counters show committed values and actual effective bounds, with names from the catalogue.
- Item Detail material thumbnails project current Board availability and offer no storage, delivery or withdrawal action.
- No interface adds an Item-removal control; an authored Production may remove its owner.
- A gone Item keeps its artwork and facts but shows no input panel, progress, Lines or action button.

### Action interface

- `ui: "action"` exposes only the sole visible recipe.
- A Simple recipe shows Item facts and one named action below the description (`ItemDetailActionSimpleLine`).
- A Detailed recipe also shows its inputs and description (`ItemDetailActionDetailedLine`).
- A hidden recipe leaves Item facts without an action.
- A visible unavailable recipe shows its authored blocker hint from the failed Available Condition, respecting Rule and group NOT.
- Both project live Board input availability, without peer Lines, Stop or static duration, and keep the active work display under the artwork.
- Layout: title, description, action and rule hint fit within the artwork's height. The description grows into the remaining space, then scrolls with a visible native scrollbar.
- Every rule hint has a subtle separator above it, with or without an action button.
- The artwork shows Production progress only, after remaining duration first falls below authored duration.

### Production interface

- `ui: "production"` shows Item information followed by visible manual Lines in one scrollable detail, without tabs.
- The first Line and its end marker reserve their native height at the bottom; the introduction fills the rest with artwork and a description that scrolls only after reaching that space.
- Additional Lines extend the same vertical scroll. Scrolling the introduction away reveals a pinned artwork and title.
- Production detail and its description scroll with hidden scrollbars, so overflow never changes their width.
- With no visible manual Lines, Item information centers vertically and the artwork expands, without an empty-state message. A long title-and-description block shares the artwork's bounds and scrolls internally.
- Artwork and text bounds animate together when the first Line appears or the last leaves, while Detail stays open.
- Rows span the detail width; overflowing content scrolls instead of shrinking to fit.
- Explicitly opening Production Detail aligns the first visible Line below the pinned header, within the scroll range, independently of active work. With no visible Lines the introduction stays visible.
- Automatic successors, transformations and Gone transitions keep the scroll position; shorter content clamps it.

### Line controls

- Lines show active paid work and a start action. A separate Stop cancels the displayed Job without refunds or return placement.
- Action Detail exposes only the named start action; full Production Detail shows all visible manual Lines with explicit starts and Job controls.
- Before start, failed Available or Run while disables a Line; after payment, only Run while does. Losing Available never disables paid work or its cancellation.
- A rule-disabled Line is inert in both interfaces: no start or cancellation, tooltips or hover feedback; the whole surface shows the Blocked cursor.
- Rule-disabled inputs keep authored colors, dimmed, and hide their entire badge. An individual slot without material still shows its badge.
- Missing material alone prevents starting but does not apply rule-disabled presentation.
- Input badges combine amount or availability state and any distance, separated by a centered dot. A full slot shows only a checkmark at the badge's minimum width.
- Input artwork keeps authored colors at every fill level; full slots have a subtle opacity reduction.
- Detailed recipe artwork is a right-aligned thumbnail the size of input icons. Inputs and output share one inset row; the input strip scrolls horizontally with hidden scrollbars and edge fades and never wraps or widens Detail. Without artwork, the strip takes the full width.
- The strip stays fully colored while idle, including missing materials or rule-disabled; active Jobs keep their color reveal.
- Clickable rows use an animated pink hover gradient when materials are available and muted gray when missing. Readiness reads the same Board supply as start admission without claiming it.
- A startable Line (requirements available, owner without active Job) shows a circular Play cue. Pending or unavailable rows show none.
- Row activation and cues use canonical immediate start admission.
- Invariant: no pending count, fill or clear control exists.

### Following and transitions

- Detail observes every committed change, whoever initiated it.
- Same-identity transformations keep the target.
- When the viewed Item is removed, Detail follows the Item occupying its last cell in the same Space after that commit. An empty cell ends following; later arrivals never revive it.
- The exact terminal snapshot supplies Gone facts. Following and terminal retention happen before rendering, including batched replacement chains.
- Identity, definition and Gone changes coalesce in fixed 200 ms windows; later changes never extend a window.
- A 320 ms crossfade covers the whole Detail for every interface combination, for example a consumed blueprint followed by its replacement building.
- The modal frame stays in place; native scrolling keeps its preservation and clamping.
- Only one live content tree is mounted, with no queue of intermediate panels.
- Live values update immediately; the deadline keeps its projection until committed.
- Superseded controls become inert immediately and cannot submit against the replacement.
- Closing or retiring Detail cancels its pending window; without native transitions, updates are ordinary.
- After a committed change of current Space or an explicit rebuild of its Board, Detail disables its controls immediately and delays its exit until the Board transition settles, without returning focus to the previous Board. Starting a Line alone leaves Detail open.
- Opening, changing or closing Detail never changes playlist selection or playback.

## Space change notices

- Space navigation and an explicit Space rebuild use the ordinary whole-Board Space transition, without delaying or replaying engine work.
- When the viewed room is destroyed, the transition and a brief non-blocking message name the lost room and the actual final destination. The message claims home only when the final instance is home.
- Only destruction of the previously published view explains the final navigation.
- Nested or simultaneous destruction produces one explanation; offscreen destruction none.
- A reset of the viewed room shows a brief rebuild notice naming the surviving instance's final active definition.
- Rollback, subscription replay and save/load publish no historical notices.
- Board admission and Detail retirement keep controls from acting on destroyed identities.

## Move and consumption feedback

- Move presentation keeps each source's active contact and newest pending contact, releasing superseded visual dependencies.
- A removed target may stay visible until an incoming Move reaches it.
- Material consumption commits with Production start. Its departing visual may slide toward the exact consumer on the same visible Board when contact and replacement feedback do not take precedence.
- Cancellation and geometry rebase retire pending visual ownership; obsolete callbacks cannot revive a retired actor or complete a newer flight.
- Feedback follows causal contact order without waiting on later contacts.

## Audio

### Music

- Playlist authoring and packaging: [game-config README](../../../@game/src/game-config/README.md#music-and-playlists). A new game without a default playlist starts in silence and never picks the first playlist.
- Selection state is gameplay ([game.md](game.md#playlist-selection)); the mixer observes the committed selection, including the saved one before first unlock.
- Native application entry starts the default Serapack's default playlist once launcher sound preferences and package media are ready.
- Missing defaults, empty playlists and audio failures stay silent without blocking startup.
- `PackageAudio` owns one leased package mixer across launcher pages, tutorial, letter and installed Game.
- The same package ID and content hash keep media elements, track position and shuffle state.
- Selecting another Serapack or entering Studio retires the old mixer first. Opening My Games alone does not.
- Returning to the launcher with the same package keeps the current background selection.
- A newly attached Game applies its saved playlist before first unlock, or through the crossfade if already playing.
- Retiring a Game stops its SFX and revokes its controls without closing package background playback.
- Autoplay denial retries on permitted pointer/key input and never marks the Music resource damaged.
- A change draws a random track from the new pool and uses the two-slot crossfade.
- A handoff already fading finishes before the latest selection applies; superseded loads cannot take over.
- Selecting the same playlist keeps the current track and position.
- An empty selected playlist is silence.
- Audio failures never roll back the committed command.

### SFX

- SFX use an independent bounded voice mixer.
- Zero master or SFX volume skips new SFX loads and playback, without queuing for unmute.
- Music continues at zero gain, so unmuting does not restart it.
- Each event has one assigned SFX in a global event-to-SFX map; there is no per-cue variation.
- Item `ui` and `trigger` never mute committed event sounds: Job started, completed and aborted follow their cues.
- Within one batch, `item:moved` owns that identity's relocation sound; its surviving `item:placed` adds no placement SFX, including a Move-triggered interaction return. Other identities' placements and Move-triggered interactions keep their sounds.
- Committed gameplay SFX play only for facts rooted in the presented Space at that commit, using each fact's Space at emission. Hidden Spaces simulate silently.
- Audio never reconstructs history from endpoint snapshots.
- Space navigation is audible. Direct presentation SFX follow visible player interaction.
- Live navigation within the current Board observation emits one sound, even when its frame resets visual history. Coalesced navigations produce one cue.
- Initial loading, reopening Board and resync snapshots are silent; a newer unpublished live navigation follows the resync instead of being lost or replaying an earlier cue.
- Sound-preference read failure logs a diagnostic and uses the default mix, without blocking startup or persisting the fallback.

## Game entry and tutorial

- Serakki and Mini share a five-page tutorial: directional Item interactions, an independently moving character, production through ordinary Item Detail, portal travel between Boards, and life outside the current Space.
- The fifth page explains that movement, production and growth keep the same pace in other initialized rooms, that pausing stops the whole world and that day/night uses one shared clock. It has no practice session.
- The first four pages embed real gameplay sessions, Items, controls and default cursors.
- Practice config is type-checked against canonical completed config types, not admitted only by runtime parsing.
- Practice sessions never read or write the selected Serapack's saves or acquire its installed Game.
- Two acknowledgements:
  - `tutorialSeen` is the player's application preference controlling the tutorial pages for a new game ([Player settings](#player-settings)).
  - The save's monotonic `entrySeen` acknowledges the whole entry, including the letter.
- A save with `entrySeen=true` goes straight to gameplay regardless of the preference. Settings cannot clear it.
- To replay entry, start a new game, with Tutorial completed unchecked if practice should appear. A New Game ignores the previous save's acknowledgement.
- Only the first successfully prepared real Board commits `entrySeen`, updates the preference and flushes the save.
- Finishing practice, Skip, reaching the letter, failed loading and departure before Board readiness do not acknowledge entry.
- Main Menu stays available through tutorial and letter; returning through it does not start the game.
- Board remounts and loading an acknowledged save never overwrite a manual preference reset.
- A failed preference write is diagnosed without invalidating gameplay; a failed save follows the Game save-failure policy.
- Letter:
  - The selected Serapack's nonblank `meta.introduction` is the final entry screen, as scrollable Markdown with authored translations.
  - It appears only for a new or unacknowledged save, including after hard reset.
  - Skip goes to the letter instead of acknowledging it.
  - Scene remounts, Space changes and restoring an acknowledged save never repeat it.
  - Empty or whitespace-only introduction adds no letter screen.
  - `artwork:UID` and `image:UID` sources resolve through the package's scoped static media. Artwork is square; Images keep their proportions within bounds.
  - Missing or wrongly typed images show their caption or reference without blocking entry.
- Before **Enter world**, entry owns only static package presentation and isolated practice sessions. It creates no selected-game session, Board or save writer, so reading time advances nothing.
- A read-only save admission may bypass entry for an acknowledged Current; it creates no session and authorizes no recovery or deletion.
- Enter admits the ordinary installed-game load once: a fresh state initializes its world; an existing save hydrates.
- Without a letter, finishing or skipping practice enters directly. When practice is globally completed and there is no letter, the game starts directly.
- Leaving entry retires its media leases and practice sessions.
- Studio's live Board never mounts the entry flow.

## Player settings

- Settings → Game and Sound are global application preferences, independent of saves and Serapacks; they survive restart.
- Game Menu settings reuse the same model and presentation as launcher Settings.
- **Simple mode**: one global choice, initially disabled, applying to the current and subsequent installed Games. New worlds, Continue, Manual, Current, checkpoints and restart use the current value; State never stores it. Studio Board, tutorial and public demos use explicit isolated inputs. Effect: [Drag assistance](#drag-assistance).
- **Tutorial completed** exposes `tutorialSeen`, changeable in both directions, saved automatically. Serakki and Mini share it within one player-preferences store; native system and Steam player roots keep their scopes.
- **Cheats**: one global ON/OFF permission for the current and subsequent installed Games ([game.md](game.md#cheats-and-speed-up)).
- **Cursor size**: one slider from 50 to 200% (24–96 CSS px), 48 px = 100%, with a passive preview.

## Game Menu and pause

- The installed Board opens Game Menu on system suspend or screen lock and stays paused until the player closes it.
- Game Menu pauses automatic Tick throughout entering, open and exiting phases.
- Leaving Board pauses its exact session, including independent route navigation.
- Newly loaded, restored and reset installed sessions start paused until Board is ready.
- Playback resumes only after completed menu closure on Board or an actual return to Board; time on other pages is discarded.
- Studio resumes its original mode, including Manual.
- Settings and Cheats open local cards above the retained, inert menu. The Board route and Game stay mounted; gameplay stays paused until the whole menu closes.
- Back and Escape close only the active card and return focus to its menu button.
- Each card keeps its menu action claim, so lower menu commands and F5/F9 cannot run behind it.
- Preference commands keep their acceptance and persistence across card closure.
- Cheats refuses Back synchronously while a Speed up mutation is pending, even before that pending state renders; availability revocation waits for accepted mutations before closing the card.
- Cards add no history and never unmount the Board. Launcher Settings is routed independently.

## Saves and slots

- Installed games keep Current, a separate Manual save and independent 5-minute, 30-minute and 4-hour checkpoints.
- Current autosaves changed gameplay every five minutes and flushes on ordinary session finalization.
- Game Menu Save writes only Manual, immediately.
- Checkpoint intervals use real elapsed time and persisted timestamps, unaffected by Speed up.
- Each missing checkpoint initializes on the first successful Current save; later saves replace only due checkpoints, including after restart or a long gap. They are refresh intervals, not exact ages.
- On the local desktop/headless backend, opening a new Game or Studio tab replaces the previous application session; its unsaved progress is discarded without a final save. The backend immediately rejects writes from the obsolete session.
- Game Menu Load opens a card in the paused menu listing every slot, including unavailable ones, with relative age and exact local saved-at time.
- Back, Escape and clicking its background return to Game Menu without resuming; the hidden menu receives no input.
- Each opening reads fresh slot metadata. A recoverable read failure offers Retry without discarding the session. Closing or replacing Game retires the read.
- Loading validates the selected save against compatibility and runtime rules before discarding the live session, then restores it as Current without saving the abandoned world or rotating checkpoints.
- Normal startup uses Current, with no silent fallback.
- F5 writes Manual and F9 loads Manual through the same menu command and restore lifecycle, also while the Load card is open.
- Held-key repeats and overlapping save/load actions are ignored. Missing Manual is reported without leaving the game.
- Studio Board sessions are ephemeral.

## Cheat controls

- With cheats enabled, Backspace or Delete removes the actively dragged Item through the Cheat command. Text editing, Ctrl/Alt/Meta, key repeat and an ordinary press never admit removal.
- The cheat Item picker in Game and Studio Board captures the viewport center at confirmation; its Board cell becomes the Drop anchor. Camera projection stays in the renderer; the command carries only the Space instance and origin.
- Scene transition or retirement admits no picker spawn.
- Studio Board exposes cheat-only retiming in its temporary-session toolbar.

## Hard reset

- Hard reset is renderer lifecycle, not an authored Item command.
- It discards the exact Game without a final save, clears its complete save set (Current, Manual and all checkpoints) and acquires a fresh Game.
- The fresh game shows entry again as an unacknowledged save.
