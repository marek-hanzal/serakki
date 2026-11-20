# Serakki WebAssembly reactor

Compiles the [C++ engine](../@engine/README.md) to a wasm32 reactor for the website's browser demos and Web tests. ABI, host requirements and imports: the header comment of [`src/wasm.cpp`](src/wasm.cpp); engine context: [docs/domains/engine.md](../docs/domains/engine.md#wasm-reactor).

## Setup

Requires macOS arm64, Xcode Command Line Tools and mise; keep `@wasm/` next to `@engine/`. [`mise.toml`](mise.toml) pins xmake and the WASI SDK; [`xmake.lua`](xmake.lua) owns flags and outputs.

```bash
mise trust
mise install
mise run build    # .out/release/wasm/wasm32/release/serakki-engine.wasm
mise run clangd   # .out/clangd/compile_commands.json
```

From the repository root use `mise -C @wasm run <task>`. Editor clangd needs `--query-driver=**/wasi-sdk-*/bin/clang*` to resolve the SDK include paths; `.clangd` cannot grant that.
