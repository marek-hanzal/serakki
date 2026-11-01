# Serakki knowledge

Build a world, understand its rules, and find the exact operation you need. This library brings Studio workflows, engine semantics, and the project's engineering contracts into one place.

## Choose your starting point

- **Create with an agent:** start with the [Studio handbook](studio/overview.md), then read [saved authoring workflows](studio/authoring.md).
- **Design interactions:** explore [gameplay recipes](studio/gameplay.md) and [world design patterns](studio/patterns.md).
- **Understand the engine:** read the [gameplay contract](engine/game.md) and [portable configuration reference](engine/config.md).
- **Develop Serakki:** follow the [development guide](engineering/development.md), [architecture](engineering/architecture.md), and [domain atlas](engineering/domain-atlas.md).

## Search the whole library

Search matches article titles, heading paths, and complete section content. Use the names you see in Studio, such as Production, Condition, Influence, Counter, or Space. Results link directly to the matching section.

## Read with an agent

Every article has a Markdown source link. [Search in Markdown](/wiki/search.md?q=production&limit=6) to fetch relevant sections directly, then follow the returned links for more context. The endpoint accepts `q` and an optional `limit` from 1 to 12 (default 6), and returns at most 16 KiB. The [wiki index](llms.txt) is a navigation index for the library. Desktop Studio also bundles the handbook for its MCP `knowledge` and `knowledge_search` tools, keeping its instructions available offline and tied to that application build.

## Keep images beside the article

Use an ordinary relative image reference. Store screenshots and diagrams beside their article or in a nearby `assets/` directory. The website build publishes those files together with the prose; no separate image upload is needed.

![The same source feeds the wiki and the Studio handbook.](assets/knowledge-flow.svg)

## One authored source

The Markdown files in `wiki/` are canonical. The browser's HTML, search index, Markdown downloads, and bundled MCP handbook are projections of those files. Navigation has a primary category and one group level; article paths determine their URLs.

`README.md` and `AGENTS.md` remain repository entry points. Local domain READMEs stay beside their owners as source-navigation maps, and link to the semantic contracts in this library.
