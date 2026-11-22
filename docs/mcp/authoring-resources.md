# Artwork and Material authoring

## Artwork discovery and import

- Look before choosing: `artwork_atlas` compares up to nine candidates; the collection's `preview` call opens an atlas of the current page.
- Imported Artwork is not visible on an Item until a Material uses it (below) and the Item's `artwork.materialUid` selects that Material.
- Other imports (Image, Music, SFX) and replacing image bytes are manual Studio operations.

## Generating new Artwork

- Generate at the generator's native resolution with a real transparent alpha channel; verify it is not a painted checkerboard or opaque background. If true alpha is impossible, say so.
- Never copy images from the web. Generate, reuse project-owned Artwork, or ask the user for images they have rights to.
- Item Artwork is unlit base color: no baked shading, cast shadows, highlights or glow. Use approved sprites from the same set as style and saturation references.
- Extra maps must match the accepted base image exactly (canvas, silhouette, feature positions): RGB normals, linear grayscale scalar maps, Transmission + Thickness for thin materials, Emissive or Glow only when needed.
- States that differ only in lighting (lit/unlit candle) share base Artwork and maps; put the flame on a Glow map and use Item `lighting` for real illumination.

## Materials

- Every image slot takes an Artwork UID. Find Material UIDs in `project_json` (`section: "materials"`). Edit one as `material_read` → change `material` → `edit_material` with the complete record.
- Assign: `edit_items` with `patch: { artwork: { ...currentArtwork, materialUid } }`, keeping `scale` and `alternatives`.
- `normal` maps are +X right, +Y up, +Z toward the viewer.
- `roughness`, `metallic`, `specular`: without a map the factor is a constant; with a map use factor 1 at first.
- `emissive`: black or transparent map pixels emit nothing. Emission is visible in darkness but lights nothing; use Item `lighting` for that.
- `glow`: like `emissive` with a required map and an `offset` in percent of one tile (+Y down); it is drawn independently of the base silhouette.
- `translucency`: in the transmission mask white passes light; in the thickness map white is thickest. Ranges: the Material schema.
- Base alpha owns the silhouette; all maps must stay aligned with the base canvas.
- Item appearance variants and lighting: `gameplay-model`.

## Resource deletion

- Artwork and Image references block `delete_resources` with `RESOURCE_IN_USE`: clear the listed paths, then retry with a fresh token. Music and SFX deletion removes playlist memberships and SFX events.
- To prune, pass every page of `artwork_collection({ filter: "unused" })` to `delete_resources`.
- Resource deletion never removes a Material. To remove one, clear its uses, then replace the `materials` section through `edit_project`.
- Never delete resource files on disk; if files were changed externally, use `refresh_project` (`authoring-project`).
