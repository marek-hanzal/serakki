# Authored relationship graph

The Graph Engine describes the relationships authored in a project: “who produces this?”, “do A and B have a relationship?” and “which relationships?”. Studio Connections, Chain and MCP consume the same query backend. Query semantics, audit calculations and snapshot caches belong to this internal Studio core; [authoring-mcp](authoring-mcp.md) validates calls and presents results.

- Every answer describes authored facts. Graph never evaluates gameplay feasibility, rule satisfaction, usefulness or design correctness, and has no numeric acquisition estimate.
- Graph contains no live occupancy, instance state, inventories, player history or saved choices.
- Graph compilation reads the authored config directly; UI and MCP never parse relationship semantics.

## Owners

| Owner | Contract |
| --- | --- |
| [`compileGraphFactsFn`](../../@studio/src/graph/fn/compileGraphFactsFn.ts), [`GraphFacts`](../../@studio/src/graph/type/GraphFacts.ts) | Complete authored relationship occurrences and reified operations with exact config paths; no availability filtering |
| [`compileGraphOperationIndexFn`](../../@studio/src/graph/fn/compileGraphOperationIndexFn.ts) | One normalized operation index: role occurrences, source participants and output occurrences |
| [`createProjectGraphFx`](../../@studio/src/graph/fx/createProjectGraphFx.ts), [`ProjectGraphSnapshot`](../../@studio/src/graph/type/ProjectGraphSnapshot.ts) | Explicit Project publication; detached read capability with adjacency, lazy search indexes and continuation |
| [`readGraphDiscoveryFn`](../../@studio/src/graph/fn/readGraphDiscoveryFn.ts) | Compact scalar projection for MCP; never authored configuration bodies |
| [`selectItemsFn`](../../@game/src/item-definition/fn/selectItemsFn.ts) | Game-owned selector expansion reused by compilation |
| [`readGraphSchemaTextFn`](../../@studio/src/authoring-mcp/fn/readGraphSchemaTextFn.ts) | `graph_schema_json`: client-facing node, edge-kind, operation, query, audit and continuation semantics |
| [`createStudioGraphWorkerFx`](../../@studio/src/graph/fx/createStudioGraphWorkerFx.ts), [`useStudioGraphQuery`](../../@studio/src/graph/ui/useStudioGraphQuery.ts) | Scoped Studio worker, shared lazy publication per Project, stale-result suppression |

## Facts and identities

### Identities

- Authored definition/resource UIDs in graph data are positive u32 numbers. Graph node, edge, operation, query, snapshot and continuation identities are opaque strings.
- Node ID formats are published in `graph_schema_json`. Consumers use numeric UID fields or validated components for authored lookups, never by parsing node IDs ad hoc. Item-local logic IDs are encoded only by [`readGraphLogicIdFn`](../../@studio/src/graph/fn/readGraphLogicIdFn.ts) and dynamic destinations by [`readGraphSpaceDestinationIdFn`](../../@studio/src/graph/fn/readGraphSpaceDestinationIdFn.ts); unused definitions still get nodes, and destination namespaces cannot collide with Space UIDs.
- A missing selected definition is a missing node, still inspectable; missing references never fabricate edges.
- Line operations derive their ID from the project-unique Production UID; Interval operations are `[owner, "interval", interval.uid]`; each Apply/Receive direct branch is an `interaction-branch` keyed by author, interaction UID and participant. Operations hold complete authored data with exact `source` paths.
- Array order controls source paths and execution order; node and relationship identities survive reordering.

### Occurrences

- Every edge is one authored occurrence. Parallel inputs, repeated Rules, repeated Outcomes, self relationships and chance-zero Outcomes stay separate.
- Edges reference reified operation records; full operation data keeps the entire set/roll/outcome hierarchy with exact source paths.
- Set and roll IDs on edges distinguish mutually exclusive sets from rolls that coexist in a selected set. Weights are authored weights and chance is the authored probability, including zero.
- Direct sequences have no fabricated roll identity, Chance or weight; direct rolls keep their implicit set at index 0 without an invented `sets` path segment.
- Missing gates produce no Condition edges. A line or operation with no relationships is still discoverable through its owner and the operation index.

### Selector expansion

- Item/Group/Any selectors expand against accepted Item definitions through `selectItemsFn`. Group and Any add no synthetic node: they contribute one concrete participant edge per selected definition, retaining the original selector and its source path (`groupUid` for Group, the selector itself for Any).
- Expanded edges include their concrete endpoints in occurrence identity, so members never overwrite each other. Operation, set, roll and Outcome counts do not multiply.
- Empty Groups are valid and contribute no edges. Membership facts never claim runtime presence, visibility or eligibility.
- Interaction participant roles keep the definition `owner` separate from actual `source` (dragged) and `target` (receiving). Apply author is source; Receive author is target; the opposite participant expands the selector.
- `selfItemUids` records statically known Self subjects independently of the author; unknown incoming subjects have no invented endpoint.
- Counter references target the global catalogue symbol, never multiplied by possible Self definitions; the graph never claims a participant currently owns a Counter.

### Edge kinds

[`GraphEdgeKindSchema`](../../@studio/src/graph/schema/GraphEdgeKindSchema.ts) is the closed vocabulary; the exhaustively typed `edgeKinds` record in `readGraphSchemaTextFn` owns each kind's direction and meaning.

- The Space mask changes geometry only; it creates no nodes or route facts. Canonical Space admission rejects placements on disabled cells.
- A structural path through an Inventory recipe shared by several owners can combine edges from different owners; it never identifies a shared live Inventory.

### Operation index

- The snapshot indexes operation membership once, including disabled and outputless operations, without copying configuration or expanding the participant/output Cartesian product.
- Output participation includes Move and Remove; production and flow outputs exclude both.
- Flow follows source-to-output adjacency inside one operation; audits classify the same records by structural presence.
- Structural alias edges remain inspectable but never create duplicate operation outputs.

### Projections

- Stored facts keep complete authored data for Studio details and selective hydration; discovery projects an explicit scalar whitelist and never embeds inputs, rules, outcome tables, interaction configuration or source paths.
- Item `ui` and `trigger` create no relationship or synthetic operation.

## Query execution

Client-facing query, flow, status, continuation and audit semantics are owned by `graph_schema_json` and the graph input schemas; only these execution invariants live here.

- The immutable snapshot is captured before traversal yields, so no other request or revision mixes facts into an in-flight answer; results are detached from cache state. `graph_batch` runs every subquery on one captured snapshot.
- Timeouts are cooperative inside traversal and page emission; snapshot compilation, adjacency lookup, fuzzy search and scalar filtering are outside them.
- Operation and node search reuse the canonical Studio fuzzy search; indexes are built lazily per snapshot and scope. Audits read the snapshot's item-role index, never loop over connection queries.
- Hydration admits only references from the pinned snapshot; content-bound admission prevents an identity from pointing at another operation after reorder or same-marker replacement.

## Studio and MCP consumers

- Studio runs graph work in a route-owned worker ([`createStudioGraphWorkerFx`](../../@studio/src/graph/fx/createStudioGraphWorkerFx.ts)); the first query lazily starts publication, sibling views share it, and cancelling one query never cancels the shared publication.
- Replacing the Project or closing its scope interrupts publication and suppresses late results.
- Studio keeps the rich `GraphResult` for relationship details, rendered as human-readable facts and links, never raw config paths.
- Studio Chain ([`ItemChainResult`](../../@studio/src/item-chain/ui/ItemChainResult.tsx), [`ItemChainPaths`](../../@studio/src/item-chain/ui/ItemChainPaths.tsx)) is a presentation of the consequence preset; it shows one shortest discovery route per destination, not exhaustive paths, and is not an MCP tool.
- MCP publishes against the same facts through the compact `GraphDiscoveryResult`; authored data leaves only through the `_json` hydration tools. Snapshot admission and freshness are owned by [authoring-mcp](authoring-mcp.md#graph-freshness).
- The same owners run in Node and in the Studio worker; worker tests protect surface equivalence, revision ownership and cancellation.

## Impact

Likely affected: Studio Connections and Chain, MCP graph tools and `graph_schema_json`, audit results, worker publication.

Explicit non-impact: runtime execution, Tick, placement, persistence, game-directory preparation, project mutations, gameplay admission and settlement.
