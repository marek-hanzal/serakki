# Serakki knowledge: start here

Read a complete topic or selected line ranges. This overview is the default for `knowledge()` or `knowledge({ topic: "overview" })`. Knowledge reads and discovery need no open project.

Choose a complete topic from the generated index below. `authoring` and `gameplay` link focused subtopics. Each subtopic keeps its rules, related recipes and pitfalls together.

## Start from the task

- To check readiness for Studio Build, search for `project build blockers warnings`.
- To edit an Item's description, search for `change item description`.
- To verify a Production recipe on the live Board, search for `board verify production completion`.

## Find and fetch only what you need

`knowledge_search({ queries: ["inventory transport", "previous space"], limit: 6 })` searches all topics using independent alternative queries. It returns heading paths, exact section excerpt calls, inclusive section line bounds, matched query numbers and short source previews. Results interleave by query rank without duplicate sections. Search ranks shared query terms across headings, Hint terms and content; every word need not match. Lexical matching does not translate queries. Pass an entry from `structuredContent.reads` directly to `callTool` for the corresponding result. Each request accepts up to six queries and returns up to twelve results. The text is capped at 8 KiB and reports omitted matches.

Use the returned `Read` call for the matched section. For the complete guide, read the `Full topic` MCP resource URI, also in `structuredContent.matches[].topicUri`. Clients using tool calls can pass the same topic ID to `knowledge`.

```js
knowledge({ topic: 'authoring-spaces' });
```

To read several sections together, combine the ranges from their calls into one `excerpts` array.

Lines are numbered from 1; both bounds are inclusive. Search recommends complete sections so payloads and pitfalls stay together. Excerpt reads return labelled, numbered source lines. Request up to twelve ranges; overlapping ranges in a topic merge, topics follow first-request order, and ranges sort ascending within each topic. Choose `topic` or `excerpts`, not both. Invalid bounds or combined output over 32 KiB fail without partial content; request smaller ranges. Line addresses belong to the handbook bundled with this running MCP server, so repeat discovery after a new build.

## Connection diagnosis

Hint: MCP_DISABLED STUDIO_STORAGE_UNAVAILABLE MCP_INITIALIZATION_FAILED connection Local MCP HTTP 503 status

Local clients can read `GET /api/mcp/status` even while Local MCP is disabled. It reports local status/code/message/action, `projectOpen`, without credentials. Disabled `/api/mcp` returns HTTP 503 with `MCP_DISABLED`: enable Local MCP in **Studio > MCP**. Storage failure uses `STUDIO_STORAGE_UNAVAILABLE`; handler startup failure uses `MCP_INITIALIZATION_FAILED` and can be retried after inspecting diagnostics. MCP uses the loopback application listener without authentication or Host/Origin restrictions. External HTTP tunnels are configured separately by the user. No open project still permits handbook/schema reads. If the application is stopped, no HTTP diagnostic can respond.

## Working rules

- Target only the project currently open in the Studio. Discover exact Item/Line/Space/Atmosphere/Artwork UIDs and the current authoring token from reads. An authored Item UID identifies its definition; Board `itemId` identifies one live copy. Never invent or reuse instance IDs after an authoring write or reset.
- Start with `schema({ format: "text", id, resolveDepth: 0 })` for concise fields, defaults and constraints. Use `schema({ format: "json", id, resolveDepth: 0 })` for exact registered schemas named by a tool or recipe; retrieve remaining `$ref` IDs individually. Direct object tools also publish their input in `tools/list` (including Notes). Depth 1–2 is optional and responses are capped at 64 KiB. Examples describe semantics; schemas and canonical input validation own admission.
- Add `pointer: "/properties/input/items"` to read only that part of the original schema before expansion. Pointer lookup does not follow `$ref`; fragments omit parent constraints. Read the original schema for complete admission rules.
- `schema`, `item_read`, `space_read` and `atmosphere_read` require `format: "text" | "json"`. `item_section_read`, JSON format and tools ending in `_json` return one compact JSON document in a text block, with string values preserved (except `sql_json`, which returns pure JSONL rows); text format returns a concise overview. `audio_collection` requires `type: "music" | "sfx"`. Other readers return formatted text. `line_status` returns compact `structuredContent` for immediate Line start admission and active Jobs with remaining time and continuation blockers; see the Board topic. Saved authoring writes return `structuredContent: { status: "success", token, … }`. Item writes include `itemUids` and creation includes `lineUids`. Copy the new token directly into the next write. Large create/edit inputs are JSON strings in `input`; Board and Note arguments are direct objects.
- For small Counter/Logic/consumer edits, use `item_section_read({ itemUid, section, uid? })`, then `edit_item_sections` to preserve unaddressed peers and fields. Read the focused workflow in `knowledge({ topic: "authoring-logic" })`. Full Item reads and patches serve broad changes.
- Read before replacing structured fields. Supply the `token` from the preceding read or receipt for every saved authoring mutation. On `STALE_PROJECT_SNAPSHOT`, repeat the read and prepare the change again.
- Use `delete_resource({ resourceUid, token })` for one resource or `delete_resources({ resourceUids, token })` for a guarded batch of up to 4096 distinct resources. Discover unused Artwork with `artwork_collection({ filter: "unused" })`. After completed external file edits, `refresh_project({})` rereads disk, discards unsaved drafts and resets Board even at the same revision; keep project `meta.id` unchanged and reread identities afterward.
- Use `edit_items` to batch changes across Items with one token, commit and Board reset. Saved authoring writes refresh an existing Board and reset its runtime; Notes do not. Board commands operate on ephemeral runtime and open Board automatically. Successful start is paid work, not necessarily completion: advance Tick and inspect typed step results.
- An authored relationship proves a possibility, not runtime feasibility. Account for Board capacity, Rules, material ownership, movement and return routes; prove the intended interaction on Board.
- Design from the requested theme and player decisions. Cookbook examples demonstrate engine primitives, rather than prescribing Serakki's content for another game.

Spaces are named definitions. Author `{ type: "space", spaceUid }` for the shared global instance or `{ type: "inventory", spaceUid }` for the exact owning Item instance. Use `"previous"` for settled navigation history. Runtime commands use exact string instance IDs from reads, never authored addresses.

## SQL configuration discovery

For ad hoc counts, joins, grouping and JSON inspection, call `sql_schema({})` first. It documents every available table, column, join, row meaning, unit, NULL and query limit, with examples. Then use `sql({ query: "SELECT uid,title FROM items WHERE title LIKE ? ORDER BY uid LIMIT 20", params: ["%wood%"] })` for a readable table, or `sql_json` with the same arguments for one JSON object per result line. JSONL has no wrapper or header; zero rows produce empty text. Alias duplicate column names. JSON columns remain strings. Select `project_id,revision` from `project` in the same SQL when combining evidence across calls. Each call captures accepted authored configuration, not live Board state or unsaved drafts. Changes rebuild the whole projection lazily. SQL is read-only: no writes, PRAGMAs or multiple statements. Limits are 1000 rows, 256 KiB output and five seconds of SQL execution; exceeding a limit returns an error without partial data. Use narrower selections, aggregates or ordered LIMIT pages. Existing graph tools remain useful for bounded paths and semantic traversal.
