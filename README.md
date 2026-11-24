# Serakki

<p align="center">
  <img src=".pr/brand/serakki-logo.png" alt="Serakki logo with winged unicorns and magical machinery" width="100%" />
</p>

Serakki is an offline desktop economy game about merging items and building production chains. Its Studio lets authors create portable projects and test them on the same engine players use. The public website includes interactive examples and a temporary Studio preview.

## Run locally

Every `@` directory is an independent module with its own `mise.toml`; follow its README:
[Engine](@engine/README.md), [Node-API](@napi/README.md), [WASM](@wasm/README.md), [Steam](@steam/README.md),
[CLI](@cli/README.md), [Game](@game/README.md), [Studio](@studio/README.md), [Web](@web/README.md).

```bash
mise build
mise -C @game run preview-macos
mise run check
```

See [development.md](docs/engineering/development.md) for build flows and launch flags. Authored content lives in [project/](project/); native measurements in [tool/benchmark/](tool/benchmark/README.md); website infrastructure in [infra/](infra/README.md).

## Find your way

| Looking for | Read |
| --- | --- |
| Playing and creating worlds | [Public wiki source](wiki/index.md) |
| Engineering docs, domain owners and MCP knowledge | [docs/README.md](docs/README.md) |
| Products and included content | [`PRODUCT.md`](PRODUCT.md) |
| Agent workflow and rules | [`AGENTS.md`](AGENTS.md) |
| License and privacy | [`EULA.md`](EULA.md), [`PRIVACY.md`](PRIVACY.md) |

[`LICENSE`](LICENSE) explains repository terms; [`CREDITS.md`](CREDITS.md) credits the people, tools, and resources behind Serakki.
