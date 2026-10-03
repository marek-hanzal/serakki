# Serakki Web

This standalone Mini project collects the website's playable examples and Editor playground in one authored catalog. Its Templates and Items can be tuned independently of the full Serakki game.

The current Templates are Board 01, Board 02, Board 03, Board 04, Gameplay,
Production 01 and Editor. The initial Template is Editor. Production 01 places the root Item
Production 01 (`healing-workshop`) alongside its supplies. Its canonical lines and
rules drive the embedded panel; there is no separately authored web recipe list.

Artwork and the Hero originate in `../serakki`, retaining their canonical lossless AVIF bodies and using readable website resource UIDs. Resource sidecars retain readable library titles. The two existing Ogg/Opus Music examples belong to the project playlist so builds retain them and the Editor can preview them. This project contains no SFX.

The website build packs this project automatically. Boards, production, animal reactions and
the browser Editor all consume that packed config and resource catalog. Large page
illustrations live in Images, alongside the Hero and author portrait.
The web-only bindings are JSON in Project → Introduction, shipped inside the pack.
`images` assigns named Image roles (`animal` and `animal-corrupted` are the landing
poses; `agent-quill` and `agent-gear` compose the Editor/MCP cooperation scene);
each role contains only an Image UID. Rendition sizes and layout belong to
the website, which generates URLs from the UID and its own role-specific limits.
Every scene reads its role from this object. `boards` assigns Template UIDs to
`home-01` through `home-04`, `gameplay`, and `editor`.
`discoveries` lists the Item UIDs shown in the horizontal strip, in display order.
The four initial Items are Grow something, Make it strange, Make a meal of it and
Keep it moving. Their titles supply the captions; their default Artwork compositions
and scales supply the visuals. Edit these Items or replace their UIDs in Introduction
to change the strip without website code. Missing Items show the exact list position
and UID on the page and produce a build warning.
`boards.gameplay` points to Gameplay (`gameplay-playground`), the independent
full-width Board in the full-game section. Author the longer experience in this
Template; the website runs its live Board from the next Serapack. Board screenshots
and generated posters are never used as page previews.
`lines.home` assigns a Template and root Item; the Item supplies all its Lines; an
optional `onStartLineUid` selects the job that triggers the page reaction.
Missing board/panel references show their slot and UID directly on the page, so
you can find and fix them; they do not stop the rest of the website. These
roles can point at other authored content without changing website code. Resource
title changes do not affect placement. Assigning a different Template to a page slot is explicit.

See [website ownership](../../website/README.md#authored-playground-and-media) and
[development commands](../../DEVELOPMENT.md#website). The project remains independently
editable; website output never becomes a new source project.
