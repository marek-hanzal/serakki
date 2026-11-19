# Serakki Game

Desktop Game and Studio sources, tests and tooling. Install this module's pinned
tools with `mise install`, then dependencies with `mise run install`.

The native Vite/TanStack Start build is restored. It compiles the renderer and
standard Fetch server consumed by Electron. Game owns its dependencies and
tooling; it does not import Web or WASM. Canonical brand assets remain in `.pr/`
and internal MCP guides in `wiki/`.

[Development](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure)
owns build and validation commands. Electron compilation, launch and packaging
are the next step of the tooling rebuild.
