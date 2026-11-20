# Serakki Steam addon

[`src/steam.cpp`](src/steam.cpp) owns Steamworks SDK pointers behind Node-API 8.
JavaScript receives copied values and one scoped overlay detach callback.
[`src/overlay.m`](src/overlay.m) presents Valve's transparent Metal overlay in
the existing Electron window. The addon has no engine dependency.

Build on macOS arm64 with Xcode Command Line Tools, mise and Steamworks SDK 1.65
from [Valve's download page](https://partner.steamgames.com/downloads/list).
`STEAM_SDK_PATH` selects the SDK root containing `public/steam`; it defaults to
`../.steam/sdk`.
An independent checkout can use an SDK installed elsewhere through that variable.
No npm installation is required.

```bash
mise trust
mise install github:xmake-io/xmake
mise run build-macos
```

From the repository root, use `mise -C @steam run build-macos`.
[`xmake.lua`](xmake.lua) uses the built-in Xcode toolchain and `nodejs.module`
rule, pinned Node-API headers and the system Cocoa/Metal frameworks. It targets
macOS 14 or later and emits `.out/release/macosx/arm64/release/serakki-steam.node`.
Generated configuration also stays under `.out/`.

`mise run clangd` exports the Mac compilation database through xmake to
`.out/clangd/compile_commands.json`, covering C++ and Objective-C. The local
[`.clangd`](.clangd) selects it for editor indexing. From the repository root,
run `mise -C @steam run clangd`.

`mise run build-win` cross-compiles Windows x64 from the same Apple Silicon Mac.
Steam owns its pinned LLVM 23.1.5 and `sdk-win` task: xwin 0.6.5 prepares Windows
SDK 10.0.22621 and MSVC CRT 14.44.17.14 in `.out/windows-sdk/`, with downloads
under `.out/windows-cache/`. No Engine checkout is required.
The task downloads Electron 45.2.3's `node.lib` and node-gyp 12.4.0's unchanged
delay-load hook into `.out/windows-node/`. Xmake builds `steam.cpp` and that hook
with the static CRT; Cocoa/Metal and `overlay.m` belong only to the Mac target.
The Windows addon is `.out/release/windows/x64/release/serakki-steam.node`;
its configuration stays in `.out/config/windows/`.
`mise run build` runs both platform builds sequentially.

The addon loads the exact Steam redistributable path supplied by its host.
Building needs only SDK headers; SDK initialization, callbacks and shutdown
remain owned by the Game process scope. The existing host lifecycle tests live
in [`createSteamPlatformFx.test.ts`](../@game/test/electron/createSteamPlatformFx.test.ts).
Game's `mise run electron-macos` builds this module and stages the addon beside the SDK
library under `@game/.out/desktop/steam/osx/`; `mise run package-macos` copies both to
the application's `Contents/Resources/steam/osx/`. Relative `STEAM_SDK_PATH` values
are resolved from `@steam/` for both compilation and Game staging.
Game's `electron-win` stages the Windows addon and `steam_api64.dll` together;
`package-win` publishes them under `resources/steam/win64/`.
Cross-compilation and package generation run on macOS arm64; Windows execution
and the live overlay require their own Windows or Proton check.

## Game host integration

Optional storefront identity belongs to [`PlatformIdentity`](../@game/src/platform-identity/service/PlatformIdentity.ts).
The Electron host selects Steam only with `--steam`; its application mode selects
App ID 5475010 (Mini) or 5475020 (Game). [`createSteamPlatformFx`](../@game/main/createSteamPlatformFx.ts)
owns the SDK library, initialization, callback fiber and shutdown in the existing
process Scope. The Steam Node-API addon (this module) owns SDK
pointers and exposes copied values; it has no engine dependency.
Renderer documents borrow only validated identity reads through
the trusted preload bridge. The public/demo renderer Layers explicitly
provide the absent platform capabilities in their own [`WebsiteRendererLayer`](../@web/src/website-runtime/layer/WebsiteRendererLayer.ts).
No provider means `absent`; unsupported, initialization, disconnected and closed
states mean `unavailable`; a read or callback failure is `PlatformIdentityError`.
Identity is read from the SDK on demand, never persisted or cached as an account.
Closing the Scope stops callbacks before shutdown/unload, and retired reads cannot
call the library. One native host owns one SDK Scope; any later initialization
must follow its closure. A replacement provider implements this same read
capability and changes host composition, without engine/provider conditionals.
This identity capability grants no account access, entitlements, DRM or achievements.
The Steam storage composition uses the initial SteamID
to select one local data root shared by both editions; AppID retains its SDK identity.
This does not change save contents or
use a Serakki account. Steam Auto-Cloud owns inter-session file transfer. Separately owned
[`PlatformOverlay`](../@game/src/platform-overlay/service/PlatformOverlay.ts) exposes uncached
availability and the exact friends/store/community commands through trusted IPC.
Shift+Tab remains Steam-owned; the Game Menu adds no Steam controls or availability polling.
Only `GameOverlayActivated_t` confirms actual activation; issuing a void SDK command
is not proof of opening. The SDK uses ManualDispatch exclusively, returning every
borrowed callback before entering JavaScript. Activation sends the existing host pause event:
the installed Game Menu cancels Board interaction and owns pausing its canonical
Game Loop. Closing Steam leaves that menu open; playback resumes only after the
player dismisses the Game Menu. Clicking empty backdrop space dismisses the front
menu panel, or closes the pause menu when no panel covers it. There is no second
simulation clock or save owner.

The narrow macOS binding:
[`overlay.m`](src/overlay.m) creates one transparent
child MTKView in the existing BrowserWindow and presents at 33 Hz. Valve draws its
real overlay there; Chromium/Three.js keeps rendering the game. There is no second
window, game-pixel copy or change to renderer sandbox/context isolation. The
[`scoped surface owner`](../@game/main/attachSteamOverlaySurfaceFx.ts) obtains
pointers only from Electron, retires the view once on window closure/rollback and
joins the latest Metal submission before SDK shutdown. Cocoa class/image lifetime
may last until process exit independently of the SDK scope.
Windows selects the in-process GPU hook before app readiness and requests
presentation while Steam needs it; actual Windows execution remains a
separate validation requirement. A disabled/unattached overlay is unavailable;
it never falls back to an imitation or an external store browser. SDK setup and target packaging
belong to [`development.md`](../wiki/_internal/engineering/development.md#steam-identity-and-overlay).
