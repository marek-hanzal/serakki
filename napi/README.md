# Serakki Node-API addon

[`src/addon.cpp`](src/addon.cpp) exposes the [C++ engine](../engine/README.md)
through Node-API 8. Each instance owns a C++ World and returns copied SKB2 bytes.
The addon can be loaded by Node and by Electron.

Run `argc setup` and `argc build` in this directory, or use `argc napi setup`
and `argc napi build` from the repository root. The default target matches the
host. On macOS arm64, `--target windows` selects the Windows x64 cross-toolchain.
Windows x64 can also prepare and build the addon locally.

The macOS build links the exact release archive produced by the standalone
engine and emits `serakki-engine.node`, its input receipts, dSYM and retained
ThinLTO objects under repository `.out/engine/native/`. Use
`argc napi build --adapter-only` for adapter compilation and
`argc napi symbolize <debug-manifest> <module-relative-address>...` for verified
native symbol lookup.

Windows uses the SDK, CRT, Electron headers/import library and node-gyp
delay-load hook pinned in [`windows-dependencies.json`](windows-dependencies.json).
Setup retrieves the versioned inputs and prepares the extracted hook without
an npm install. The Windows build emits the addon, PDB, input and PE inspection
receipts under repository `.out/engine/native-windows/`. The desktop packager
verifies the addon receipt against its Electron version before staging.
