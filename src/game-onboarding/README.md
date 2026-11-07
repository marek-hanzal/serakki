# Player entry

This domain owns the shared Serakki/Mini tutorial and selected Serapack's letter
before installed Game acquisition. [GAME.MD](../../wiki/_internal/engine/game.md#game-entry-and-tutorial)
owns player behavior; [CONFIG.md](../../wiki/_internal/engine/config.md) owns authored letter content.

The first four pages own interactive practice; the fifth explains current-Space
versus background cadence, return without catch-up and the shared day/night clock.
Its translated numbers derive from the immutable
[`BackgroundSimulationWindowMs`](../game-tick/constant/BackgroundSimulationWindowMs.ts)
and [`SimulationStepMs`](../simulation-time/constant/SimulationStepMs.ts) value
contracts. This presentation edge invokes no Tick behavior or Runtime read. The
fifth page acquires no practice Worker; the existing letter, Skip and entry
acknowledgement owners remain unchanged.

## Public owners

| Owner | Responsibility |
| --- | --- |
| [`GameEntry`](ui/GameEntry.tsx), [`useGameEntryController`](ui/useGameEntryController.ts) | Shared entry presentation, page transitions, one accepted Enter/Skip and exact mounted-entry continuation. |
| [`useNativeGameEntryNavigation`](ui/useNativeGameEntryNavigation.ts) | Native entry actions borrow the exact idle history visit; retained welcome and delayed page transitions cannot supersede an accepted departure. Router retains accepted navigation settlement. |
| [`useGameEntryErrorController`](ui/useGameEntryErrorController.ts) | Exact sessionless entry-failure visit, installed-resource escalation and stale/pending exit admission; native Link and Router retain navigation settlement. |
| [`readCurrentGameForEntryFx`](fx/readCurrentGameForEntryFx.ts) | Native welcome and acquisition share the exact current-resource usability admission before reuse or leave. |
| [`readGameEntryStateFx`](fx/readGameEntryStateFx.ts) | Save/preference entry decision without returning package media; route preparation uses this decision before publishing welcome. |
| [`prepareGameEntryFx`](fx/prepareGameEntryFx.ts), [`GameEntry`](type/GameEntry.ts) | Scoped static package config, player tutorial preference and typed letter media resolver; no selected-game Runtime or save capability. |
| [`TutorialConfig`](constant/TutorialConfig.ts), [`TutorialMedia`](constant/TutorialMedia.ts) | Bundled practice definitions, Artwork and prepared Material bodies. Config and Item literals satisfy canonical completed output types, so schema drift fails TypeScript. |
| [`createTutorialGameFx`](fx/createTutorialGameFx.ts) | Independent prepared Worker session and discard-only release for each practice example. |
| [`TutorialExample`](ui/TutorialExample.tsx), [`TutorialControls`](ui/TutorialControls.tsx) | Real embedded Three.js Boards, ordinary Item details/jobs, default cursors and visible control hints. |
| [`usePracticeBoardController`](ui/usePracticeBoardController.ts), [`frameTutorialBoardFx`](fx/frameTutorialBoardFx.ts) | Exact ready practice canvas lifetime, one-shot camera framing and scoped native listeners. |
| [`EnteredGameBoard`](ui/EnteredGameBoard.tsx), [`useEnteredGameBoardController`](ui/useEnteredGameBoardController.ts), [`acknowledgeEnteredGameBoardFx`](fx/acknowledgeEnteredGameBoardFx.ts) | First installed Board readiness invokes the installed entry owner and refreshes Settings after settlement. |
| [`createGameEntryAcknowledgementFx`](fx/createGameEntryAcknowledgementFx.ts) | One accepted installed entry receipt; retirement closes admission and joins canonical acknowledgement → guarded preference write → durable flush before Worker close. |
| [`GameOnboardingPreferences`](service/GameOnboardingPreferences.ts) | Player-wide tutorial preference capability; explicit writes advance a revision so automatic acknowledgement cannot overwrite a newer Settings reset. |
| [`TutorialSeenAtom`](atom/TutorialSeenAtom.ts), [`setTutorialSeenAtom`](atom/setTutorialSeenAtom.ts) | Fresh Settings read and accepted bidirectional preference command, without a second bootstrap projection. |

The desktop [`enter-game` route](../@routes/desktop/enter-game/$packageId.tsx)
releases Studio Board ownership and prepares the shared entry while the current route remains visible. Skipped welcome redirects straight to acquisition; a real welcome retains its prepared media through `createRouteLeaseFx`. Hosted route preparation similarly readies welcome or the installed session before publication. Its controller keeps accepted new/continue intent visible while preparation runs; Enter acquires through the existing routed session. Neither host creates the selected Game merely to keep it paused behind a letter. Installed bootstrap and finalization remain with [`installed-game`](../game-runtime/README.md).

Preparation shares [`readGameSaveStateFx`](../installed-game/fx/readGameSaveStateFx.ts)
with bootstrap. Valid Current with `entrySeen=true` returns no entry screens,
independently of the global preference or letter. New Game ignores the old save.
Failed preview admission leaves normal load and recovery in charge and never
authorizes deletion.

## Dependencies and lifetimes

- **Behavior:** preparation borrows `game-catalog` package/media leases. The entry
  Scope releases them on departure or replacement. Package translations use the
  prepared config index; application copy uses the existing `game-language` lookup.
  The letter borrows `resource-delivery/ResourceMarkdown` and its typed visual
  resolver; missing decorative resources do not reject entry or acquire a Game.
- **Behavior:** `transitionGameEntryFx` owns only a synchronous presentation commit
  and its native View Transition; it waits for an active transition and retires a
  delayed update on interruption. Installed acquisition remains outside the native
  update callback. `serakki-entry` captures the existing desktop/account layout as
  one composition; `serakki-tutorial` retains page-level animation. Accepted Enter
  retains a prepared static letter and media with controls locked until the host is ready.
  Tutorial content becomes inert while the accepted host operation settles; isolated practice stays in its own Scope until route departure. There is no intermediary splash or minimum loading hold. Prepared route replacement resets the exact entry state and retires delayed callbacks from its predecessor.
- **Behavior:** practice borrows `game-worker`, `playable-game`, `game-shell` and
  `game-scene`. Every example has its own Worker Runtime and owns no
  installed singleton or save writer. Page change, practice reset and actual welcome departure retire
  those practice scopes; accepted entry may retain them inert until the prepared destination commits. Portal destinations share one practice Runtime, preserving
  their actual state while travelling.
- **Value:** practice uses ordinary flat prepared AVIF/f16 resources. Its generated
  placement data is held by `TutorialMaterialBakes` and included in `TutorialConfig`.
  Artwork changes require rebaking with `artwork-material/bakeArtworkMaterialFx`;
  the bundled-media proof loads each packed cast/contact mask and checks its padded dimensions.
  Entry and application packaging do not generate pixels.
- **Type:** canonical `GameConfigSchema.Type`, `ItemSchema.Type` and
  `StartSchema.Type` check authored practice literals. Runtime parsing is not their
  type admission boundary.
- **Behavior:** `application-settings/createPreferencesFx` owns the global
  `tutorialSeen` field. Settings → Game can set or clear it through the same
  serialized command and automatic persistence policy. Its lazy read is retired
  with Settings; accepted writes settle before refreshing that read. Native editions share it within the same
  system/Steam player preferences, while hosted uses its account preferences.
  There is no added cross-host synchronization.
  Native and HTTP preference owners serialize reads and writes. An explicit Settings
  write increments its revision at admission; automatic acknowledgement captures
  that revision at entry admission and rechecks it inside the write gate.
- **Behavior:** `EnteredGameBoard` invokes the installed Game's accepted entry owner
  only after real Board readiness. Its `game.acknowledgeEntry` request changes the
   canonical flag and settles on its canonical reply, without waiting for view delivery.
   The host then conditionally acknowledges the global preference
  and requests `save.flush`. Board cleanup cannot abandon that receipt or its
  Settings refresh. Installed retirement closes entry admission and joins it before
  closing the Worker and save host, including discard cleanup. Already acknowledged
  saves make no further global write, preserving manual resets across Settings,
  Board remounts and restore. A failed ancillary preference receipt is diagnosed;
  save failure uses the exact Game's fatal save boundary.

The exact save's `entrySeen` acknowledges tutorial and letter together. Settings
cannot clear it; replay requires New Game or hard reset, with the global preference
cleared if practice should appear. Main Menu leaves either tutorial or letter
without acknowledging it or starting the selected Game. Blank introductions add
no empty letter. Practice never modifies selected-game Runtime, diagnostics or saves.

## Changing this island?

Check both desktop entry and hosted welcome when changing continuation or lease
lifetime. Preference changes affect the canonical snapshot and host bindings;
practice definition changes affect real engine interactions, Item detail and
bundled media. Shared preview paint belongs to `ui` tokens and `PreviewStyle`.

This domain does not alter engine rules, save formats, package compatibility,
installed-resource serialization, Studio authoring or ordinary Game Menu playback.
Those owners retain their existing contracts and tests.
