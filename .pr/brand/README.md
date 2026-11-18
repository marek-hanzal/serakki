# Approved Serakki brand artwork

This directory is the single editorial source for the current wordmarks. Marek
approved both PNGs on 26 October 2026. Keep their pixels, proportions and native
transparency; resize and position them only in consumer compositions.

| Master | Approved design | Dimensions |
| --- | --- | --- |
| [serakki-logo.png](serakki-logo.png) | Standalone Serakki, one unicorn and light gold ornament; no subtitle | 1550 × 1015 |
| [serakki-mini-logo.png](serakki-mini-logo.png) | The same brand family with a lower gold Mini label; the first of the three spacing proposals | 1549 × 1015 |

The Mini master is the explicitly selected first spacing proposal, not the later
v5 layout. Proposals and validation records belong under `.out/`; they are not
alternative production masters.

## Consumers

- Native preparation reads these PNGs directly and stages them as `/hero.png`
  and `/mini-hero.png`. Do not recreate master copies in `assets/`.
- Official portable projects contain derived AVIF Images. Replace them through
  Studio or the supported CLI, preserving the existing Hero resource UID:
  `project/serakki`: `t7gotajnzi1aokgvtn405yng`; `project/serakki-mini`:
  `z4meqyk32iy2mivhfrr00h2s`; `project/serakki-web`: `hero-image`.
  Original and `.pack.avif` bodies remain required portable project data;
  Serapacks do not own the editorial PNG master or link outside their directory.
- Steam, trailers, X, YouTube and press-kit composition inputs read these masters
  directly. Their resized/composited outputs and distributable ZIP copies are
  derivatives, never another editable source. Do not maintain a second master
  under `.steam/**/source/` or a channel's source directory.

Frozen historical videos and their provenance keep the original artwork identity;
any pinned historical logo is evidence for those unchanged bytes, not a current
master. Trailer production is currently paused by the owner. A future trailer
workflow must use the current brand master without silently rewriting a frozen
video's source hashes or approval.

The separate application-icon master remains
[`assets/icon-original.png`](../../@game/assets/icon-original.png). Portal icons,
gameplay artwork, environment illustrations and screenshots retain their own
owners; approving these wordmarks does not replace them.

Artwork approval permits the requested material update. Publication and release
remain with the corresponding channel's existing authorization.
