# Serakki Node-API addon

[`src/napi.cpp`](src/napi.cpp) exposes the [C++ engine](../@engine/README.md) through stable Node-API 8 for Node and Electron. Each instance owns one World and returns copied SKB3 bytes ([`docs/skb3.md`](../docs/skb3.md)). Architecture: [docs/domains/engine.md](../docs/domains/engine.md).

## Setup

Use the [native build tools](../docs/engineering/development.md#install). Keep `@napi/` next to `@engine/`. [`mise.toml`](mise.toml) and [`xmake.lua`](xmake.lua) own the toolchains and outputs.

```bash
mise trust
mise install
mise run build         # native serakki-engine.node under .out/release/
mise run build-win     # Windows x64, including from macOS
mise run clangd        # macOS compilation database
```

From the repository root use `mise -C @napi run <task>`. Binding and Worker tests live in [`@game/test/engine-worker/`](../@game/test/engine-worker) and select the addon through `SERAKKI_ENGINE`. A cross-build does not prove Windows execution.
