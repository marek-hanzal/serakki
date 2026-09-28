# Serakki

<p align="center">
  <img src="game/serakki/image/t7gotajnzi1aokgvtn405yng.png" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Editor lets authors create portable games and test them on the same engine players use.

## Run locally

[`mise.toml`](mise.toml) pins the toolchain. Install it, then run:

```bash
mise install
argc install
argc dev
```

Run `argc --help` to discover commands and `argc check` for the complete repository gate. [`Argcfile.sh`](Argcfile.sh) owns their definitions; there are no repository npm scripts. The product CLI is exposed through `argc preview-cli --build -- --help`; its authoring commands and resource rules are covered in [`CONFIG.md`](CONFIG.md).

## Find your way

| Looking for | Read |
| --- | --- |
| Gameplay rules | [`GAME.MD`](GAME.MD) |
| Game projects, Editor authoring, validation, and CLI import/pack | [`CONFIG.md`](CONFIG.md) |
| Runtime, Electron, persistence, security, and delivery | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Versions, saves, Serapack format, and provenance | [`VERSION.md`](VERSION.md) |
| An owning domain or its local map | [`DOMAIN_ATLAS.md`](DOMAIN_ATLAS.md) |
| Editor MCP tools and graph queries | [`src/authoring-mcp/README.md`](src/authoring-mcp/README.md), [`src/graph/README.md`](src/graph/README.md) |
| Agent workflow and implementation rules | [`AGENTS.md`](AGENTS.md), [`CODE_GRAMMAR.md`](CODE_GRAMMAR.md) |

[`LICENSE`](LICENSE) explains repository terms; [`CREDITS.md`](CREDITS.md) credits the people, tools, and resources behind Serakki.
