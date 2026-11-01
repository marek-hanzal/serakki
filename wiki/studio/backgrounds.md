# Backgrounds and parallax — in development

> **In development.** This guide describes the upcoming Atmosphere Background controls.

**Give the world something beyond the Board:** clouds around a floating island, stars beneath its holes, or a colored distance behind a cave. The background is scenery; it adds no playable cells.

## Build a background

1. Open an **Atmosphere → Background**.
2. Enable **Visible background** and choose a **Background color**.
3. Optionally select a **Background Material**. Its transparency reveals the color underneath. Without a Material, only that color remains; an unset color is black.
4. Set **Tile width (cells)**, then inspect the preview and Save.

The Material repeats automatically and keeps its proportions. Tile width is **0.5–16 Board cells at ordinary zoom**: larger values make broader clouds or larger patterns, rather than stretching one picture across the viewport.

The background moves more slowly than the Board as the camera pans and zooms. This **parallax** gives it depth; its camera motion is softened to one quarter. Preview pan and zoom to judge the pattern at different views.

## Give each phase its own sky

**Off** and **Fixed** have one background appearance. A **Day / night cycle** offers a **Background phase** selector, using the same Timing as the Atmosphere:

| Phase | Try this appearance |
| --- | --- |
| **Dawn** | Warm color behind soft clouds. |
| **Day** | A clear sky or cloud Material. |
| **Noon** | A brighter, quieter version of the daytime sky. |
| **Dusk** | Pink or violet color behind the clouds. |
| **Night** | A dark color and star Material. |
| **Midnight** | A deeper night with more prominent emissive stars. |

Each appearance owns its color, Material, tile width, visibility, and Material lighting. Changes blend across the existing phases. Switching Atmospheres also blends the complete appearance, including different Materials and tile widths.

## Keep stars out of daylight

Make a [Material](materials.md) with star Artwork and Emissive, then assign it to Night and Midnight. In Day, choose clouds or clear the Material and keep a sky color.

> **Visible background controls the whole appearance.** Turning it off hides the color, Material, Emissive, and Glow into black. Clear the Material to keep a daytime color without stars. Emissive does not choose when night begins.

## Light the scenery independently

Use **Material light color**, **Material light**, **Material brightness limit**, and **Material saturation** to shape the background Material. These controls are independent of Board and Item illumination. The Material brightness limit does not darken the solid background color.

An Off Atmosphere can therefore have a visible sky behind a dark Board. Local Item lamps and shadows do not light this distant scenery, and its Emissive/Glow does not supply gameplay light for [Illumination or Light color Rules](rules.md#light-and-color).

**Check the result:** scrub **Preview time (game minutes)** through the whole day, pan and zoom, and inspect both Board edges and disabled-cell holes. Look for visible repetition, abrupt changes, and scenery that competes with the playable Items.
