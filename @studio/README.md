# Serakki Studio

The desktop authoring application: portable projects, editors, live Board, Build and Local MCP. It ships the matching [CLI](../@cli/README.md). Build flow and launch flags: [development.md](../docs/engineering/development.md#application-builds); MCP: [docs/domains/authoring-mcp.md](../docs/domains/authoring-mcp.md).

## Setup

Use the [desktop build tools](../docs/engineering/development.md#install).

```bash
mise trust
mise install
mise -C ../@game run install
mise -C ../@cli run install
mise run install
mise run build -- --target macos-arm64
mise run preview-macos
mise run check
```

Use `--target windows-x64` for Windows x64. From the repository root use `mise studio:build` with the target after `--`.
