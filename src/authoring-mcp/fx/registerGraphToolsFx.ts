import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { evaluate } from "@swaggerexpert/json-pointer";
import { z } from "zod";
import type { ProjectGraphSnapshot } from "~/graph/type/ProjectGraphSnapshot";
import { GraphAuditQuerySchema } from "~/graph/schema/GraphAuditQuerySchema";
import { GraphSearchQuerySchema } from "~/graph/schema/GraphSearchQuerySchema";
import { GraphConnectionsQuerySchema } from "~/graph/schema/GraphConnectionsQuerySchema";
import { GraphOperationsQuerySchema } from "~/graph/schema/GraphOperationsQuerySchema";
import { GraphPathQuerySchema } from "~/graph/schema/GraphPathQuerySchema";
import { GraphFlowQuerySchema } from "~/graph/schema/GraphFlowQuerySchema";
import { GraphTraverseQuerySchema } from "~/graph/schema/GraphTraverseQuerySchema";
import { GraphBatchQuerySchema } from "~/graph/schema/GraphBatchQuerySchema";
import { GraphOperationReadSchema } from "~/graph/schema/GraphOperationReadSchema";
import { readGraphDiscoveryTextFn } from "~/authoring-mcp/fn/readGraphDiscoveryTextFn";
import { readGraphSchemaTextFn } from "~/authoring-mcp/fn/readGraphSchemaTextFn";

/** MCP exposes compact discovery and selective hydration over one graph capability. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerGraphToolsFx = Effect.fn("registerGraphToolsFx")(function* ({
	server,
	readGraphFx,
	runToolFn,
}: {
	readonly server: McpServer;
	readonly readGraphFx: () => Effect.Effect<ProjectGraphSnapshot, unknown>;
	readonly runToolFn: (
		effect: Effect.Effect<string | CallToolResult, unknown>,
	) => Promise<CallToolResult>;
}) {
	server.registerTool(
		"graph_schema_json",
		{
			description:
				"Read graph contracts as JSON without an open project. Optional RFC 6901 pointer selects a value, e.g. /semantics/flow; omitted/empty reads all. Lookup never follows $ref. Fragments omit parent constraints: read /admission and the relevant full schema for admission.",
			inputSchema: yield* createCatalogInputSchemaFx(
				z
					.object({
						pointer: z
							.string()
							.optional()
							.describe(
								"RFC 6901 path, e.g. /semantics/flow or /querySchema. Omitted/empty reads all.",
							),
					})
					.strict()
					.meta({
						$id: "urn:serakki:schema:mcp:graph-schema-json-input",
						title: "Graph schema discovery input",
						description:
							"Read the full graph discovery document or one selected JSON value.",
					}),
			),
			annotations: StudioToolAnnotations.readOnly,
		},
		async ({ pointer }) =>
			runToolFn(
				Effect.try({
					try: () => {
						const document = readGraphSchemaTextFn();
						if (pointer === undefined || pointer === "") return document;
						return JSON.stringify(
							evaluate(JSON.parse(document), pointer, {
								trace: false,
							}),
						);
					},
					catch: (cause) => cause,
				}),
			),
	);
	server.registerTool(
		"graph_audit",
		{
			description:
				"Audit authored Item facts, not gameplay or design correctness. Returns counts and exact evidence references; interrupted counts are lower bounds. Continue with unchanged audit/mode/itemUids, cursor and returned revision/snapshotId. Definitions: graph_schema_json pointer /semantics/audit.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphAuditQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) => {
			const query = {
				...input,
				kind: "audit" as const,
			};
			return runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.discoveryFx(query)),
					Effect.map((result) =>
						readGraphDiscoveryTextFn({
							type: "single",
							result: result,
							query: query,
						}),
					),
				),
			);
		},
	);
	server.registerTool(
		"graph_search",
		{
			description:
				"Find titled graph node IDs by exact identity or Studio fuzzy search, including Item descriptions/aliases. Reuse returned IDs in focused graph tools.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphSearchQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) => {
			const query = {
				...input,
				kind: "search" as const,
			};
			return runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.discoveryFx(query)),
					Effect.map((result) =>
						readGraphDiscoveryTextFn({
							type: "single",
							result: result,
							query: query,
						}),
					),
				),
			);
		},
	);
	server.registerTool(
		"graph_connections",
		{
			description:
				"Read direct authored relationships and operation references. When another page exists, use Continue or structuredContent.continue with the same filters and snapshot pins.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphConnectionsQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) => {
			const query = {
				...input,
				kind: "connections" as const,
			};
			return runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.discoveryFx(query)),
					Effect.map((result) => {
						const text = readGraphDiscoveryTextFn({
							type: "single",
							result: result,
							query: query,
						});
						if (result.nextCursor === undefined) return text;
						const continuation = {
							name: "graph_connections",
							arguments: {
								...input,
								cursor: result.nextCursor,
								revision: result.revision,
								snapshotId: result.snapshotId,
							},
						};
						return {
							content: [
								{
									type: "text" as const,
									text: `${text}\nContinue: ${continuation.name}(${JSON.stringify(continuation.arguments)})`,
								},
							],
							structuredContent: {
								continue: continuation,
							},
						};
					}),
				),
			);
		},
	);
	server.registerTool(
		"graph_operations",
		{
			description:
				"List, count or group authored operations without a root node. Use Read or structuredContent.read to load the first listed operation as JSON. Move output participation is not production; time filters use seconds. Interrupted counts are lower bounds. Continue with unchanged filters/aggregate, cursor and returned revision/snapshotId.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphOperationsQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) => {
			const query = {
				...input,
				kind: "operations" as const,
			};
			return runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.discoveryFx(query)),
					Effect.map((result) => {
						const text = readGraphDiscoveryTextFn({
							type: "single",
							result: result,
							query: query,
						});
						const first = result.operations[0];
						if (result.aggregation !== undefined || first === undefined) return text;
						const read = {
							name: "graph_operations_json",
							arguments: {
								operationIds: [
									first.id,
								],
								revision: result.revision,
								snapshotId: result.snapshotId,
							} satisfies GraphOperationReadSchema.Type,
						};
						return {
							content: [
								{
									type: "text" as const,
									text: `${text}\nRead: ${read.name}(${JSON.stringify(read.arguments)})`,
								},
							],
							structuredContent: {
								read,
							},
						};
					}),
				),
			);
		},
	);
	server.registerTool(
		"graph_path",
		{
			description:
				"Find structural paths between exact nodes; shared-owner paths do not prove production or gameplay feasibility. Use graph_flow for directed operation paths. Truncated absence is unknown.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphPathQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) => {
			const query = {
				...input,
				kind: "path" as const,
			};
			return runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.discoveryFx(query)),
					Effect.map((result) =>
						readGraphDiscoveryTextFn({
							type: "single",
							result: result,
							query: query,
						}),
					),
				),
			);
		},
	);
	server.registerTool(
		"graph_flow",
		{
			description:
				"Find shortest-first directed paths through authored operations, with scoped rules and stochastic facts. Does not evaluate gameplay feasibility; disabled/zero-chance branches count. No continuation; truncated absence is unknown.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphFlowQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) => {
			const query = {
				...input,
				kind: "flow" as const,
			};
			return runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.discoveryFx(query)),
					Effect.map((result) =>
						readGraphDiscoveryTextFn({
							type: "single",
							result: result,
							query: query,
						}),
					),
				),
			);
		},
	);
	server.registerTool(
		"graph_traverse",
		{
			description:
				"Explore a structural neighborhood, not operation flow or gameplay feasibility. Depth above one requires explicit nonempty kinds. Prefer graph_connections for one hop.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphTraverseQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) => {
			const query = {
				...input,
				kind: "traverse" as const,
			};
			return runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.discoveryFx(query)),
					Effect.map((result) =>
						readGraphDiscoveryTextFn({
							type: "single",
							result: result,
							query: query,
						}),
					),
				),
			);
		},
	);
	server.registerTool(
		"graph_batch",
		{
			description:
				"Run 1–8 uniquely named focused queries on one snapshot. Each result has independent status, truncation, errors and reusable identities; stale batch pins reject all queries. Entry shape and semantics: graph_schema_json /semantics/inputs and /semantics/batch.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphBatchQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.batchFx(input)),
					Effect.map((result) =>
						readGraphDiscoveryTextFn({
							type: "batch",
							result: result,
							queries: input.queries,
						}),
					),
				),
			),
	);
	server.registerTool(
		"graph_operations_json",
		{
			description:
				"Hydrate 1–20 selected operations as canonical JSON. Pass opaque discovery references unchanged in operationIds with returned revision and snapshotId; stale pins fail.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphOperationReadSchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.readOperationsFx(input)),
					Effect.map((result) => JSON.stringify(result)),
				),
			),
	);
}, Effect.uninterruptible);
