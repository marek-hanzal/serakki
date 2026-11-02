# Serakki knowledge: start here

Read a complete topic or selected line ranges. This overview is the default for `knowledge()` or `knowledge({ topic: "overview" })`. Knowledge reads and discovery need no open project.

| Call | When to read it |
| --- | --- |
| `knowledge({ topic: "authoring" })` | Saved Item patches, multi-Item and Line batches, Space cells and Atmospheres, Notes, resource deletion and external-file Refresh. Includes guarded write examples. |
| `knowledge({ topic: "gameplay" })` | Engine primitives and concrete payloads: weighted movement, directional Apply/Receive interactions, containers, remote markers and self-retiring interval Lines. |
| `knowledge({ topic: "patterns" })` | Designing combined systems: routes, economies, puzzles, combat and environmental consequences; graph discovery. |
| `knowledge({ topic: "board" })` | Running and proving behavior on the live Board: navigation, instance identities, queue dispatch, adaptive fixtures and failure recovery. |

## Find and fetch only what you need

`knowledge_search({ queries: ["inventory transport", "previous space"], limit: 6 })` searches all topics using independent alternative fuzzy queries. It returns heading paths, topic, exact section line bounds, matched query numbers and short source previews. Results interleave by query rank without duplicate sections. Short English phrases work best; lexical fuzzy matching does not translate or infer synonyms. Up to six queries and twelve results fit one discovery request; its 8 KiB response reports omitted matches.

Fetch several ranges from the same or different topics in one call:

```js
knowledge({ excerpts: [
  { topic: 'gameplay', startLine: 19, endLine: 29 },
  { topic: 'gameplay', startLine: 139, endLine: 165 }
] });
```

Lines are numbered from 1; both bounds are inclusive. Search recommends complete sections so payloads and pitfalls stay together. Excerpt reads return labelled, numbered source lines. Request up to twelve ranges; overlapping ranges in a topic merge, topics follow first-request order, and ranges sort ascending within each topic. Choose `topic` or `excerpts`, not both. Invalid bounds or combined output over 32 KiB fail without partial content; request smaller ranges. Line addresses belong to the handbook bundled with this running MCP server, so repeat discovery after a new build.

## Connection diagnosis

Hint: MCP_DISABLED STUDIO_STORAGE_UNAVAILABLE MCP_INITIALIZATION_FAILED connection Local MCP HTTP 503 status

Local clients can read `GET /api/mcp/status` even while Local MCP is disabled. It reports local status/code/message/action, `projectOpen`, without credentials. Disabled `/api/mcp` returns HTTP 503 with `MCP_DISABLED`: enable Local MCP in **Studio > MCP**. Storage failure uses `STUDIO_STORAGE_UNAVAILABLE`; handler startup failure uses `MCP_INITIALIZATION_FAILED` and can be retried after inspecting diagnostics. MCP uses the loopback application listener without authentication or Host/Origin restrictions. External HTTP tunnels are configured separately by the user. No open project still permits handbook/schema reads. If the application is stopped, no HTTP diagnostic can respond.

## Working rules

- Target only the project currently open in the Studio. Discover exact Item/Line/Space/Atmosphere/Artwork UIDs and current revisions from reads. An authored Item UID identifies its definition; Board `itemId` identifies one live copy. Never invent or reuse instance IDs after an authoring write or reset.
- Start with `schema({ format: "text", id, resolveDepth: 0 })` for concise fields, defaults and constraints. Use `schema({ format: "json", id, resolveDepth: 0 })` for exact registered schemas named by a tool or recipe; retrieve remaining `$ref` IDs individually. Direct object tools also publish their input in `tools/list` (including Notes). Depth 1–2 is optional and responses are capped at 64 KiB. Examples describe semantics; schemas and canonical input validation own admission.
- Add `pointer: "/properties/input/items"` to read only that part of the original schema before expansion. Pointer lookup does not follow `$ref`; fragments omit parent constraints. Read the original schema for complete admission rules.
- `schema`, `item_read`, `space_read` and `atmosphere_read` require `format: "text" | "json"`. `item_section_read`, JSON format and tools ending in `_json` return one compact JSON document in a text block, with string values preserved (except `sql_json`, which returns pure JSONL rows); text format returns a concise overview. `audio_collection` requires `type: "music" | "sfx"`. Other readers return formatted text. `line_status` returns compact `structuredContent` for manual Line admission, queue capacity and all active Jobs with remaining time and continuation blockers; see the Board topic. Item/Line mutations also return `structuredContent` with `status: "success"`, committed `revision` and `itemUids`; Line tools and Item creation include `lineUids`. Chain the revision directly after checking `isError`; other writes report revision/timestamp in text. Large create/edit inputs are JSON strings in `input`; Board and Note arguments are direct objects.
- For small Counter/Logic/consumer edits, use `item_section_read({ itemUid, section, uid? })`, then `edit_item_sections` to preserve unaddressed peers and fields. Find the focused workflow in the authoring topic. Use existing focused Line tools for standalone Lines; full Item reads and patches serve broad changes.
- Read before replacing structured fields. Supply the current project revision for saved project mutations and the exact `updatedAtMs` for Notes. Stale guards require a new read and reconsideration, not replay of the old replacement.
- Use `delete_resource({ resourceUid, revision })` for canonical resource deletion. After completed external file edits, `refresh_project({})` rereads disk, discards unsaved drafts and resets Board even at the same revision; keep project `meta.id` unchanged and reread identities afterward.
- Use `edit_items` to batch changes across Items with one revision, commit and Board reset. Saved authoring writes refresh an existing Board and reset its runtime; Notes do not. Board commands operate on ephemeral runtime and open Board automatically. Queue admission is not completion: advance Tick and inspect typed step results.
- An authored relationship proves a possibility, not runtime feasibility. Account for Board capacity, Rules, material ownership, movement and return routes; prove the intended interaction on Board.
- Design from the requested theme and player decisions. Cookbook examples demonstrate engine primitives, rather than prescribing Serakki's content for another game.

Spaces are named definitions. Author `{ type: "space", spaceUid }` for the shared global instance or `{ type: "inventory", spaceUid }` for the exact owning Item instance. Use `"previous"` for settled navigation history. Runtime commands use exact string instance IDs from reads, never authored addresses.

## SQL configuration discovery

For ad hoc counts, joins, grouping and JSON inspection, call `sql_schema({})` first. It documents every available table, column, join, row meaning, unit, NULL and query limit, with examples. Then use `sql({ query: "SELECT uid,title FROM items WHERE title LIKE ? ORDER BY uid LIMIT 20", params: ["%wood%"] })` for a readable table, or `sql_json` with the same arguments for one JSON object per result line. JSONL has no wrapper or header; zero rows produce empty text. Alias duplicate column names. JSON columns remain strings. Select `project_id,revision` from `project` in the same SQL when combining evidence across calls. Each call captures accepted authored configuration, not live Board state or unsaved drafts. Changes rebuild the whole projection lazily. SQL is read-only: no writes, PRAGMAs or multiple statements. Limits are 1000 rows, 256 KiB output and five seconds of SQL execution; exceeding a limit returns an error without partial data. Use narrower selections, aggregates or ordered LIMIT pages. Existing graph tools remain useful for bounded paths and semantic traversal.
