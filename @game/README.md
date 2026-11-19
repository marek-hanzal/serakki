# Serakki Game

Desktop player sources, tests and tooling. Install this module's pinned
tools with `mise install`, then dependencies with `mise run install`.

Vite/TanStack Start compiles the renderer and standard Fetch server.
Electron-vite compiles main, utility and Node workers plus the sandboxed preload;
preview opens these prepared outputs. Game owns its dependencies and
tooling; it does not import Studio, Web or WASM. Game build tooling may invoke the existing Studio CLI to compile portable Serapacks. Canonical brand assets remain in `.pr/`
; authoring and MCP belong to `@studio/`.

[Development](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure)
owns build, pack selection, launch and validation commands. `mise run package`
assembles an unsigned macOS arm64 `.app` from prepared outputs. CLI distribution,
installers and release remain separate tooling steps.
