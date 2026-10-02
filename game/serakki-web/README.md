# Serakki Web

This standalone Mini project collects the website's playable examples and Editor playground in one authored catalog. Its Templates and Items can be tuned independently of the full Serakki game.

| Template | Example |
| --- | --- |
| `campfire-demo` | Firewood, flint, paper and ash |
| `tools-demo` | Brush, scissors and bristles |
| `water-demo` | Bucket and well |
| `animals-demo` | Puppy and fawn |
| `production-demo` | Workshop blueprint production |
| `healing-demo` | Healing Kit and bear cure |
| `editor-playground` | Supply camps, workshop and editable interactions |

The initial Template is `editor-playground`. `workshop` produces passive blueprints; `editor-workshop` produces the operating `lumber-camp` and `stonemason-camp` examples. `healing-workshop` owns the independent one-time preparation and cure rules. These distinct Items keep their different behavior explicit within one catalog.

Artwork and the Hero originate in `../serakki`, retaining their canonical lossless AVIF bodies and using readable website resource UIDs. Resource sidecars retain readable library titles. The two existing Ogg/Opus Music examples belong to the project playlist so builds retain them and the Editor can preview them. This project contains no SFX.

Validate with `argc game:validate --project game/serakki-web`. This project is prepared separately from the current website runtime seeds. Future website exports can be derived from it; the project remains editable on its own.
