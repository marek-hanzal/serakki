# Player entry

This domain owns the shared Serakki/Mini tutorial and selected Serapack's letter
before installed Game acquisition. [GAME.MD](../../GAME.MD#game-entry-and-tutorial)
owns player behavior; [CONFIG.md](../../CONFIG.md) owns authored letter content.

## Public owners

| Owner | Responsibility |
| --- | --- |
| [`GameEntry`](ui/GameEntry.tsx), [`useGameEntryController`](ui/useGameEntryController.ts) | Shared entry presentation, page transitions, one accepted Enter/Skip and exact mounted-entry continuation. |
| [`readGameEntryStateFx`](fx/readGameEntryStateFx.ts) | Save/preference entry decision without returning package media; desktop preflight can release its short Scope before route publication. |
| [`prepareGameEntryFx`](fx/prepareGameEntryFx.ts), [`GameEntry`](type/GameEntry.ts) | Scoped static package config, player tutorial preference and typed letter media resolver; no selected-game Runtime or save capability. |
| [`TutorialConfig`](constant/TutorialConfig.ts), [`TutorialMedia`](constant/TutorialMedia.ts) | Bundled practice definitions and artwork. Config and Item literals satisfy canonical completed output types, so schema drift fails TypeScript. |
| [`createTutorialGameFx`](fx/createTutorialGameFx.ts) | Independent scoped engine session, initial world creation and discard-only release for each practice example. |
| [`TutorialExample`](ui/TutorialExample.tsx), [`TutorialControls`](ui/TutorialControls.tsx) | Real embedded Pixi Boards, ordinary Item details/jobs, default cursors and visible control hints. |
| [`EnteredGameBoard`](ui/EnteredGameBoard.tsx), [`GameOnboardingPreferences`](service/GameOnboardingPreferences.ts) | First real Board readiness acknowledges the exact save and global preference; Settings can edit only the global preference. |
| [`TutorialSeenAtom`](atom/TutorialSeenAtom.ts), [`setTutorialSeenAtom`](atom/setTutorialSeenAtom.ts) | Fresh Settings read and accepted bidirectional preference command, without a second bootstrap projection. |

The desktop [`enter-game` route](../@routes/desktop/enter-game/$packageId.tsx)
releases Studio Board ownership and preflights the shared entry decision while the current route remains visible. A skipped welcome redirects directly to acquisition; a real welcome keeps its component-owned media Scope. Enter navigates to the
internal installed-game load action. Hosted
[`useHostedGameController`](../cloud-game/ui/useHostedGameController.ts) retains
the chosen new/continue intent while welcome is visible and acquires through its
existing routed session on Enter. Neither host creates the selected Game to keep
it paused behind the letter. Installed bootstrap and finalization remain with
[`installed-game`](../game-runtime/README.md).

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
  Leaving live practice first fades to the branded Game splash and retires its Board
  before installed acquisition. Cold preparation uses the same service-free splash, with the menu’s Hero geometry and native transition identities. Initial desktop acquisition keeps its menu or letter until Board commits; it has no forced loading hold.
- **Behavior:** practice borrows `game-session`, `game-start`, `playable-game`,
  `game-shell` and `game-scene`. Every example has its own Runtime and owns no
  installed singleton or save writer. Page change, reset, Skip and departure retire
  those practice scopes. Portal destinations share one practice Runtime, preserving
  their actual state while travelling.
- **Type:** canonical `GameConfigSchema.Type`, `ItemSchema.Type` and
  `StartSchema.Type` check authored practice literals. Runtime parsing is not their
  type admission boundary.
- **Behavior:** `application-settings/createPreferencesFx` owns the global
  `tutorialSeen` field. Settings → Game can set or clear it through the same
  serialized command and automatic persistence policy. Its lazy read is retired
  with Settings; accepted writes settle before refreshing that read. Native editions share it within the same
  system/Steam player preferences, while hosted uses its account preferences.
  There is no added cross-host synchronization.
  The HTTP capability serializes reads and writes, so Settings observes a prior
  automatic acknowledgement and a later manual reset cannot be overwritten by it.
- **Behavior:** `EnteredGameBoard` admits the monotonic
  [`acknowledgeGameEntryFx`](../game-runtime/fx/acknowledgeGameEntryFx.ts) only after
  real Board readiness. The accepted Game command updates the global preference
  and flushes the existing save owner; scene retirement joins its settlement.
  Already acknowledged saves make no further global write, preserving manual
  resets across Settings, Board remounts and restore. A failed ancillary preference
  receipt is diagnosed; save failure uses the exact Game's fatal save boundary.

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
