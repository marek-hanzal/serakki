# Serakki Game

Desktop player sources, tests and tooling. Install this module's pinned
tools with `mise install`, then dependencies with `mise run install`.

Vite/TanStack Start compiles the renderer and standard Fetch server.
Electron-vite compiles main, utility and Node workers plus the sandboxed preload;
preview opens these prepared outputs. Game owns its dependencies and
tooling; it does not import Studio, Web or WASM. Game build tooling may invoke the existing Studio CLI to compile portable Serapacks. Canonical brand assets remain in `.pr/`; authoring and MCP belong to `@studio/`.

[Development](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure)
owns build, pack selection, launch and validation commands. `mise run package-macos`
assembles an unsigned macOS arm64 `.app` from prepared outputs.
For Windows x64, `electron-win` builds and stages the engine and Steam bindings;
`package-win` consumes the prepared outputs and emits an unsigned NSIS installer
under `.out/desktop/release/`. Both platform recipes run on Apple Silicon Mac.
CLI distribution and release remain separate tooling steps.
