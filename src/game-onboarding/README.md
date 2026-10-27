# Player entry

This domain owns the shared Serakki/Mini tutorial and selected Serapack's letter
before installed Game acquisition. [GAME.MD](../../GAME.MD#game-entry-and-tutorial)
owns player behavior; [CONFIG.md](../../CONFIG.md) owns authored letter content.

## Public owners

| Owner | Responsibility |
| --- | --- |
| [`GameEntry`](ui/GameEntry.tsx), [`useGameEntryController`](ui/useGameEntryController.ts) | Shared entry presentation, page transitions, one accepted Enter/Skip and exact mounted-entry continuation. |
| [`prepareGameEntryFx`](fx/prepareGameEntryFx.ts), [`GameEntry`](type/GameEntry.ts) | Scoped static package config, player tutorial preference and typed letter media resolver; no selected-game Runtime or save capability. |
| [`TutorialConfig`](constant/TutorialConfig.ts), [`TutorialMedia`](constant/TutorialMedia.ts) | Bundled practice definitions and artwork. Config and Item literals satisfy canonical completed output types, so schema drift fails TypeScript. |
| [`createTutorialGameFx`](fx/createTutorialGameFx.ts) | Independent scoped engine session, initial world creation and discard-only release for each practice example. |
| [`TutorialExample`](ui/TutorialExample.tsx), [`TutorialControls`](ui/TutorialControls.tsx) | Real embedded Pixi Boards, ordinary Item details/jobs, default cursors and visible control hints. |
| [`EnteredGameBoard`](ui/EnteredGameBoard.tsx), [`GameOnboardingPreferences`](service/GameOnboardingPreferences.ts) | Acknowledges tutorial seen through shared preferences only when the installed player's real Pixi Board is ready. |

The desktop [`enter-game` route](../@routes/desktop/enter-game/$packageId.tsx)
releases Studio Board ownership before mounting entry; Enter navigates to the
internal installed-game load action. Hosted
[`useHostedGameController`](../cloud-game/ui/useHostedGameController.ts) retains
the chosen new/continue intent while welcome is visible and acquires through its
existing routed session on Enter. Neither host creates the selected Game to keep
it paused behind the letter. Installed bootstrap and finalization remain with
[`installed-game`](../game-runtime/README.md).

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
  first fades to the host's existing pending surface, then invokes the host outside
  the native callback; Router's later pending publication does not animate itself.
- **Behavior:** practice borrows `game-session`, `game-start`, `playable-game`,
  `game-shell` and `game-scene`. Every example has its own Runtime and owns no
  installed singleton or save writer. Page change, reset, Skip and departure retire
  those practice scopes. Portal destinations share one practice Runtime, preserving
  their actual state while travelling.
- **Type:** canonical `GameConfigSchema.Type`, `ItemSchema.Type` and
  `StartSchema.Type` check authored practice literals. Runtime parsing is not their
  type admission boundary.
- **Behavior:** `application-settings/createPreferencesFx` owns the persisted
  `tutorialSeen` field and existing write/shutdown policy. `EnteredGameBoard`
  acknowledges it only after the real installed Board becomes ready; tutorial
  pages, Skip, the letter, failed loading and departure before readiness do not.
  A failed preference receipt is diagnosed without invalidating the playable Game.
  Native editions share it within the same
  system/Steam player preferences, while hosted uses its account preferences.
  There is no added cross-host synchronization.

The letter acknowledgment belongs to one entry, independently of tutorial seen
state. It repeats on a new Serapack entry and hard reset, including when a valid
save exists; scene remount, Space travel and same-entry save restore do not repeat
it. Main Menu leaves either tutorial or letter without acknowledging it or starting
the selected Game. Blank introductions add no empty letter. Practice never modifies
selected-game Runtime, diagnostics or saves.

## Changing this island?

Check both desktop entry and hosted welcome when changing continuation or lease
lifetime. Preference changes affect the canonical snapshot and host bindings;
practice definition changes affect real engine interactions, Item detail and
bundled media. Shared preview paint belongs to `ui` tokens and `PreviewStyle`.

This domain does not alter engine rules, save formats, package compatibility,
installed-resource serialization, Studio authoring or ordinary Game Menu playback.
Those owners retain their existing contracts and tests.
