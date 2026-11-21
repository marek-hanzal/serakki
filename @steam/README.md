# Serakki Steam addon

Node-API 8 addon that owns Steamworks SDK pointers and the macOS overlay surface for Game. It has no engine dependency. Integration rules: [docs/domains/steam.md](../docs/domains/steam.md).

## Setup

Use the [native build tools](../docs/engineering/development.md#install) and Steamworks SDK 1.65 from [Valve's download page](https://partner.steamgames.com/downloads/list). Extract it to `../.steam/sdk/` or point `STEAM_SDK_PATH` at an SDK root containing `public/steam`. [`mise.toml`](mise.toml) and [`xmake.lua`](xmake.lua) own tools and outputs.

```bash
mise trust
mise install
mise run build         # native serakki-steam.node under .out/release/
mise run build-win     # Windows x64, including from macOS
mise run clangd        # macOS compilation database
```

From the repository root use `mise -C @steam run <task>`. Game's Electron tasks build and stage this addon.
