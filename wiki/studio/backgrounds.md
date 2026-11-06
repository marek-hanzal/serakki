# Backgrounds and parallax

**Give the world something beyond the Board:** clouds around a floating island, stars beneath its holes, or a colored distance behind a cave. The background is scenery; it adds no playable cells.

## Build a background

1. Open an **Atmosphere → Timeline**, select or add a point, and open its **Background** panel.
2. Choose **Enable**, then set a **Background color**.
3. Optionally select a **Background Material**. Its transparency reveals the color underneath. Without a Material, only that color remains; an unset color is black.
4. Set **Tile width (cells)**, then inspect the result in **Preview** and Save.

The Material repeats automatically and keeps its proportions. Tile width is **0.5–16 Board cells at ordinary zoom**: larger values make broader clouds or larger patterns, rather than stretching one picture across the viewport.

The background moves more slowly than the Board as the camera pans and zooms. This **parallax** gives it depth; its camera motion is softened to one quarter. Preview pan and zoom to judge the pattern at different views.

## Give each point its own sky

A single point keeps one sky all day. Add points at the times you want the sky to change.

| Example point | Try this appearance |
| --- | --- |
| **Dawn** | Warm color behind soft clouds. |
| **Day** | A clear sky or cloud Material. |
| **Noon** | A brighter, quieter version of the daytime sky. |
| **Dusk** | Pink or violet color behind the clouds. |
| **Night** | A dark color and star Material. |
| **Midnight** | A deeper night with more prominent emissive stars. |

Each appearance owns its color, Material, tile width, visibility, and Material lighting. Changes follow the incoming blend of each timeline point. Switching Atmospheres also blends the complete appearance, including different Materials and tile widths.

## Keep stars out of daylight

Make a [Material](materials.md) with star Artwork and Emissive, then assign it to your nighttime points. At daytime points, choose clouds or clear the Material and keep a sky color.

**Disable** removes the point’s Background settings and shows black. **Enable** starts with a solid black background. Clear the Material to keep a daytime color without stars.

## Light the scenery independently

Selecting a Material reveals **Scale** and its lighting controls. **Bloom** appears when the Material has an active Emissive or Glow halo. **Material light color** and **Material light intensity** control the even fill and soft repeating light on the Material. **Material brightness limit** and **Material saturation** shape the lit texture. The solid background color sits beneath it.

Set Board and Item ambient intensity to zero at a point to keep its sky visible behind a dark Board. Local Item lamps and shadows do not light this distant scenery, and its Emissive/Glow does not supply gameplay light for [Illumination or Light color Rules](rules.md#light-and-color).

**Check the result:** in **Preview**, scrub through the whole day, pan and zoom, and inspect both Board edges and disabled-cell holes. Look for visible repetition, abrupt changes, and scenery that competes with the playable Items.
