# Serakki Game

Desktop player sources, tests and tooling. Install this module's pinned
tools with `mise install`, then dependencies with `mise run install`.

Vite/TanStack Start compiles the renderer and standard Fetch server.
Electron-vite compiles main, utility and Node workers plus the sandboxed preload;
preview opens these prepared outputs. Game owns its dependencies and
tooling; it does not import Studio, Web or WASM. Game build tooling may invoke the existing Studio CLI to compile portable Serapacks. Canonical brand assets remain in `.pr/`; authoring and MCP belong to `@studio/`.

[Development](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure)
owns build, pack selection, launch and validation commands. From this module:

```bash
mise run build-macos -- --project ../project/serakki --project ../project/serakki-mini
mise run preview-macos
mise run build-win -- --project ../project/serakki --project ../project/serakki-mini
```

`build-macos` and `build-win` prepare renderer, selected packs, Electron and native
bindings, then package in order. `build` completes both sequentially. Use
`--mode mini --project ../project/serakki-mini` for Mini. Both platform recipes
run on Apple Silicon Mac and write under `.out/desktop/release/`.

Complete builds and standalone output-writing tasks share a native mise lock.
The lower-level `renderer`, `pack`, `electron-*` and `package-*` tasks still
operate on shared prepared outputs: finish a matching sequence before switching
edition or source. `package-*` only packages; preview only opens prepared output.
CLI distribution belongs to Studio; signed release remains a separate tooling step.
