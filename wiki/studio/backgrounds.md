# Backgrounds and parallax

**Give the world something beyond the [Board](../glossary.md#board):** clouds around a floating island, stars beneath its holes, or a colored distance behind a cave. The background is scenery; it adds no playable cells.

## Build a background

1. Open an **[Atmosphere](../glossary.md#atmosphere) → Timeline**, choose **Edit**, then select or add a [phase](../glossary.md#atmosphere-phase) and open its **[Background](../glossary.md#background)** panel.
2. Choose **Enable**, then set a **Background color**.
3. Optionally select a **Background [Material](../glossary.md#material)**. Its transparency reveals the color underneath. Without a Material, only that color remains; an unset color is black.
4. Set **Tile width (cells)**, then inspect the result in **General** and Save.

The Material repeats automatically and keeps its proportions. Tile width is **0.5–16 [Board](../glossary.md#board) cells at ordinary zoom**: larger values make broader clouds or larger patterns, rather than stretching one picture across the viewport.

The background moves more slowly than the Board as the game camera pans and zooms. This **parallax** gives it depth by softening its camera motion to one quarter.

## Give each phase its own sky

A single [phase](../glossary.md#atmosphere-phase) keeps one sky all day. Add phases at the times you want the sky to change.

| Example phase | Try this appearance |
| --- | --- |
| **Dawn** | Warm color behind soft clouds. |
| **Day** | A clear sky or cloud [Material](../glossary.md#material). |
| **Noon** | A brighter, quieter version of the daytime sky. |
| **Dusk** | Pink or violet color behind the clouds. |
| **Night** | A dark color and star Material. |
| **Midnight** | A deeper night with more prominent emissive stars. |

Each appearance owns its color, Material, tile width, visibility, and Material lighting. Changes follow the incoming blend of each timeline phase. Switching [Atmospheres](../glossary.md#atmosphere) also blends the complete appearance, including different Materials and tile widths.

## Keep stars out of daylight

Make a [Material](materials.md) with star [Artwork](../glossary.md#artwork) and [Emissive](../glossary.md#emissive), then assign it to your nighttime [phases](../glossary.md#atmosphere-phase). At daytime phases, choose clouds or clear the [Material](../glossary.md#material) and keep a sky color.

**Disable** removes the phase’s [Background](../glossary.md#background) settings and shows black. **Enable** starts with a solid black background. Clear the Material to keep a daytime color without stars.

## Light the scenery independently

Selecting a [Material](../glossary.md#material) reveals **Scale** and its lighting controls. **[Bloom](../glossary.md#bloom)** appears when the Material has an active [Emissive](../glossary.md#emissive) or [Glow](../glossary.md#glow) halo. **Material light color** and **Material light intensity** control the even fill and soft repeating light on the Material. **Material brightness limit** and **Material saturation** shape the lit texture. The solid background color sits beneath it.

Set [Board](../glossary.md#board) and [Item](../glossary.md#item) ambient intensity to zero at a [phase](../glossary.md#atmosphere-phase) to keep its sky visible behind a dark Board. Local Item lamps and shadows do not light this distant scenery, and its Emissive/Glow does not supply gameplay light for [Illumination Rules](rules.md#illumination).

**Check the result** by scrubbing **Preview time** in **General** and looking at the scenery around and through the Board. Look for visible repetition, abrupt changes, and scenery that competes with the playable Items.
