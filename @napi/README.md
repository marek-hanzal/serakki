# Serakki Node-API addon

[`src/napi.cpp`](src/napi.cpp) exposes the [C++ engine](../@engine/README.md) through stable Node-API 8 for Node and Electron. Each instance owns one World and returns copied SKB2 bytes. Architecture: [docs/domains/engine.md](../docs/domains/engine.md).

## Setup

Requires macOS arm64, Xcode Command Line Tools and mise; keep `@napi/` next to `@engine/`. [`mise.toml`](mise.toml) and [`xmake.lua`](xmake.lua) own tools, Windows SDK preparation and outputs.

```bash
mise trust
mise install
mise run build-macos   # .out/release/macosx/arm64/release/serakki-engine.node
mise run build-win     # .out/release/windows/x64/release/serakki-engine.node
mise run clangd
```

From the repository root use `mise -C @napi run <task>`. Binding and Worker tests live in [`@game/test/engine-worker/`](../@game/test/engine-worker) and select the addon through `SERAKKI_ENGINE`. A cross-build does not prove Windows execution.
