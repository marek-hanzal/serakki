# Serakki Game

Desktop Game and Studio sources, tests and tooling. Install this module's pinned
tools with `mise install`, then dependencies with `mise run install`.

Vite/TanStack Start compiles the renderer and standard Fetch server.
Electron-vite compiles main, utility and Node workers plus the sandboxed preload;
preview opens these prepared outputs. Game owns its dependencies and
tooling; it does not import Web or WASM. Canonical brand assets remain in `.pr/`
and internal MCP guides in `wiki/`.

[Development](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure)
owns build, pack selection, launch and validation commands. `mise run package`
assembles an unsigned macOS arm64 `.app` from prepared outputs. CLI distribution,
installers and release remain separate tooling steps.
