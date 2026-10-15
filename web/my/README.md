# Serakki My

My is the browser launcher: the native main menu, published-game catalog, and
Editor-project catalog. Its desktop layout composes the canonical
[`MainMenu`](../../src/launcher/ui/MainMenu.tsx),
[`LauncherPageLayout`](../../src/launcher/ui/LauncherPageLayout.tsx),
[`YourGamesList`](../../src/game-selector/ui/YourGamesList.tsx), and project-create
dialog. [`src/launcher/ui/main.tsx`](src/launcher/ui/main.tsx) owns one document
runtime and the canonical Atom registry. It mounts neither Game nor Editor.

[`MyBackendLayer`](src/launcher/layer/MyBackendLayer.ts) selects the existing finite
HTTP GameDirectoryStorage, GameSaveStorage, and ProjectRepository capabilities.
Game and project reads settle independently. Refresh is explicit; there is no
SSE or polling. The hosted API's client open/close acknowledgements do not claim
or release another document's authority.

Continue requires the default game's saved current slot. New Game retains the
shared confirmation when a save exists. Game links use `/?packageId=<id>` and
explicit reset uses `&newGame=true`; Studio links use `/?projectId=<id>`. Both query
identities use the canonical `encodeRouteIdFn` before URLSearchParams so reserved
and lone-surrogate IDs round-trip through the target's `decodeRouteIdFn`. A project
is created only by submitting the shared dialog, through `createFreshProjectFx`;
navigation follows the returned repository identity. Opening My never clears a
save or creates a project. An unmounted My cannot redirect after late creation.
The default game's Hero uses a resource grant held until document disposal;
the bundled launcher Hero remains available if the catalog/media cannot load.

`VITE_SERAKKI_API_URL` selects the finite API base ending in `/api`;
`VITE_SERAKKI_GAME_URL` and `VITE_SERAKKI_STUDIO_URL` select target origins.
Repository commands provide dev, prod and local values. Run
`argc web-target-build local my` for its build and typecheck. The present hosted
backend is a shared development sandbox; authentication and workspace tenancy
are separate work.

See [`../README.md`](../README.md) for dependency direction and release commands.
