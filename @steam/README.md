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
mise run build
```

From the repository root, use `mise -C @steam run build`.
[`xmake.lua`](xmake.lua) uses the built-in Xcode toolchain and `nodejs.module`
rule, pinned Node-API headers and the system Cocoa/Metal frameworks. It targets
macOS 14 or later and emits `.out/release/macosx/arm64/release/serakki-steam.node`.
Generated configuration also stays under `.out/`.

The addon loads the exact Steam redistributable path supplied by its host.
Building needs only SDK headers; SDK initialization, callbacks and shutdown
remain owned by the Game process scope. The existing host lifecycle tests live
in [`createSteamPlatformFx.test.ts`](../@game/test/electron/createSteamPlatformFx.test.ts).
Desktop staging and Windows builds are restored separately. Build/load checks
do not establish that Steam attached its live overlay to an Electron window.
