# Artwork and Material authoring

## Artwork discovery and import

Hint: artwork_collection artwork_preview artwork_atlas artwork_import rename_artwork transparent alpha generate artwork albedo saturation mini-PBR maps

- Find Artwork UIDs with `artwork_collection` (filters: usage, Material channel, fuzzy search; `filter: "unused"` lists unused Artwork).
- Look before choosing: `artwork_preview` shows one image; `artwork_atlas` shows up to nine in input order, labelled by UID. The collection's `structuredContent.preview` call opens an atlas of the current page.
- Both return a PNG block and a plain URL for clients that cannot display images.
- Import a host-provided square image with `artwork_import({ file, token })`; it returns `structuredContent.artworkId`. Only square images are accepted.
- Give it a meaningful name with `rename_artwork({ artworkId, title, token })`.
- Imported Artwork is not visible on an Item until a Material uses it (below) and the Item's `artwork.materialUid` selects that Material.
- Other imports (Image, Music, SFX) and replacing image bytes are manual Studio operations.

## Generating new Artwork

Hint: generate image transparent alpha base color normal map glow

- Generate at the generator's native resolution with a real transparent alpha channel; verify it is not a painted checkerboard or opaque background. If true alpha is impossible, say so.
- Never copy images from the web. Generate, reuse project-owned Artwork, or ask the user for images they have rights to.
- Item Artwork is unlit base color: no baked shading, cast shadows, highlights or glow. Use approved sprites from the same set as style and saturation references.
- Extra maps must match the accepted base image exactly (canvas, silhouette, feature positions): RGB normals, linear grayscale scalar maps, Transmission + Thickness for thin materials, Emissive or Glow only when needed.
- States that differ only in lighting (lit/unlit candle) share base Artwork and maps; put the flame on a Glow map and use Item `lighting` for real illumination.

## Audio discovery

Hint: audio_collection Music SFX audio type resource UID pagination

`audio_collection({ type: "music" | "sfx" })` lists audio UIDs. Assigning them: `authoring-project` → Music and SFX.

## Materials

Hint: create_materials material_read edit_material normal roughness metallic specular translucency SSS transmission thickness emissive glow

- A Material is `{ uid, title, artworkUid, normal?, roughness?, metallic?, specular?, translucency?, emissive?, glow? }`. Every image slot takes an Artwork UID. Find Material UIDs in `project_json` (`section: "materials"`).
- Create 1–20 at once: `create_materials({ input: JSON.stringify({ token, materials: [{ title: "Chopping block", artworkUid }] }) })`. Omit `uid`; the receipt lists `materialUids` in request order.
- Edit one: `material_read({ materialUid })` → change the returned `material` → `edit_material({ input: JSON.stringify({ token, material }) })`. Omitted optional channels are disabled, so send the complete record.
- Assign: `edit_item` with `patch: { artwork: { ...currentArtwork, materialUid } }`, keeping `scale` and `alternatives`.
- `normal`: `{ artworkUid, strength: 0..2, influence: 0..1 }`, +X right, +Y up, +Z toward the viewer.
- `roughness`, `metallic`, `specular`: `{ factor: 0..1, artworkUid? }`. Without a map the factor is a constant; with a map use factor 1 at first.
- `emissive`: `{ artworkUid?, color: "#RRGGBB", intensity: 0..64, bloom: { intensity: 0..4, radius: 0..1 } }`. Black or transparent map pixels emit nothing. Emission is visible in darkness but lights nothing; use Item `lighting` for that.
- `glow`: like `emissive` but with a required map and `offset: { x, y }` in percent of one tile (-100..100, +Y down). It is drawn independently of the base silhouette.
- `translucency`: transmission mask `artworkUid` (white passes light), `thicknessArtworkUid` (white is thickest), plus `strength`, `density`, `radius` and optional `selfLight: { x, y }` (normalized from top left). Read the schema for ranges.
- Base alpha owns the silhouette; all maps must stay aligned with the base canvas.
- Item appearance variants and lighting: `gameplay-model`.

## Resource deletion

Hint: delete_resource refresh_project resourceUid token Artwork Image Music SFX external files stale cache Refresh disk drafts Board

- `delete_resource({ resourceUid, token })` deletes one Artwork, Image, Music or SFX resource.
- Artwork and Image references block deletion: the error's `structuredContent.paths` lists up to 20 exact referencing paths. Clear them, then retry with a fresh token.
- Music and SFX deletion automatically removes playlist memberships and SFX events. Note links are cleaned for every type.
- `delete_resources({ resourceUids, token })` deletes 1–4096 resources atomically; one blocked or missing UID rejects the whole batch.
- To prune, list `artwork_collection({ filter: "unused" })` (follow every page) and pass those UIDs to `delete_resources`.
- Resource deletion never removes a Material. To remove one, clear its uses, then replace the `materials` section through `edit_project`.
- Never delete resource files on disk; if files were changed externally, use `refresh_project` (`authoring-project`).
