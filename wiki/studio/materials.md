# Materials and surfaces

**A [Material](../glossary.md#material) gives an [Item](../glossary.md#item) its picture and surface.** Share one between Items that should look alike; editing it updates every Item using it.

## Create and assign one

1. Import the square picture into [Artwork](media.md).
2. Open **[Materials](../glossary.md#material)**, create a Material, and choose **[Artwork](../glossary.md#artwork) → Base Artwork**. Enter its **Name** and Save.
3. Edit an [Item](../glossary.md#item)’s **Visuals → Artwork** and select that Material.
4. Set **Scale** if needed. **1** uses one tile’s image canvas; **0.5** halves it. Transparent padding counts toward the size.

Scaling the picture does not change the Item’s one-cell footprint.

## Change appearance with a Condition

An [Item](../glossary.md#item) can switch [Materials](../glossary.md#material) while keeping its [Counters](../glossary.md#counter), work, [Inventory](../glossary.md#inventory), and identity. Use this for a charged crystal, an injured creature, or a machine that looks active at night.

1. Create **Dim crystal** and **Charged crystal** Materials.
2. Give the crystal a [Charge Counter](counters.md) with Initial **0**, Minimum **0**, Maximum **5**. Make a **Charged** [Condition](../glossary.md#condition) using **Counter Value — Self → Charge**, **Minimum value → 1**, **Lower comparison → At least**.
3. In **Visuals → [Artwork](../glossary.md#artwork) → Appearance**, select **Material → Dim crystal**.
4. Under **[Variants](../glossary.md#variant)**, use **+**, choose **Condition → Charged** and **Material → Charged crystal**. Save.

Add charge on the test [Board](../glossary.md#board): the picture changes. Remove the charge: the usual appearance returns. **The first matching Variant wins**; use **Move up / Move down** to change their order. When no Variant's Condition is met, the Item uses the Material from **Appearance**. Every Variant shares **Scale**.

The complete Material changes, including its maps, [Emissive](../glossary.md#emissive), and [Glow](../glossary.md#glow). Item Lighting and gameplay stay as authored; changing appearance does not grant permission or stop [Production](../glossary.md#production). Catalogue and other previews without a live instance show the Material from **Appearance**.

## Choose the surface

Each optional channel starts disabled. Open its tab and choose **Enable** when you need it.

| Channel | What it changes | Try it for |
| --- | --- | --- |
| **Normals** | How light follows surface relief. Requires a matching normal map. | Carved stone or raised metal. |
| **Roughness** | Reflection spread: **0** smooth, **1** rough. | Polished tools or matte wood. |
| **Metallic** | Metal coverage: **0** nonmetal, **1** metal. | Iron, gold, or metal fittings. |
| **Specular** | Nonmetal reflection strength. **0** removes it. | A glossy shell or glassy highlight. |
| **[Emissive](../glossary.md#emissive)** | Parts of the surface remain bright in darkness. | Glowing eyes or a crystal core. |
| **[Glow](../glossary.md#glow)** | A separate glowing image, which can extend beyond the [Item](../glossary.md#item). | A magical aura. |

Roughness, Metallic and Specular can use a constant **Factor** without a map. With a map, black means 0, white means 1, and Factor multiplies it. Maps must line up with the base [Artwork](../glossary.md#artwork). Normal maps use **+X right, +Y up, +Z toward you**.

## Make a polished tool

Enable **Metallic**, leave its map empty, and set **Factor → 1**. Enable **Roughness** with **Factor → 0.2**. Use **Preview lighting → Test light** to inspect the highlight, then Save.

## Make eyes glow

Enable **[Emissive](../glossary.md#emissive)** and choose a map with colored eyes and black or transparent surroundings. Adjust **Color**, **Emission intensity**, **[Bloom](../glossary.md#bloom) intensity**, and **Bloom radius**. Without a map, emission covers the whole base silhouette. Inspect it with the preview’s **Darkness** option.

> **Visible glow does not light the room.** Emissive, [Glow](../glossary.md#glow) and their Bloom are visual. To illuminate neighbors or satisfy a light [Rule](../glossary.md#rule), configure the [Item](../glossary.md#item)’s [Lighting](atmospheres.md#make-a-lamp).

Surface [Materials](../glossary.md#material) describe appearance. Crafting ingredients are [Item inputs](inputs.md).

The [Atmosphere Background](backgrounds.md) also reuses Materials, including their surface maps, Emissive, and Glow.
