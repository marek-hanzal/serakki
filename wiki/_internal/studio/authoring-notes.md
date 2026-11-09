# Note authoring

## Note discovery and freshness

Hint: note_collection note_detail create_note edit_note delete_note token Markdown links resourceUids itemUids

Notes live in the authoring snapshot and are excluded from compiled game directories. Note writes do not reset Board runtime. `note_collection` lists newest first without a query, or by canonical Fuse relevance when searching complete content, with bounded previews, exact IDs and update times. Exact Item/resource relationship filters intersect with content search before pagination. When another page exists, run the text `Continue` call or pass `structuredContent.continue` directly to `callTool`. Both carry the same `query`, `itemUid`, `resourceUid` and `limit`. Use `structuredContent.previous` to go back. Previous-page hints only point to existing result pages. Previews collapse line breaks and whitespace to one line. Linked Items show immutable UIDs and titles. Linked resources show IDs and semantic types. Text headers and links quote and escape multiline names and IDs so each value stays on one line. `note_detail` returns complete Markdown, all links and timestamps as formatted text. Both reads include the project token for the same publication as their Note data.

All Note writes require a current project `token`. For a new Note, use the token from `project_json` or a recent authoring receipt. Supply Markdown and both complete unique lists of existing Item/resource UIDs. Use `[]` for no links. For edits and deletes, copy the token from the read used to prepare the change. Editing replaces content and both link lists, so omitting a previously linked UID unlinks it. A successful write returns the next token in `structuredContent.token`. On `STALE_PROJECT_SNAPSHOT`, reread the relevant Notes and apply the intended change to the current content.

## Read or share a Note as Markdown

Find the relevant Note with `note_collection` and open the Markdown resource URI in `structuredContent.matches[].resourceUri`. The same address appears in the MCP resource list while its project is open. Share it to let another agent open the complete Markdown directly in that project. Each read serves the latest accepted content at the same address. A closed or different project, or a deleted Note, makes the address unavailable. List again after switching projects or changing the collection. Its Linked Items block derives live resource links from the saved Item UIDs. Open a link for the latest accepted Item JSON and token, even after a rename. Links resolve only within the open project and an absent Item makes its link unavailable. Use the pinned `note_detail` call for the original Markdown, link metadata, timestamps and Note edit tokens.

An Item resource also returns `linkedNoteUris` from the Notes in the same accepted project snapshot. Follow those URIs to read the linked Markdown. A Note appears there when its saved `itemUids` contains the exact Item UID. Use `note_collection` for search, excerpts, timestamps or pagination.

## Replace a Note without losing links

For a newly created Note, use `structuredContent.noteId` from `create_note` to read it with `note_detail`. The creation receipt also contains the token for a follow-up `edit_note`.

Find the input schema at `urn:serakki:schema:mcp:edit-note-input` or in `edit_note.inputSchema` in `tools/list`. Read `note_detail({ noteId, format: "json" })` and decode its text block as `{ token, note }`. Use the returned token and both complete linked UID lists. The default read displays the same Note as formatted text.

```js
await edit_note({
  noteId: note.noteId,
  token,
  content: replacementMarkdown,
  itemUids: note.itemUids,
  resourceUids: note.resourceUids
});
```
