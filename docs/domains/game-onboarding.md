# Player entry

This domain owns the shared Serakki/Mini tutorial and the selected Serapack's letter before installed Game acquisition. [presentation.md](../game/presentation.md#game-entry-and-tutorial) owns player behavior; [authoring.md](../game/authoring.md#metadata-start-and-markdown) owns letter content.

## Non-obvious owners

| Concern | Owner |
| --- | --- |
| Entry route and its continuation | [`enter-game` route](../../@game/src/@routes/_app/enter-game/$packageId.tsx), [`useNativeGameEntryNavigation`](../../@game/src/game-onboarding/ui/useNativeGameEntryNavigation.ts) (Router retains settlement) |
| Entry decision: Current save, then `tutorialSeen` | [`readGameEntryStateFx`](../../@game/src/game-onboarding/fx/readGameEntryStateFx.ts) → [`readGameSaveStateFx`](../../@game/src/installed-game/fx/readGameSaveStateFx.ts) (shared with installed bootstrap) |
| Welcome media lease and `serakki-entry` transition | [`createRouteLeaseFx`](../../@game/src/routing/fx/createRouteLeaseFx.ts), [`resolveRouteViewTransitionTypesFx`](../../@game/src/routing/fx/resolveRouteViewTransitionTypesFx.ts) |
| Tutorial completion on entering the world | [`completeTutorialFx`](../../@game/src/game-onboarding/fx/completeTutorialFx.ts), called by [`useGameEntryController`](../../@game/src/game-onboarding/ui/useGameEntryController.ts) |
| Stored `tutorialSeen` | `settings/createPreferencesFx`; Electron via [`createHttpPreferencesFx`](../../@game/src/settings/fx/createHttpPreferencesFx.ts) |
| Tutorial pages and their example bindings | [`TutorialPages`](../../@game/src/game-onboarding/constant/TutorialPages.ts) → Space UIDs of [`project/serakki-tutorial`](../../project/serakki-tutorial/README.md), checked by [`TutorialPages.test`](../../@game/test/game-onboarding/constant/TutorialPages.test.ts) |
| Tutorial pack read | [`tutorialReadFn`](../../@game/src/game-onboarding/serverfn/tutorialReadFn.ts) → `readTutorialFx` of [`createFilesystemGameDirectoryCatalogFx`](../../@game/src/game-catalog/fx/createFilesystemGameDirectoryCatalogFx.ts) (bundled `tutorial/` slot, ordinary pack admission and media session) |
| Practice sessions | [`createTutorialGameFx`](../../@game/src/game-onboarding/fx/createTutorialGameFx.ts) over the save-less [`createExampleGameFx`](../../@game/src/playable-game/fx/createExampleGameFx.ts) shared with the website demos, borrowing `game-worker`, `game-shell` and [`game-scene`](game-scene.md) |

## Flow

1. The desktop entry route prepares entry while the current route stays visible. When entry is skipped and where it starts is owned by [presentation.md](../game/presentation.md#game-entry-and-tutorial).
2. Skipped welcome redirects straight to acquisition. Otherwise the welcome holds its media through a route lease.
3. Each tutorial page mounts its practice examples. Every example reads the bundled tutorial pack for its own Scope, checks its bound Spaces and opens a session that starts in exactly those Spaces.
4. Entering the world completes the tutorial preference when it is still unset, then navigates to the installed Game load action, which requests the open from the Game lifetime owner. The prepared letter stays painted with controls locked until the destination is ready.

## Cross-owner invariants

- Only entering the world writes `tutorialSeen` ([player behavior](../game/presentation.md#game-entry-and-tutorial)); Settings can set or clear it in both directions.
- Main Menu leaves entry without starting the Game.
- Failed preview admission leaves normal load and recovery in charge and never authorizes deletion.
- Practice never touches the selected Game's Runtime, diagnostics or saves, and never acquires the installed singleton. Each practice example has its own Worker Runtime; portal destinations within one example share it.
- Page change, practice reset and welcome departure retire practice scopes. Accepted entry may keep them inert until the destination commits.
- A failed `tutorialSeen` write is logged as a warning and never blocks entering.
- Missing decorative letter resources never reject entry or acquire a Game.
- Practice content is an ordinary portable project: `game validate` and `game build` check it like any pack, Material bakes come from Studio Material Save, and entry and packaging generate no pixels. Game bundles its pack outside the catalog, so it is never listed or played as a Game.
- A missing tutorial pack or bound Space fails only that practice example into its unavailable state; it never fails entry. Defects still reach the entry error boundary.

## Impact

Likely affected: desktop entry and installed Game acquisition (continuation, lease lifetime), the Settings preference binding, engine interactions, Item Detail and the tutorial project when practice definitions change, and Studio Space authoring and pack translation when example headings or copy change their source fields. Shared preview paint belongs to [`primitive` tokens](../../@game/src/primitive/ui/tokens.css); the preview frame belongs to [`TutorialExample`](../../@game/src/game-onboarding/ui/TutorialExample.tsx).

Not affected: engine rules, save formats, package compatibility, installed-resource serialization and ordinary Game Menu playback.
