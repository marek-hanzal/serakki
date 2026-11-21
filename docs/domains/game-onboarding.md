# Player entry

This domain owns the shared Serakki/Mini tutorial and the selected Serapack's letter before installed Game acquisition. [presentation.md](../game/presentation.md#game-entry-and-tutorial) owns player behavior; [authoring.md](../game/authoring.md#metadata-start-and-markdown) owns letter content.

## Non-obvious owners

| Concern | Owner |
| --- | --- |
| Entry route and its continuation | [`enter-game` route](../../@game/src/@routes/_app/enter-game/$packageId.tsx), [`useNativeGameEntryNavigation`](../../@game/src/game-onboarding/ui/useNativeGameEntryNavigation.ts) (Router retains settlement) |
| Save-state decision shared with installed bootstrap | [`readGameEntryStateFx`](../../@game/src/game-onboarding/fx/readGameEntryStateFx.ts) → [`readGameSaveStateFx`](../../@game/src/installed-game/fx/readGameSaveStateFx.ts) |
| Welcome media lease and `serakki-entry` transition | [`createRouteLeaseFx`](../../@game/src/application-shell/fx/createRouteLeaseFx.ts), [`resolveRouteViewTransitionTypesFx`](../../@game/src/application-shell/fx/resolveRouteViewTransitionTypesFx.ts) |
| Installed entry receipt after first real Board readiness | [`EnteredGameBoard`](../../@game/src/game-onboarding/ui/EnteredGameBoard.tsx), [`createGameEntryAcknowledgementFx`](../../@game/src/game-onboarding/fx/createGameEntryAcknowledgementFx.ts) |
| Stored `tutorialSeen` | `application-settings/createPreferencesFx`; Electron via [`createHttpPreferencesFx`](../../@game/src/application-settings/fx/createHttpPreferencesFx.ts) |
| Practice sessions | [`createTutorialGameFx`](../../@game/src/game-onboarding/fx/createTutorialGameFx.ts) over the save-less [`createExampleGameFx`](../../@game/src/playable-game/fx/createExampleGameFx.ts) shared with the website demos, borrowing `game-worker`, `game-shell` and [`game-scene`](game-scene.md) |

## Flow

1. The desktop entry route prepares entry while the current route stays visible.
2. Skipped welcome redirects straight to acquisition. Otherwise the welcome holds its media through a route lease.
3. Enter navigates to the installed Game load action, which owns acquisition. The prepared letter stays painted with controls locked until the destination is ready.
4. `EnteredGameBoard` waits for real Board readiness, then sends `game.acknowledgeEntry` (settlement: [Game Worker](game-worker.md#open-requests-and-commands)), conditionally acknowledges the global preference and requests `save.flush`.
5. Installed retirement closes entry admission and joins that receipt before closing the Worker and save host.

## Cross-owner invariants

- The save's `entrySeen` acknowledges tutorial and letter together. Valid Current with `entrySeen=true` shows no entry screens, regardless of the global preference or letter. Settings cannot clear it; replay requires New Game or hard reset.
- Main Menu leaves entry without acknowledging it or starting the Game.
- Failed preview admission leaves normal load and recovery in charge and never authorizes deletion.
- Practice never touches the selected Game's Runtime, diagnostics or saves, and never acquires the installed singleton. Each practice example has its own Worker Runtime; portal destinations within one example share it.
- Page change, practice reset and welcome departure retire practice scopes. Accepted entry may keep them inert until the destination commits.
- Automatic acknowledgement never overwrites a newer explicit Settings write (the client tutorial write revision on [`Preferences`](../../@game/src/application-settings/service/Preferences.ts)).
- A failed preference receipt is diagnosed; a failed save uses the Game's fatal save boundary.
- Missing decorative letter resources never reject entry or acquire a Game.
- Practice literals are typed against canonical `GameConfigSchema`, `ItemSchema` and `StartSchema` output types, and use ordinary prepared resources. Artwork changes require rebaking with Studio `bakeArtworkMaterialFx`; entry and packaging generate no pixels.

## Impact

Likely affected: desktop entry and installed Game acquisition (continuation, lease lifetime), the Settings preference binding, and engine interactions, Item Detail and bundled media when practice definitions change. Shared preview paint belongs to [`primitive` tokens](../../@game/src/primitive/ui/tokens.css); the preview frame belongs to [`TutorialExample`](../../@game/src/game-onboarding/ui/TutorialExample.tsx).

Not affected: engine rules, save formats, package compatibility, installed-resource serialization, Studio authoring and ordinary Game Menu playback.
