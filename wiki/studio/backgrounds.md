# Backgrounds and parallax

**Give the world something beyond the [Board](../glossary.md#board):** clouds around a floating island, stars beneath its holes, or a colored distance behind a cave. The background is scenery; it adds no playable cells.

## Build a background

1. Open an **[Atmosphere](../glossary.md#atmosphere) → Timeline**, choose **Edit**, then select or add a [phase](../glossary.md#atmosphere-phase) and open its **[Background](../glossary.md#background)** panel.
2. Choose **Enable**, then set a **Background color**.
3. Optionally select a **Background [Material](../glossary.md#material)**. Its transparency reveals the color underneath. Without a Material, only that color remains; an unset color is black.
4. Choose **Normal** for one centered image or **Repeat** for a tiled pattern, then set **Scale**, then inspect the result in **General** and Save.

Both modes keep the Material’s proportions and camera parallax. Normal centers one image behind the Board; Repeat fills the surroundings with copies. Image width is **0.5–16 [Board](../glossary.md#board) cells at ordinary zoom**: larger values make broader clouds or larger patterns, rather than stretching one picture across the viewport.

The background moves more slowly than the Board as the game camera pans and zooms. This **parallax** gives it depth by softening its camera motion to one quarter.

## Make clouds drift

Select **Repeat** for the phase’s Background. Normal stays centered and ignores drift.

Open the Atmosphere's **General → Edit** and set **[Background period (seconds)](../glossary.md#background-period)**. This is the time for one horizontal Material repeat at normal playback speed. Try **60** for a one-minute repeat; smaller values move faster. The period is shared by every phase of that Atmosphere.

**0** stops automatic drift. Camera parallax still works. Pausing the simulation stops the drift; **Speed up** accelerates it with the simulation. Changing the Board clock blends the scenery into its position at the new time.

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

Each appearance owns its color, Material, mode, image width, visibility, and Material lighting. Changes follow the incoming blend of each timeline phase. Switching [Atmospheres](../glossary.md#atmosphere) also blends the complete appearance, including different Materials, modes and image widths.

## Keep stars out of daylight

Make a [Material](materials.md) with star [Artwork](../glossary.md#artwork) and [Emissive](../glossary.md#emissive), then assign it to your nighttime [phases](../glossary.md#atmosphere-phase). At daytime phases, choose clouds or clear the [Material](../glossary.md#material) and keep a sky color.

**Disable** removes the phase’s [Background](../glossary.md#background) settings and shows black. **Enable** starts with a solid black background. Clear the Material to keep a daytime color without stars.

## Light the scenery independently

Selecting a [Material](../glossary.md#material) reveals **Mode**, **Scale** and its lighting controls. **[Bloom](../glossary.md#bloom)** appears when the Material has an active [Emissive](../glossary.md#emissive) or [Glow](../glossary.md#glow) halo. **Material light color** and **Material light intensity** control the even fill and soft repeating light on the Material. **Material brightness limit** and **Material saturation** shape the lit texture. The solid background color sits beneath it.

Background **Bloom** multiplies that phase's existing Material halos: **0** hides the halos, **1** keeps their authored strength, and values up to **4** boost them. Set the emission maps and halo radius on the Material. Direct Emissive and Glow remain visible when this Bloom is zero.

Set [Board](../glossary.md#board) and [Item](../glossary.md#item) ambient intensity to zero at a [phase](../glossary.md#atmosphere-phase) to keep its sky visible behind a dark Board. Local Item lamps and shadows do not light this distant scenery, and its Emissive/Glow does not change gameplay Conditions.

**Check the result** by scrubbing **Preview time** in **General** and looking at the scenery around and through the Board. Look for visible repetition, abrupt changes, and scenery that competes with the playable Items.
