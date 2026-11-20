# Serakki engine

The canonical C++23 gameplay core: one private World per session, exchanged through the SKB2 byte protocol. The [Node-API addon](../@napi/README.md) and [WASM reactor](../@wasm/README.md) host it. Architecture: [docs/domains/engine.md](../docs/domains/engine.md).

## Setup

Requires macOS arm64, Xcode Command Line Tools and mise; no npm installation. [`mise.toml`](mise.toml) and [`xmake.lua`](xmake.lua) own tools, targets and outputs under `.out/`.

```bash
mise trust
mise install
mise run build-macos      # static core, macOS 14+
mise run build-win        # Windows x64 cross-build (prepares the SDK via sdk-win)
mise run test             # native proofs
mise run test-sanitize    # ASan/UBSan debug build
mise run clangd           # .out/clangd/compile_commands.json
```

From the repository root use `mise -C @engine run <task>`. Windows tests need a Windows host.
