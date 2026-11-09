# Saved project authoring

Use the current project `token` from the read used to prepare the edit. A successful write returns the next `structuredContent.token` for the accepted change. Studio autosaves that publication in the background. Use `schema({ format: "text", id })` for compact write shapes or `format: "json"` for exact JSON. Saved writes replace supplied structured values, so retain unchanged peers. If the token is stale, reread the affected data and reconsider the edit. Saved authoring changes reset an existing live Board. Note writes use the same project token and preserve the Board.

Choose a complete subtopic below, or use `knowledge_search` and its returned read call. For Space layout, start with `knowledge({ topic: "authoring-spaces" })`. Read `knowledge({ topic: "gameplay" })` to discover the matching runtime semantics.
