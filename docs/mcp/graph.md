# Graph discovery

The graph answers "what is authored to relate to what" across the whole project. It describes authored relationships only: it never evaluates Rules, stock or feasibility, and disabled or zero-chance branches still appear. Prove runtime behavior on the Board (`board`).

## Choosing a graph tool

Hint: graph_search, graph_connections, graph_operations, graph_path, graph_flow, graph_traverse, graph_batch, graph_schema_json

- `graph_search` — find node IDs by name or exact UID (Items also by description and keywords).
- `graph_connections` — direct relationships of one node.
- `graph_operations` — list, filter, count or group authored operations (recipes are `kind: "line"`, timers `kind: "interval"`).
- `graph_traverse` — wider structural neighborhood; depth > 1 needs explicit edge kinds.
- `graph_path` — structural paths (may pass through a shared owner). `graph_flow` — directed input → output paths through operations.
- `graph_batch` — 1–8 named queries on one snapshot.
- `graph_schema_json({ pointer: "/semantics/<tool>" })` — exact semantics; `/querySchema` and `/examples` for shapes.
- Gates appear as references to the owner's Condition (`line-condition`, `outcome-condition`, `outcome-set-condition`); follow them to the Rules. Pass a Condition node ID as `participant` with `role: "reference"` to find its users.

## Graph counts, continuation and hydration

Hint: Cursor, revision, snapshotId, graph_operations_json, truncated, unknown, aggregate, seconds

- Every result is pinned to `revision` and `snapshotId`. Continue with the returned call (`structuredContent.continue`); on `STALE_GRAPH_SNAPSHOT` or an expired cursor, run `structuredContent.restart`.
- A truncated or interrupted "no match" means **unknown**, not absent. Interrupted counts are lower bounds.
- Aggregation counts the whole filtered scope; `limit` bounds groups only. Time filters are authored seconds.
- Discovery returns compact facts. Hydrate exact configuration with `graph_operations_json({ operationIds, revision, snapshotId })` (1–20 opaque IDs, passed unchanged). Use `items_json` for current Item JSON and a write token.
- Group selectors expand to member Items with `groupUid` metadata; the operation still counts once. Pattern cells appear as `rule-reference` edges with `dx`/`dy`; they are expected neighbors, never materials.

## Auditing authored Item facts

Hint: graph_audit, dangling, no-producer, no-usage, no-behavior, source-only, reference-only

- `graph_audit` reports structural facts per Item: producers, usages, behavior, configuration-only, references and placements. It does not judge design.
- `itemUids` limits which Items are audited; relationships outside still count.
- Placement is not production, Move is behavior not production, and a bare Interval is not behavior. Definitions: `graph_schema_json({ pointer: "/semantics/audit" })`.

## Finding Item possibilities

Hint: Graph Paths, Placement/Production, where can I find, how do I get

- For "where can I find / how do I get / what can I do with X", trace each route to its authored operation.
- Distinguish placement (a bucket in a castle chest), production (a Carpenter's recipe) and movement (Move transports an existing instance). `role=output` includes Move.
- Lead with the route that answers the user's intent, then alternatives and conditions. A path is not proof of runtime reachability.

## Reading interaction stories

Hint: Apply/Receive interaction, Outcome, Downstream Paths, stories

- For "tell me X's stories", start from its Apply rules, then gather participant effects, replacements and downstream paths yourself.
- Answer in one coherent response without asking for narrower queries. Keep conditions and alternatives: an authored possibility is not an observed event.
