# Serakki

<p align="center">
  <img src="project/serakki/image/t7gotajnzi1aokgvtn405yng.avif" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Studio lets authors create portable projects and test them on the same engine players use. Build compiles Studio projects into one pack.json and flat media files.

The public website includes interactive examples and a temporary Studio preview. [Development](wiki/_internal/engineering/development.md) owns local preview and publication commands.

## Run locally

[`mise.toml`](mise.toml) pins the toolchain. Install it, then run:

```bash
mise install
argc napi setup
argc game dev --project project/serakki --project project/serakki-mini
```

The mise postinstall hook runs `argc install`, which installs JavaScript dependencies
and the available host Terraform provider binaries. See [setup details](wiki/_internal/engineering/development.md).

Run `argc --help` to discover commands and `argc check --project project/serakki --project project/serakki-mini` for the complete repository gate. The [root Argcfile](Argcfile.sh) delegates to the modules. Desktop lives in [game/](game/), the website in [web/](web/), repository commands in [tools/](tools/), and authored content in [project/](project/).

## Find your way

| Looking for | Read |
| --- | --- |
| Playing and creating worlds | [Public wiki source](wiki/index.md) |
| Local engineering and MCP knowledge | [Technical index](wiki/_internal/README.md) |
| Development, previews, packaging, and releases | [`DEVELOPMENT.md`](wiki/_internal/engineering/development.md) |
| Test ownership, validation, and evidence | [`TESTING.md`](wiki/_internal/engineering/testing.md) |
| Products and included content | [`PRODUCT.md`](PRODUCT.md) |
| Gameplay rules | [`GAME.MD`](wiki/_internal/engine/game.md) |
| C++ engine and host builds | [Engine](engine/README.md), [Node-API](napi/README.md), [WASM](wasm/README.md) |
| Game projects, Studio authoring, validation, and CLI import/build | [`CONFIG.md`](wiki/_internal/engine/config.md) |
| Runtime, Electron, persistence, security, and delivery | [`ARCHITECTURE.md`](wiki/_internal/engineering/architecture.md) |
| Versions, saves, and playable game directories | [`VERSION.md`](wiki/_internal/engineering/version.md) |
| Application license and privacy information | [`EULA.md`](EULA.md), [`PRIVACY.md`](PRIVACY.md) |
| An owning domain or its local map | [`DOMAIN_ATLAS.md`](wiki/_internal/engineering/domain-atlas.md) |
| Studio MCP tools and graph queries | [`src/authoring-mcp/README.md`](game/src/authoring-mcp/README.md), [`src/graph/README.md`](game/src/graph/README.md) |
| Agent workflow and implementation rules | [`AGENTS.md`](AGENTS.md), [`CODE_GRAMMAR.md`](wiki/_internal/engineering/code-grammar.md) |

[`LICENSE`](LICENSE) explains repository terms; [`CREDITS.md`](CREDITS.md) credits the people, tools, and resources behind Serakki.
