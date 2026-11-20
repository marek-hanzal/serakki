# Serakki Studio

Standalone Electron authoring application. Studio owns portable projects, compiler, editors, Board, MCP and its UI, splash, menu and settings. Game owns the player and canonical engine/runtime contracts; Studio may consume exact Game owners. Game source never imports Studio. Game build tooling may invoke the CLI to prepare portable packs. Web may consume both apps.

Studio has an English-only interface. It owns Serapack translation import/export and patches; Game owns runtime translation reading. The Board can preview translated Game content without changing the Studio interface or player preferences.

Studio has no Steam integration, Game/Mini editions, player cheats, Simple mode, tutorial preference or hard reset. Its project catalog, preferences, Chromium profile and logs live in its own data directory. Its strict preferences contain only sound, graphics and cursor size. Native launch selects one data root for Chromium and backend storage. Studio keeps diagnostic logs and Board records, without a Game incident archive. My Projects retains project cards; Game My Games retains installed-game cards. Build / Save as exports a portable game for import in Game; there is no direct installation between apps.

Each document uses the exact Game RendererRuntime and Atom registry with Studio-owned host layers and route/close lifecycle. They are separate process instances, never synchronized application state.

Use the module-owned mise tasks. Renderer/Electron compilation, packaging and preview have separate tasks; complete builds compose preparation and packaging. Preview consumes prepared output; there is no dev-server task, so build first, then preview.

Prepare Game's source dependencies and the native [Node-API tools](../@napi/README.md); no Game desktop build is needed. From this module:

```bash
mise install
mise -C ../@game run install
mise run install
mise -C ../@cli run install
mise run build-macos
mise run preview-macos
```

For Windows x64 on the same Apple Silicon Mac, use `mise run build-win`.
Each platform build prepares renderer, Electron/native output and package in
order; `mise run build` completes macOS then Windows sequentially. Outputs are an
unsigned macOS `.app`, or NSIS installer plus unpacked app under
`.out/desktop/release/`. Studio stages its engine and authoring workers;
Steam belongs only to Game. Studio includes its matching standalone CLI under
`resources/cli/`, outside ASAR. Its complete platform builds invoke CLI packaging
before packaging Studio. See [CLI distribution](../@cli/README.md#distribution-with-studio).

Complete builds and standalone output writers share a native mise lock with
Game. The lower-level `renderer`, `electron-*` and `package-*` phases remain
available, but consume the latest shared prepared selection. Finish their
matching sequence before changing source or platform. Installation and Windows
execution remain separate from packaging.

`mise run check` runs Studio's tests, types, lint and dependency graph. Native data defaults to `~/.serakki-studio`; `--data` selects an isolated complete root. Use [Development](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure) for project launch and packaging.
