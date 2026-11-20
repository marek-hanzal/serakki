# Serakki

<p align="center">
  <img src="project/serakki/image/2634840077.avif" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Studio lets authors create portable projects and test them on the same engine players use. Build compiles Studio projects into one pack.json and flat media files.

The public website includes interactive examples and a temporary Studio preview. [Development](wiki/_internal/engineering/development.md) owns local preview and publication commands.

## Run locally

Each software module owns its tools and mise tasks. Follow the local setup for
[Engine](@engine/README.md), [Node-API](@napi/README.md), [WASM](@wasm/README.md),
[CLI](@cli/README.md), [Game](@game/README.md), [Studio](@studio/README.md) or [Web](@web/README.md).

Root [mise shortcuts](mise.toml) cover Game, Studio and Web builds and previews,
Web development and deployment, and one complete `check`;
[Development](wiki/_internal/engineering/development.md) documents their use.

The standalone product CLI lives in [@cli/](@cli/README.md), the player
in [@game/](@game/), the authoring application in [@studio/](@studio/README.md), the website in [@web/](@web/README.md), native measurements in
[tool/benchmark/](tool/benchmark/), and authored content in [project/](project/).

## Find your way

| Looking for | Read |
| --- | --- |
| Playing and creating worlds | [Public wiki source](wiki/index.md) |
| Local engineering and MCP knowledge | [Technical index](wiki/_internal/README.md) |
| Development, previews, packaging, and releases | [`development.md`](wiki/_internal/engineering/development.md) |
| Infrastructure and website publication | [`infra/README.md`](infra/README.md) |
| Test ownership, validation, and evidence | [`testing.md`](wiki/_internal/engineering/testing.md) |
| Products and included content | [`PRODUCT.md`](PRODUCT.md) |
| Gameplay rules | [`game.md`](wiki/_internal/engine/game.md) |
| C++ engine and host builds | [Engine](@engine/README.md), [Node-API](@napi/README.md), [WASM](@wasm/README.md) |
| Authoring contract, validation and pack format | [`@game/src/game-config/README.md`](@game/src/game-config/README.md) |
| Runtime, Electron, persistence, security, and delivery | [`architecture.md`](wiki/_internal/engineering/architecture.md) |
| Versions, saves, and playable game directories | [`version.md`](wiki/_internal/engineering/version.md) |
| Application license and privacy information | [`EULA.md`](EULA.md), [`PRIVACY.md`](PRIVACY.md) |
| An owning domain or its local map | [`domain-atlas.md`](wiki/_internal/engineering/domain-atlas.md) |
| Studio MCP tools and graph queries | [`src/authoring-mcp/README.md`](@studio/src/authoring-mcp/README.md), [`src/graph/README.md`](@studio/src/graph/README.md) |
| Agent workflow and implementation rules | [`AGENTS.md`](AGENTS.md), [`code-grammar.md`](wiki/_internal/engineering/code-grammar.md) |

[`LICENSE`](LICENSE) explains repository terms; [`CREDITS.md`](CREDITS.md) credits the people, tools, and resources behind Serakki.
