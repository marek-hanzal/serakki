import { formatMcpToolCallFn } from "~/authoring-mcp/fn/formatMcpToolCallFn";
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
import { match, P } from "ts-pattern";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { GraphDiscoveryQuerySchema } from "~/graph/schema/GraphDiscoveryQuerySchema";
import type { GraphDiscoveryResult } from "~/graph/type/GraphDiscoveryResult";
import { readGraphDiscoveryTextFn } from "~/authoring-mcp/fn/readGraphDiscoveryTextFn";
import { readGraphSchemaTextFn } from "~/authoring-mcp/fn/readGraphSchemaTextFn";

type GraphPage = Pick<GraphDiscoveryResult, "revision" | "snapshotId" | "nextCursor">;
type GraphPageQuery = Extract<
	GraphDiscoveryQuerySchema.Type,
	{
		kind: "audit" | "connections" | "operations";
	}
>;

const readGraphRestartResultFn = (query: GraphPageQuery, message: string): CallToolResult => {
	const { kind, cursor: _cursor, revision: _revision, snapshotId: _snapshotId, ...args } = query;
	const restart = {
		name: `graph_${kind}`,
		arguments: args,
	};
	return {
		isError: true,
		content: [
			{
				type: "text",
				text: `Studio operation failed: ${message}\nRestart: ${formatMcpToolCallFn(restart)}`,
			},
		],
		structuredContent: {
			code: "STALE_GRAPH_SNAPSHOT",
			restart,
		},
	};
};

const readGraphConnectionsCallFn = (
	nodeId: string,
	{ revision, snapshotId }: Pick<GraphPage, "revision" | "snapshotId">,
) => ({
	name: "graph_connections",
	arguments: {
		from: nodeId,
		revision,
		snapshotId,
	},
});

const readGraphCallsFn = (
	query: GraphDiscoveryQuerySchema.Type,
	{ revision, snapshotId, nextCursor }: GraphPage,
	operationId: string | undefined,
	nodeId?: string,
) => {
	const { kind, ...input } = query;
	const pins = {
		revision,
		snapshotId,
	};
	const continueName = match(kind)
		.with(P.union("audit", "connections", "operations"), (kind) => `graph_${kind}` as const)
		.otherwise(() => undefined);
	const continuation =
		nextCursor === undefined || continueName === undefined
			? undefined
			: {
					name: continueName,
					arguments: {
						...input,
						...pins,
						cursor: nextCursor,
					},
				};
	const read = match({
		kind,
		operationId,
		nodeId,
	})
		.with(
			{
				operationId: P.string,
			},
			({ operationId }) => ({
				name: "graph_operations_json",
				arguments: {
					...pins,
					operationIds: [
						operationId,
					],
				} satisfies GraphOperationReadSchema.Type,
			}),
		)
		.with(
			{
				kind: "search",
				nodeId: P.string,
			},
			({ nodeId }) => readGraphConnectionsCallFn(nodeId, pins),
		)
		.otherwise(() => undefined);
	return {
		...(read === undefined
			? {}
			: {
					read,
				}),
		...(continuation === undefined
			? {}
			: {
					continue: continuation,
				}),
	};
};

const readGraphResultFn = (query: GraphDiscoveryQuerySchema.Type, result: GraphDiscoveryResult) => {
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result,
		query,
	});
	const calls = readGraphCallsFn(
		query,
		result,
		result.aggregation === undefined ? result.operations[0]?.id : undefined,
		result.nodes[0]?.id,
	);
	const reads =
		query.kind === "search"
			? result.nodes.map(({ id }) => readGraphConnectionsCallFn(id, result))
			: undefined;
	if (reads === undefined && calls.read === undefined && calls.continue === undefined)
		return text;
	return {
		content: [
			{
				type: "text" as const,
				text: [
					text,
					...(calls.read === undefined
						? []
						: [
								`Read: ${formatMcpToolCallFn(calls.read)}`,
							]),
					...(calls.continue === undefined
						? []
						: [
								`Continue: ${formatMcpToolCallFn(calls.continue)}`,
							]),
				].join("\n"),
			},
		],
		structuredContent:
			reads === undefined
				? calls
				: {
						...calls,
						reads,
					},
	};
};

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
	const runGraphPageFn = (query: GraphPageQuery) =>
		runToolFn(
			readGraphFx().pipe(
				Effect.flatMap((snapshot) =>
					snapshot.discoveryFx(query).pipe(
						Effect.map((result) => readGraphResultFn(query, result)),
						Effect.catchIf(
							({ reason }) =>
								reason === "stale-revision" || reason === "stale-snapshot",
							({ reason, message }) =>
								Effect.succeed(
									readGraphRestartResultFn(query, `${reason}: ${message}`),
								),
						),
					),
				),
			),
		);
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
				"Audit authored Item facts, not gameplay or design correctness. Returns counts and exact evidence references; interrupted counts are lower bounds. Use structuredContent.continue when another page exists and structuredContent.restart on STALE_GRAPH_SNAPSHOT. Definitions: graph_schema_json pointer /semantics/audit.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphAuditQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphPageFn({
				...input,
				kind: "audit",
			}),
	);
	server.registerTool(
		"graph_search",
		{
			description:
				"Find titled graph node IDs by exact identity or Studio fuzzy search, including Item descriptions/aliases. Use structuredContent.reads for direct connections in result order.",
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
					Effect.map((result) => readGraphResultFn(query, result)),
				),
			);
		},
	);
	server.registerTool(
		"graph_connections",
		{
			description:
				"Read direct authored relationships and operation references. Use structuredContent.continue with the same filters and snapshot pins, or structuredContent.restart on STALE_GRAPH_SNAPSHOT.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphConnectionsQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphPageFn({
				...input,
				kind: "connections",
			}),
	);
	server.registerTool(
		"graph_operations",
		{
			description:
				"List, count or group authored operations without a root node. Use Read or structuredContent.read to load the first listed operation as JSON. Move output participation is not production; time filters use seconds. Interrupted counts are lower bounds. Use structuredContent.continue when another page exists and structuredContent.restart on STALE_GRAPH_SNAPSHOT.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphOperationsQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphPageFn({
				...input,
				kind: "operations",
			}),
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
					Effect.map((result) => readGraphResultFn(query, result)),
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
					Effect.map((result) => readGraphResultFn(query, result)),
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
					Effect.map((result) => readGraphResultFn(query, result)),
				),
			);
		},
	);
	server.registerTool(
		"graph_batch",
		{
			description:
				"Run 1–8 uniquely named focused queries on one snapshot. Each result has independent status, truncation, errors and reusable identities; stale batch pins reject all queries. structuredContent.queries carries available follow-up calls by query ID. Entry shape and semantics: graph_schema_json /semantics/inputs and /semantics/batch.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphBatchQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runToolFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.batchFx(input)),
					Effect.map((result) => {
						const text = readGraphDiscoveryTextFn({
							type: "batch",
							result,
							queries: input.queries,
						});
						const requests = new Map(
							input.queries.map(({ id, query }) => [
								id,
								query,
							]),
						);
						const queries = result.queries.flatMap((entry) => {
							if (entry.error !== undefined) return [];
							const parsed = GraphDiscoveryQuerySchema.safeParse(
								requests.get(entry.id),
							);
							if (!parsed.success) return [];
							const calls = readGraphCallsFn(
								parsed.data,
								{
									revision: result.revision,
									snapshotId: result.snapshotId,
									nextCursor: entry.nextCursor,
								},
								entry.aggregation === undefined ? entry.operationIds[0] : undefined,
								entry.nodeIds[0],
							);
							return calls.read === undefined && calls.continue === undefined
								? []
								: [
										{
											id: entry.id,
											...calls,
										},
									];
						});
						if (queries.length === 0) return text;
						const navigation = queries.flatMap(
							({ id, read, continue: continuation }) => {
								const label = escapeJsonLineSeparatorsFn(JSON.stringify(id));
								return [
									...(read === undefined
										? []
										: [
												`Read [${label}]: ${formatMcpToolCallFn(read)}`,
											]),
									...(continuation === undefined
										? []
										: [
												`Continue [${label}]: ${formatMcpToolCallFn(continuation)}`,
											]),
								];
							},
						);
						return {
							content: [
								{
									type: "text" as const,
									text: [
										text,
										...navigation,
									].join("\n"),
								},
							],
							structuredContent: {
								queries,
							},
						};
					}),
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
