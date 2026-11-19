# Serakki Studio

Standalone Electron authoring application. Studio owns portable projects, compiler, editors, Board, MCP and its UI, splash, menu and settings. Game owns the player and canonical engine/runtime contracts; Studio may consume exact Game owners. Game source never imports Studio. Game build tooling may invoke the Studio CLI to prepare portable packs. Web may consume both apps.

Studio has an English-only interface. It owns Serapack translation import/export and patches; Game owns runtime translation reading. The Board can preview translated Game content without changing the Studio interface or player preferences.

Studio has no Steam integration, Game/Mini editions, player cheats, Simple mode, tutorial preference or hard reset. Its project catalog, preferences, Chromium profile and logs live in its own data directory. Its strict preferences contain only sound, graphics and cursor size. Native launch selects one data root for Chromium and backend storage. Studio keeps diagnostic logs and Board records, without a Game incident archive. My Projects retains project cards; Game My Games retains installed-game cards. Build / Save as exports a portable game for import in Game; there is no direct installation between apps.

Each document uses the exact Game RendererRuntime and Atom registry with Studio-owned host layers and route/close lifecycle. They are separate process instances, never synchronized application state.

Use the module-owned mise tasks. Build, Electron compilation, preview and packaging remain separate steps; preview consumes prepared output.

Prepare Game's source dependencies and the native [Node-API tools](../@napi/README.md); no Game desktop build is needed. From this module:

```bash
mise install
mise -C ../@game run install
mise run install
mise run build
mise run electron-macos
mise run preview-macos
```

For a Windows x64 cross-build on the same Apple Silicon Mac, use
`mise run electron-win` after `build`, then `mise run package-win`.
The latter consumes the prepared outputs and emits an unsigned NSIS installer
under `.out/desktop/release/`. Studio stages its engine binding and authoring
workers; Steam belongs only to Game. Installation and Windows execution are
separate from packaging.

`mise run check` runs Studio's tests, types, lint and dependency graph. Native data defaults to `~/.serakki-studio`; `--data` selects an isolated complete root. Use [Development](../wiki/_internal/engineering/development.md#application-builds-and-infrastructure) for project launch and packaging.
