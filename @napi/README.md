# Serakki Node-API addon

[`src/napi.cpp`](src/napi.cpp) exposes the [C++ engine](../@engine/README.md)
through Node-API 8. Each instance owns a C++ World and returns copied SKB2 bytes.
The addon can be loaded by Node and by Electron.

Build on macOS arm64 with Xcode Command Line Tools and mise. Keep `@napi/` next
to `@engine/`; no other repository module or npm installation is required.

```bash
mise trust
mise install github:xmake-io/xmake
mise run build-macos
```

From the repository root, use `mise -C @napi run build-macos`.
[`xmake.lua`](xmake.lua) imports the engine target and declares the Mac addon with
xmake's built-in `nodejs.module` rule and pinned Node-API headers. Xmake builds
the engine dependency, then links `serakki-engine.node` under
`.out/release/macosx/arm64/release/`. Generated configuration also stays in `.out/`.

`mise run clangd` exports the Mac compilation database through xmake to
`.out/clangd/compile_commands.json`. The local [`.clangd`](.clangd) uses it for
the binding; the engine owns its own editor database. From the repository root,
run `mise -C @napi run clangd`.

The build uses the engine's native Xcode toolchain and targets macOS 14 or later.
The addon keeps the stable Node-API 8 boundary; it does not use the Node or V8
C++ ABI.

For a Windows x64 cross-build on the same Apple Silicon Mac, run
`mise run build-win` (or `mise -C @napi run build-win` from the root).
The task delegates SDK preparation to the engine's `sdk-win` task, then
uses pinned LLVM 23.1.5 and xmake's dependency graph to compile the core and addon.
The Windows target is a shared library named `serakki-engine.node`;
Node-API's own macros export its two entrypoints. The core and addon use
the static Windows CRT. Mise downloads Electron 45.2.3's `node.lib` and node-gyp
12.4.0's unchanged `win_delay_load_hook.cc` into `.out/windows-node/`.
Xmake links the hook directly into the addon with `delayimp` and delayed
`node.exe` imports; the hook resolves the API from the running host executable.
The output is
`.out/release/windows/x64/release/serakki-engine.node`; its independent
configuration lives in `.out/config/windows/`.
`mise run build` runs `build-macos` followed by `build-win`.

Desktop staging, Windows installation and execution remain separate steps.

The existing native binding and Worker lifecycle tests belong to
[`@game/test/engine-worker/`](../@game/test/engine-worker). They select an explicit
engine path through `SERAKKI_ENGINE`.
