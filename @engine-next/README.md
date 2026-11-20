# Serakki engine (next)

The green-field C++23 gameplay core that replaces [`@engine`](../@engine/README.md)
once [`tool/parity`](../tool/parity/README.md) shows identical gameplay and the
benchmark shows it faster. Architecture and rules: [docs/domains/engine-next.md](../docs/domains/engine-next.md).

## Setup

Requires macOS arm64, Xcode Command Line Tools and mise.

```bash
mise trust
mise install
mise run build-macos      # static core, macOS 14+
mise run test             # kernel proofs, release build
mise run test-checked     # the same with internal invariant checks
mise run test-sanitize    # checked debug build with ASan/UBSan
mise run clangd           # .out/clangd/compile_commands.json
```
