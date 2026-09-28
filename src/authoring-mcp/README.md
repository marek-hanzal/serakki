# Editor MCP

This is the focused tool guide for the open Editor project. [`CONFIG.md`](../../CONFIG.md) owns authoring semantics; [`src/graph/README.md`](../graph/README.md) owns relationship-query semantics.

MCP output names identify their representation. Tools without a format suffix return designed, concise text; `_json` tools return one valid JSON document. Plural JSON readers keep shared revision, snapshot and issue metadata in that one document. Mutations return text describing changed identities and the resulting revision or note timestamp. There are no JSONL readers or compatibility aliases.

Every MCP tool publishes explicit behavior annotations: reads are non-destructive and read-only; creates are additive; edits, replacements, reordering and deletion may overwrite existing information. All tools operate in a closed project/schema domain. Required revision or note-timestamp guards make repeated identical requests idempotent by rejecting stale replays; unguarded writes do not promise replay safety. Output schemas remain unadvertised, and response content is unchanged.

| Purpose | Tools |
| --- | --- |
| Gameplay and authoring handbook | `knowledge` |
| Text discovery and inspection | `project`, `item_collection`, `item_detail`, `item_lines`, `template_collection`, `template_detail`, `note_collection`, `note_detail`, `artwork_collection` |
| Text relationship discovery | `graph_search`, `graph_connections`, `graph_operations`, `graph_path`, `graph_flow`, `graph_traverse`, `graph_audit`, `graph_batch` |
| Structured documents | `project_json`, `item_json`, `items_json`, `item_line_json`, `item_lines_json`, `template_json`, `graph_operations_json` |
| Structured schema discovery | `schema_json`, `graph_schema_json` |


MCP `graph_schema_json` documents the focused graph tools and selective hydration. `graph_search` finds titled nodes by name or identity; `graph_connections` reads direct relationships; `graph_operations` lists, counts or groups authored operations with participant, search and scalar filters. `graph_path` finds structural paths, while `graph_flow` lists directed paths through authored operations with explicit rules and stochastic facts, without evaluating gameplay feasibility. `graph_traverse` explores broader structural neighborhoods and requires explicit edge kinds beyond one hop. `graph_batch` runs up to eight named queries on one snapshot, with independent statuses and presentation. Discovery returns compact text with short operation references, exact node IDs and snapshot pins. `graph_audit` answers factual questions about disconnected content, authored producers, usage and configured behavior, with independent template/reference facts, exact operation references and count mode. It does not evaluate gameplay rules or label design errors. Connections, operations and audits support compact continuation. `graph_operations_json` hydrates selected operation references; `items_json` and `item_lines_json` provide complete item/line documents. See the [graph contract](../graph/README.md).

MCP Board Templates have focused collection/detail reads. `template_detail` shows occupied/free cell counts and a zero-based ASCII board (X right, Y down) with separate symbols and exact item identities for every placement. Maps over 10,000 cells are explicitly omitted, with the complete placement legend retained. Templates have canonical JSON through `template_json`, creation, patching, deletion and ordered cell edits. All mutations use the project revision; descriptions point to exact input schemas. See [Template authoring](../../CONFIG.md#mcp-board-template-authoring) for the workflow and cell-operation contract.

MCP `schema_json({ id, resolveDepth })` optionally inlines registered schema references. `resolveDepth` defaults to `0` (the original response) and accepts integers from `0` through `2`; each followed `$ref` consumes one level, independently per branch. Cycles, unknown references, and references at the limit remain visible as `$ref`. Embedded local fragment references retain their original resource identity. The shallow limit avoids enormous expanded authoring schemas; request remaining `$ref` IDs separately. It bounds reference depth, not a fixed response byte size.

Enable Local or Remote MCP from the Editor's MCP screen for the open project. Both use `/api/mcp` on the application's launch port. Remote MCP opens the configured ngrok tunnel and requires OAuth on that route, including for localhost clients while Remote is enabled. The CLI can still list and edit saved Editor projects, but it does not start MCP.
