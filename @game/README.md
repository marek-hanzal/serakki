# Serakki Game

The desktop player application (Electron + TanStack Start) for Serakki and Serakki Mini. Build flow, editions, launch flags and outputs: [development.md](../docs/engineering/development.md#application-builds).

## Setup

Use the [desktop build tools](../docs/engineering/development.md#install) and the [Steam SDK](../@steam/README.md).

```bash
mise trust
mise install
mise run install
mise run build -- --target macos-arm64 --project ../project/serakki --project ../project/serakki-mini
mise run preview-macos
mise run check
```

Use `--mode mini --project ../project/serakki-mini` for Mini and `--target windows-x64` for Windows x64. From the repository root use `mise game:build` with the same flags after `--`.
