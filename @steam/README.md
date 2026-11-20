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
