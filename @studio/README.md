# Serakki Studio

The desktop authoring application: portable projects, editors, live Board, Build and Local MCP. It ships the matching [CLI](../@cli/README.md). Build flow and launch flags: [development.md](../docs/engineering/development.md#application-builds); MCP: [docs/domains/authoring-mcp.md](../docs/domains/authoring-mcp.md).

## Setup

Requires macOS arm64, Xcode Command Line Tools, mise and the [Node-API tools](../@napi/README.md).

```bash
mise trust
mise install
mise -C ../@game run install
mise -C ../@cli run install
mise run install
mise run build-macos
mise run preview-macos
mise run check
```

Use `build-win` for Windows x64. From the repository root use `mise -C @studio run <task>`.
