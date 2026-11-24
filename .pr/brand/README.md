# Approved Serakki brand artwork

This directory is the single editorial source for the current wordmarks. Keep
their pixels, proportions and native transparency; resize and position them only
in consumer compositions.

| Master | Approved design | Dimensions |
| --- | --- | --- |
| [serakki-logo.png](serakki-logo.png) | Amethyst-and-gold Serakki lettering set into grassy stone outcrops | 2184 × 840 |
| [serakki-mini-logo.png](serakki-mini-logo.png) | Serakki with a gold Mini subtitle set into a flowering grassy ledge | 2184 × 840 |
| [serakki-studio-logo.png](serakki-studio-logo.png) | Serakki with a gold Studio subtitle inlaid in plum-colored stone | 2184 × 840 |

Keep proposals and validation records under `.out/`.

## Consumers

- Each desktop build's `assets` task stages exactly one master as `/logo.png`:
  Serakki gets `serakki-logo.png`, Serakki Mini `serakki-mini-logo.png` and Studio
  `serakki-studio-logo.png`. Do not recreate master copies in `assets/`.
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
