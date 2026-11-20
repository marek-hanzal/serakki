# Serakki Game

The desktop player application (Electron + TanStack Start) for Serakki and Serakki Mini. Build flow, editions, launch flags and outputs: [development.md](../docs/engineering/development.md#application-builds).

## Setup

Requires macOS arm64, Xcode Command Line Tools, mise and the [Node-API tools](../@napi/README.md); Steam builds also need the [Steam SDK](../@steam/README.md).

```bash
mise trust
mise install
mise run install
mise run build-macos -- --project ../project/serakki --project ../project/serakki-mini
mise run preview-macos
mise run check
```

Use `--mode mini --project ../project/serakki-mini` for Mini and `build-win` for Windows x64. From the repository root use `mise -C @game run <task>`.
