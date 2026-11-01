# Serakki

<p align="center">
  <img src="game/serakki/image/t7gotajnzi1aokgvtn405yng.avif" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Studio lets authors create portable projects and test them on the same engine players use. Build compiles private Studio projects into one pack.json and flat media files, shared by desktop and web Game.

The [hosted Hub, Game and Studio applications](wiki/_internal/engineering/architecture.md) reuse that engine and Studio, storing private file payloads in S3 and account/access and request-admission metadata in PostgreSQL. [Development](wiki/_internal/engineering/development.md) owns local preview and deployment commands.

## Run locally

[`mise.toml`](mise.toml) pins the toolchain. Install it, then run:

```bash
mise install
argc dev --project game/serakki --project game/serakki-mini
```

The mise postinstall hook runs `argc install`, which installs JavaScript dependencies
and the available host Terraform provider binaries. See [setup details](wiki/_internal/engineering/development.md).

Run `argc --help` to discover commands and `argc check --project game/serakki --project game/serakki-mini` for the complete repository gate. [`Argcfile.sh`](Argcfile.sh) owns their definitions.

## Find your way

| Looking for | Read |
| --- | --- |
| Playing and creating worlds | [Public wiki source](wiki/index.md) |
| Local engineering and MCP knowledge | [Technical index](wiki/_internal/README.md) |
| Development, previews, packaging, and releases | [`DEVELOPMENT.md`](wiki/_internal/engineering/development.md) |
| Test ownership, validation, and evidence | [`TESTING.md`](wiki/_internal/engineering/testing.md) |
| Products and included content | [`PRODUCT.md`](PRODUCT.md) |
| Gameplay rules | [`GAME.MD`](wiki/_internal/engine/game.md) |
| Game projects, Studio authoring, validation, and CLI import/build | [`CONFIG.md`](wiki/_internal/engine/config.md) |
| Runtime, Electron, persistence, security, and delivery | [`ARCHITECTURE.md`](wiki/_internal/engineering/architecture.md) |
| Versions, saves, and playable game directories | [`VERSION.md`](wiki/_internal/engineering/version.md) |
| Application license and privacy information | [`EULA.md`](EULA.md), [`PRIVACY.md`](PRIVACY.md) |
| An owning domain or its local map | [`DOMAIN_ATLAS.md`](wiki/_internal/engineering/domain-atlas.md) |
| Studio MCP tools and graph queries | [`src/authoring-mcp/README.md`](src/authoring-mcp/README.md), [`src/graph/README.md`](src/graph/README.md) |
| Agent workflow and implementation rules | [`AGENTS.md`](AGENTS.md), [`CODE_GRAMMAR.md`](wiki/_internal/engineering/code-grammar.md) |

[`LICENSE`](LICENSE) explains repository terms; [`CREDITS.md`](CREDITS.md) credits the people, tools, and resources behind Serakki.
