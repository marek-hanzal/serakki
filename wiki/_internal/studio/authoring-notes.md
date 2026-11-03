# Note authoring

## Note discovery and freshness

Hint: note_collection note_detail create_note edit_note delete_note expectedUpdatedAtMs updatedAtMs Markdown links resourceUids itemUids

Notes live in the authoring snapshot and are excluded from compiled game directories; Note writes do not reset Board runtime. `note_collection` lists newest first without a query, or by canonical Fuse relevance when searching complete content, with bounded previews, exact IDs and freshness timestamps. Exact Item/resource relationship filters intersect with content search before pagination. Linked Items show immutable UIDs and titles; linked resources show IDs and semantic types. `note_detail` returns complete Markdown, all links and timestamps as formatted text.

Creation supplies Markdown and both complete unique lists of existing Item/resource UIDs; use `[]` for no links. Editing replaces content and both entire link lists, so a previously linked UID omitted from its list becomes unlinked. Editing/deletion require `expectedUpdatedAtMs` copied exactly from the preceding `note_detail` or `note_collection` read. Stale timestamps reject; reread before merging an update. Successful creation/edit reports identity and the new timestamp.

## Replace a Note without losing links

Input schema: `urn:serakki:schema:mcp:edit-note-input`, published directly as `edit_note.inputSchema` in `tools/list`. Read `note_detail({ noteId })`, copy its exact **Updated at ms** token into `expectedUpdatedAtMs`, and bind both complete linked UID lists as `existingItemUids` and `existingResourceUids`. This read returns formatted text.

```js
await edit_note({
  noteId, expectedUpdatedAtMs,
  content: replacementMarkdown,
  itemUids: existingItemUids,
  resourceUids: existingResourceUids
});
```

**Pitfall:** Markdown and both link lists are complete replacements. A previous UID missing from its list is unlinked. A stale timestamp requires a fresh read before merging the intended update. Notes live in the authoring snapshot and are excluded from compiled game directories; editing a Note does not reset Board runtime.
