# Saved project authoring

Read the current project revision before editing. Use `schema({ format: "text", id })` for compact write shapes or `format: "json"` for exact JSON. Saved writes replace supplied structured values; retain unchanged peers. A stale revision requires a fresh read and reconsideration. Saved authoring changes reset an existing live Board; Notes have their own timestamps and do not reset it.

Choose a complete subtopic below, or use `knowledge_search` and its returned read call. For Space layout, start with `knowledge({ topic: "authoring-spaces" })`. Read `knowledge({ topic: "gameplay" })` to discover the matching runtime semantics.
