# Serakki

<p align="center">
  <img src="game/serakki/image/t7gotajnzi1aokgvtn405yng.avif" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Editor lets authors create portable projects and test them on the same engine players use. Build compiles private Editor projects into one pack.json and flat media files, shared by desktop and web Game.

The [hosted Hub, Game and Studio applications](ARCHITECTURE.md) reuse that engine and Editor, storing private file payloads in S3 and account/access and request-admission metadata in PostgreSQL. [Development](DEVELOPMENT.md) owns local preview and deployment commands.

## Run locally

[`mise.toml`](mise.toml) pins the toolchain. Install it, then run:

```bash
mise install
argc dev --project game/serakki --project game/serakki-mini
```

The mise postinstall hook runs `argc install`, which installs JavaScript dependencies
and the available host Terraform provider binaries. See [setup details](DEVELOPMENT.md).

Run `argc --help` to discover commands and `argc check --project game/serakki --project game/serakki-mini` for the complete repository gate. [`Argcfile.sh`](Argcfile.sh) owns their definitions.

## Find your way

| Looking for | Read |
| --- | --- |
| Development, previews, packaging, and releases | [`DEVELOPMENT.md`](DEVELOPMENT.md) |
| GitHub Actions, cache policy, and measured tradeoffs | [`.github/workflows/README.md`](.github/workflows/README.md) |
| Products and included content | [`PRODUCT.md`](PRODUCT.md) |
| Gameplay rules | [`GAME.MD`](GAME.MD) |
| Game projects, Editor authoring, validation, and CLI import/build | [`CONFIG.md`](CONFIG.md) |
| Runtime, Electron, persistence, security, and delivery | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Versions, saves, and playable game directories | [`VERSION.md`](VERSION.md) |
| Application license and privacy information | [`EULA.md`](EULA.md), [`PRIVACY.md`](PRIVACY.md) |
| An owning domain or its local map | [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) |
| Editor MCP tools and graph queries | [`src/authoring-mcp/README.md`](src/authoring-mcp/README.md), [`src/graph/README.md`](src/graph/README.md) |
| Agent workflow and implementation rules | [`AGENTS.md`](AGENTS.md), [`CODE_GRAMMAR.md`](CODE_GRAMMAR.md) |

[`LICENSE`](LICENSE) explains repository terms; [`CREDITS.md`](CREDITS.md) credits the people, tools, and resources behind Serakki.
