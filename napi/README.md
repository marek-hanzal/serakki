# Serakki Node-API addon

[`src/addon.cpp`](src/addon.cpp) exposes the [C++ engine](../engine/README.md)
through Node-API 8. Each instance owns a C++ World and returns copied SKB2 bytes.
The addon can be loaded by Node and by Electron.

Build on macOS arm64 with Xcode Command Line Tools and mise. Keep `napi/` next
to `engine/`; no other repository module or npm installation is required.

```bash
mise trust
mise install github:xmake-io/xmake
mise run build
```

From the repository root, use `mise -C napi run build`.
[`xmake.lua`](xmake.lua) imports the engine target and declares the addon with
xmake's built-in `nodejs.module` rule and pinned Node-API headers. Xmake builds
the engine dependency, then links `serakki-engine.node` under
`.out/release/macosx/arm64/release/`. Generated configuration also stays in `.out/`.

The build uses the engine's native Xcode toolchain and targets macOS 14 or later.
The addon keeps the stable Node-API 8 boundary; it does not use the Node or V8
C++ ABI. Windows builds and desktop staging are restored separately.

The existing native binding and Worker lifecycle tests belong to
[`game/test/engine-worker/`](../game/test/engine-worker). They select an explicit
addon path through `SERAKKI_ENGINE_ADDON`.
