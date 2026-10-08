# Saved project authoring

Read the current project revision before editing, use focused Item, Line, and Template tools, and consult `schema_json` for exact write shapes. For Board authoring, find a Template with `template_collection`, inspect its map and free cells with `template_detail`, edit individual placements with `edit_template_cells`, and assign a starting Template with `set_start_space`. A stale revision requires a fresh read.

To inspect authored visuals, find exact Artwork UIDs with `artwork_collection`, then call `artwork_preview` for one image or `artwork_atlas` for up to nine images in input order. The atlas has at most three columns of 256 px transparent cells with visible outlines; set `showArtworkId` on any cell that needs its ID burned into the image. Both tools return a real PNG image block and a direct browser URL if your MCP client cannot show image content. Multiple atlas images can make the response large. The image URLs need no OAuth, contain no project ID, and always resolve against the project currently open in the Editor while the MCP listener runs. To add a ChatGPT-uploaded square image, call `artwork_import` with the host-provided top-level `file` object and the latest project `revision`. The tool downloads the temporary HTTPS URL, uses the ordinary Editor Artwork import (only square dimensions are checked; inputs are converted once to lossless AVIF, while AVIF filenames preserve their source bytes), and returns the new Artwork UID and project revision. Use that UID to assign the Artwork to an Item. To give imported or existing Artwork a meaningful title, call `rename_artwork({ artworkId, title, revision })` with its exact UID and the latest revision from `project` or `artwork_collection`. It trims whitespace, requires a non-empty title, and writes only resource metadata; image bytes, UID and references stay unchanged. Missing or non-Artwork resources and stale revisions fail without a write. The result returns the UID, saved title and new revision. This authoring write refreshes the Editor and resets an existing Board runtime. Other resource imports and Artwork image replacement/deletion remain Editor/CLI operations.

When a new game image is needed and you can use an image generator, generate it directly at the generator's native output resolution with a genuine transparent alpha channel. Keep that source resolution for import; the later Serapack build applies its own Artwork size limit. Verify the actual output has transparency, not a painted checkerboard or opaque background. If native alpha is unavailable, report the limitation rather than treating a painted or extracted background as equivalent. Do not search Google or the web for images to copy or download into the game: their rights are not under the project's control, and borrowed visuals undermine a coherent game style. If generation is unavailable, reuse a suitable project-owned image or ask for one the author has the rights to use; do not substitute a web find.

## Cookbook: guarded saved edits

These JavaScript examples use callable MCP tools. `jsonDocument` below decodes one `_json` response; formatted text readers, including Notes, are not JSON. Stop on tool errors. Bind symbolic UIDs and line selections from discovery in the current project; coordinates are examples to adapt to its actual layout.

```js
function jsonDocument(response) {
  if (response.isError) throw new Error('MCP read failed');
  const text = response.content.find(block => block.type === 'text');
  if (!text) throw new Error('Missing JSON document');
  return JSON.parse(text.text);
}
```

### Change one Item description without replacing its behavior

Schema: `urn:serakki:schema:mcp:edit-item-input`.

```js
const { revision, item } = jsonDocument(await item_json({ itemUid }));
await edit_item({ input: JSON.stringify({
  itemUid: item.uid,
  revision,
  patch: { description: '# Welcome\n\n> **You are the god here.** Try things together.' }
}) });
```

**Pitfall:** patches replace complete top-level values. Omitted fields stay unchanged; `null` clears optional fields. If editing `merge` or `lines`, preserve the entire current array and alter only the intended branch; never reconstruct unrelated behavior from memory.

### Move a placement between Templates

Schema: `urn:serakki:schema:mcp:edit-template-cells-input`. Discover Template UIDs, inspect `template_detail` for occupied/free cells, then read `template_json` for a guarded write.

```js
const source = jsonDocument(await template_json({ templateUid: bagTemplateUid }));
const removed = await edit_template_cells({ input: JSON.stringify({
  revision: source.revision, templateUid: bagTemplateUid,
  changes: [{ type: 'remove', x: 5, y: 1 }]
}) });
if (removed.isError) throw new Error('Source removal failed; reread before continuing');
const destination = jsonDocument(await template_json({ templateUid: startTemplateUid }));
await edit_template_cells({ input: JSON.stringify({
  revision: destination.revision, templateUid: startTemplateUid,
  changes: [{ type: 'place', x: 4, y: 3, itemUid: noteUid }]
}) });
```

**Pitfall:** coordinates are zero-based; place requires an empty cell, remove an occupied one. Across Templates these are two serialized writes, without aggregate rollback: failure of the second can leave the first committed. Reread both before recovery. Within one Template, use one change `{ type: 'move', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } }`; ordered changes validate together before one commit.

### Replace several Lines from one revision snapshot

Schema: `urn:serakki:schema:mcp:edit-item-lines-input`; complete replacement config: `CompleteItemLineSchema`. Let `selections` contain the exact `{ itemUid, lineUid }` pairs discovered for the intended interval Lines.

```js
const snapshot = jsonDocument(await items_json({
  itemUids: [...new Set(selections.map(selection => selection.itemUid))]
}));
if (snapshot.missingItemUids.length) throw new Error('Missing selected Item');
const operations = selections.map(({ itemUid, lineUid }) => {
  const oldLine = snapshot.items.find(item => item.uid === itemUid)
    ?.lines.find(line => line.uid === lineUid);
  if (!oldLine) throw new Error('Missing selected Line');
  const { uid, ...line } = oldLine;
  return {
    operation: 'replace', itemUid, lineUid: uid,
    line: {
      ...line,
      outcome: [[70, 'close'], [25, 'near'], [5, 'far']].map(([weight, distance]) => ({
        weight, rules: [],
        roll: [{ type: 'guaranteed', outcome: [{ type: 'move', distance, rules: [] }] }]
      }))
    }
  };
});
await edit_item_lines({ input: JSON.stringify({ revision: snapshot.revision, operations }) });
```

**Pitfall:** each item/line pair may appear only once; the batch accepts 1–20 operations. Preserve the complete old Line and replace only `outcome`. Creation and replacement omit config `uid`: creation assigns it, replacement preserves the addressed `lineUid`. Admission validates the batch before one revision-guarded best-effort file commit; it does not promise aggregate filesystem rollback.

### Replace a Note without losing links

Input schema: `urn:serakki:schema:mcp:edit-note-input`, published directly as `edit_note.inputSchema` in `tools/list`. Read `note_detail({ noteId })`, copy its exact **Updated at ms** token into `expectedUpdatedAtMs`, and bind both complete linked UID lists as `existingItemUids` and `existingResourceUids`. This read returns formatted text.

```js
await edit_note({
  noteId, expectedUpdatedAtMs,
  content: replacementMarkdown,
  itemUids: existingItemUids,
  resourceUids: existingResourceUids
});
```

**Pitfall:** Markdown and both link lists are complete replacements. A previous UID missing from its list is unlinked. A stale timestamp requires a fresh read before merging the intended update. Notes are Editor sidecars, excluded from Serapacks; editing a Note does not reset Board runtime.
