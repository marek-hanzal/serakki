# Note authoring

## Note discovery and freshness

Hint: note_collection note_detail create_note edit_note delete_note token Markdown links resourceUids itemUids

- Notes are Markdown design notes stored with the project, never shipped in the game. Writing them does not reset the Board.
- `note_collection` lists Notes newest first, or by relevance with `query`; `itemUid` / `resourceUid` filter by link.
- `note_detail({ noteId })` returns full Markdown, links and timestamps as text; `format: "json"` returns `{ token, note }`.
- `create_note({ token, content, itemUids, resourceUids })` needs both link lists (`[]` for none) of existing UIDs. It returns `structuredContent.noteId` and the next token.

## Read or share a Note as Markdown

Hint: note resource URI share linkedNoteUris Item resource

- Each `note_collection` match has `resourceUri`, a stable Markdown resource for the open project. Share it with another agent; it always serves the latest saved text.
- The Markdown's Linked Items section links to live Item resources. An Item resource returns the latest Item JSON, its token and `linkedNoteUris` for Notes linking it.
- These URIs stop working when the project closes or the Note/Item is deleted.

## Replace a Note without losing links

Hint: edit_note replace content links unlink

`edit_note` replaces the content and both link lists; any UID you omit is unlinked. Start from the JSON read:

```js
// note and token come from note_detail({ noteId, format: "json" })
await edit_note({
  noteId: note.noteId,
  token,
  content: replacementMarkdown,
  itemUids: note.itemUids,
  resourceUids: note.resourceUids
});
```

On `STALE_PROJECT_SNAPSHOT`, reread the Note and reapply your change to its current content.
