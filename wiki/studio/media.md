# Artwork, images, and cursors

**Import pictures once, then reuse them throughout the world.** Replacing a library entry updates its uses while preserving the reference.

| Library | Use it for |
| --- | --- |
| **[Artwork](../glossary.md#artwork)** | Square base pictures, surface maps, emission/[Glow](../glossary.md#glow) maps, [Production](../glossary.md#production) icons, and cursors. |
| **[Images](../glossary.md#image)** | Wide or tall welcome pictures, About pictures, and pictures in authored text. |

## Add and reuse a picture

1. Open **[Artwork](../glossary.md#artwork)** or **[Images](../glossary.md#image)** and choose Import.
2. Open the imported entry to rename it or replace its picture.
3. For an [Item](../glossary.md#item)’s appearance, assign Artwork to a [Material](materials.md), then select that [Material](../glossary.md#material) in **Item → Visuals → Artwork**.
4. For a welcome or About picture, select an Image under **Project → Images**.

**Usage** shows where an entry is referenced. **Unused** helps find unassigned pictures; **[Notes](../glossary.md#notes)** can hold art direction. Resolve listed uses before deleting an entry.

## Check the version players receive

An entry’s overview shows **Original** and **Game image**. The original is your source; the game image is included in the built game. **Optimize** prepares the distribution version while preserving the original. Compare the result before building, especially for sharp outlines and small details.

Keep related surface maps aligned to the same canvas. Studio combines imported maps; it does not paint a normal map for you.

## Put a picture in text

Copy the entry’s **[UID](../glossary.md#uid)** from [Artwork](../glossary.md#artwork) or [Images](../glossary.md#image). In an Introduction or [Item](../glossary.md#item) description, use:

```markdown
![A guide to the clearing](image:YOUR_IMAGE_UID)
![The gate symbol](artwork:YOUR_ARTWORK_UID)
```

Replace the placeholder with the copied code. Artwork renders square; Images keep their shape. Save and inspect **View** for missing references. A broken picture reference does not automatically block [Build](../glossary.md#build).

## Give the world custom cursors

1. Open **[Cursors](../glossary.md#cursor)** and select a slot, such as the ordinary pointer or an action cursor.
2. In **Edit**, select square [Artwork](../glossary.md#artwork).
3. Click the preview to place the **hotspot**: the exact point used for clicking, usually an arrow tip.
4. Save, then try it on the [Board](../glossary.md#board).

Clear the Artwork or use the slot’s Delete section to restore the built-in cursor. This keeps the Artwork in the library. Player cursor-size preferences apply to custom cursors too.

[Make the picture glow or reflect light.](materials.md)
