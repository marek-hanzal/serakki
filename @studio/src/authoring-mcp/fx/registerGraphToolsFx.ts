import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect, Result } from "effect";
import { readJsonPointerFn } from "~studio/authoring-mcp/fn/readJsonPointerFn";
import { z } from "zod";
import { GraphQueryError } from "~studio/graph/error/GraphQueryError";
import type { ProjectGraphSnapshot } from "~studio/graph/type/ProjectGraphSnapshot";
import { GraphAuditQuerySchema } from "~studio/graph/schema/GraphAuditQuerySchema";
import { GraphSearchQuerySchema } from "~studio/graph/schema/GraphSearchQuerySchema";
import { GraphConnectionsQuerySchema } from "~studio/graph/schema/GraphConnectionsQuerySchema";
import { GraphOperationsQuerySchema } from "~studio/graph/schema/GraphOperationsQuerySchema";
import { GraphPathQuerySchema } from "~studio/graph/schema/GraphPathQuerySchema";
import { GraphFlowQuerySchema } from "~studio/graph/schema/GraphFlowQuerySchema";
import { GraphTraverseQuerySchema } from "~studio/graph/schema/GraphTraverseQuerySchema";
import { GraphBatchQuerySchema } from "~studio/graph/schema/GraphBatchQuerySchema";
import { GraphOperationReadSchema } from "~studio/graph/schema/GraphOperationReadSchema";
import { match, P } from "ts-pattern";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { GraphDiscoveryQuerySchema } from "~studio/graph/schema/GraphDiscoveryQuerySchema";
import type { GraphBatchResult } from "~studio/graph/type/GraphBatchResult";
import type { GraphDiscoveryNode } from "~studio/graph/type/GraphDiscoveryNode";
import type { GraphDiscoveryOperation } from "~studio/graph/type/GraphDiscoveryOperation";
import type { GraphDiscoveryResult } from "~studio/graph/type/GraphDiscoveryResult";
import type { GraphAuditResult } from "~studio/graph/type/GraphAuditResult";
import { readGraphDiscoveryTextFn } from "~studio/authoring-mcp/fn/readGraphDiscoveryTextFn";
import { readGraphSchemaTextFn } from "~studio/authoring-mcp/fn/readGraphSchemaTextFn";
import type { McpToolCall } from "~studio/authoring-mcp/type/McpToolCall";

type GraphPage = Pick<GraphDiscoveryResult, "revision" | "snapshotId" | "nextCursor">;
const staleGraphSnapshotCode = "STALE_GRAPH_SNAPSHOT";
const graphCursorExpiredCode = "GRAPH_CURSOR_EXPIRED";
const graphNodeNotFoundCode = "GRAPH_NODE_NOT_FOUND";

const readGraphRecoveryCodeFn = (reason: string | undefined) =>
	match(reason)
		.with(P.union("stale-revision", "stale-snapshot"), () => staleGraphSnapshotCode)
		.with("expired-cursor", () => graphCursorExpiredCode)
		.otherwise(() => undefined);

type GraphRecoveryCode = NonNullable<ReturnType<typeof readGraphRecoveryCodeFn>>;

const readGraphRestartArgumentsFn = (
	{ cursor: _cursor, ...args }: Record<string, unknown>,
	code: GraphRecoveryCode,
) => {
	if (code === graphCursorExpiredCode) return args;
	const { revision: _revision, snapshotId: _snapshotId, ...filters } = args;
	return filters;
};

const readGraphDiscoveryRestartFn = (
	{ kind, ...input }: GraphDiscoveryQuerySchema.Type,
	code: GraphRecoveryCode,
	{ revision, snapshotId }: Pick<GraphPage, "revision" | "snapshotId">,
): McpToolCall => {
	const args = readGraphRestartArgumentsFn(input, code);
	return {
		name: `graph_${kind}`,
		arguments:
			code === graphCursorExpiredCode
				? {
						...args,
						revision,
						snapshotId,
					}
				: args,
	};
};

const readGraphBatchRestartFn = (input: GraphBatchQuerySchema.Type): McpToolCall => ({
	name: "graph_batch",
	arguments: {
		queries: input.queries.map(({ id, query }) => ({
			id,
			query: GraphDiscoveryQuerySchema.safeParse(query).success
				? readGraphRestartArgumentsFn(query, staleGraphSnapshotCode)
				: query,
		})),
	},
});

const readGraphRecoveryResultFn = (
	{ reason, message }: GraphQueryError,
	code: GraphRecoveryCode,
	restart?: McpToolCall,
): CallToolResult => {
	const recovery =
		restart === undefined
			? "Run graph discovery again to obtain current operation IDs, revision and snapshot ID."
			: `Restart: ${formatMcpToolCallFn(restart)}`;
	return {
		isError: true,
		content: [
			{
				type: "text",
				text: `Studio operation failed: ${reason}: ${message}\n${recovery}`,
			},
		],
		structuredContent:
			restart === undefined
				? {
						code,
					}
				: {
						code,
						restart,
					},
	};
};

const readGraphMissingNodeNavigationFn = (
	missingNodeIds: readonly string[],
	{ revision, snapshotId }: Pick<GraphPage, "revision" | "snapshotId">,
) => ({
	code: graphNodeNotFoundCode,
	missingNodeIds,
	reads: missingNodeIds.flatMap((nodeId): McpToolCall[] => {
		const separator = nodeId.indexOf(":");
		const kind = GraphSearchQuerySchema.shape.nodeKinds
			.unwrap()
			.element.safeParse(nodeId.slice(0, Math.max(0, separator)));
		const identity = kind.success ? nodeId.slice(separator + 1).trim() : "";
		const query = (identity || nodeId.trim())
			.slice(0, GraphSearchQuerySchema.shape.query.maxLength ?? undefined)
			.trim();
		return query.length === 0
			? []
			: [
					{
						name: "graph_search",
						arguments: {
							query,
							...(kind.success
								? {
										nodeKinds: [
											kind.data,
										],
									}
								: {}),
							limit: 3,
							revision,
							snapshotId,
						},
					},
				];
	}),
});

const readGraphMissingNodeResultFn = (
	message: string,
	navigation: ReturnType<typeof readGraphMissingNodeNavigationFn>,
): CallToolResult => ({
	isError: true,
	content: [
		{
			type: "text",
			text: [
				`Studio operation failed: missing-node: ${message}`,
				...navigation.reads.map((read) => `Search: ${formatMcpToolCallFn(read)}`),
			].join("\n"),
		},
	],
	structuredContent: navigation,
});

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

const readGraphOperationCallFn = (
	operationId: string,
	pins: Pick<GraphPage, "revision" | "snapshotId">,
) => ({
	name: "graph_operations_json",
	arguments: {
		...pins,
		operationIds: [
			operationId,
		],
	} satisfies GraphOperationReadSchema.Type,
});

const readGraphCallsFn = (
	query: GraphDiscoveryQuerySchema.Type,
	{ revision, snapshotId, nextCursor }: GraphPage,
	operations: readonly GraphDiscoveryOperation[],
	nodes: readonly GraphDiscoveryNode[],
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
	const matches = match(query)
		.with(
			{
				kind: "search",
			},
			() =>
				nodes.map(({ id, title, kind, missing }) => ({
					id,
					title,
					kind,
					missing: missing === true,
				})),
		)
		.with(
			{
				kind: "operations",
				aggregate: P.optional(undefined),
			},
			() =>
				operations.map((operation) => ({
					id: operation.id,
					title: operation.title,
					kind: operation.kind,
					owner: operation.owner,
					...match(operation)
						.with(
							{
								kind: "line",
							},
							({ lineUid }) => ({
								lineUid,
							}),
						)
						.otherwise(() => ({})),
				})),
		)
		.otherwise(() => undefined);
	const reads = matches?.map(({ id }) =>
		kind === "search"
			? readGraphConnectionsCallFn(id, pins)
			: readGraphOperationCallFn(id, pins),
	);
	const firstOperation = operations[0];
	const read =
		reads?.[0] ??
		(firstOperation === undefined
			? undefined
			: readGraphOperationCallFn(firstOperation.id, pins));
	return {
		...(read === undefined
			? {}
			: {
					read,
				}),
		...(matches === undefined
			? {}
			: {
					matches,
					reads,
				}),
		...(continuation === undefined
			? {}
			: {
					continue: continuation,
				}),
	};
};

const readGraphSummaryFn = ({
	aggregation,
	audit,
}: Pick<GraphDiscoveryResult, "aggregation" | "audit">) => {
	const total = aggregation ?? audit;
	return total === undefined
		? {}
		: {
				count: total.count,
				complete: total.complete,
				...match(aggregation)
					.with(
						{
							mode: "group",
						},
						({ by, groups }) => ({
							by,
							groups,
						}),
					)
					.otherwise(() => ({})),
			};
};

const readGraphAuditMatchesFn = (
	query: GraphDiscoveryQuerySchema.Type,
	{ audit }: Pick<GraphDiscoveryResult, "audit">,
): Partial<Pick<GraphAuditResult, "matches">> =>
	match({
		query,
		audit,
	})
		.with(
			{
				query: {
					kind: "audit",
					mode: "list",
				},
				audit: P.not(undefined),
			},
			({ audit }) => ({
				matches: audit.matches,
			}),
		)
		.otherwise(() => ({}));

type GraphBatchEntry = Pick<
	GraphBatchResult["queries"][number],
	"id" | "status" | "truncated" | "reasons" | "error"
> &
	ReturnType<typeof readGraphSummaryFn> &
	Omit<ReturnType<typeof readGraphCallsFn>, "reads" | "matches"> & {
		readonly code?: GraphRecoveryCode | typeof graphNodeNotFoundCode;
		readonly missingNodeIds?: readonly string[];
		readonly reads?: readonly McpToolCall[];
		readonly matches?:
			| ReturnType<typeof readGraphCallsFn>["matches"]
			| ReturnType<typeof readGraphAuditMatchesFn>["matches"];
		readonly restart?: McpToolCall;
	};

const readGraphSnapshotIdentityFn = ({
	projectId,
	revision,
	snapshotId,
}: Pick<GraphDiscoveryResult, "projectId" | "revision" | "snapshotId">) => ({
	projectId,
	revision,
	snapshotId,
});

const readGraphResultFn = (query: GraphDiscoveryQuerySchema.Type, result: GraphDiscoveryResult) => {
	const text = readGraphDiscoveryTextFn({
		type: "single",
		result,
		query,
	});
	const calls = readGraphCallsFn(
		query,
		result,
		result.aggregation === undefined ? result.operations : [],
		result.nodes,
	);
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
		structuredContent: {
			...readGraphSnapshotIdentityFn(result),
			...readGraphSummaryFn(result),
			...readGraphAuditMatchesFn(query, result),
			...calls,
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
	const runGraphFn = (
		effect: Effect.Effect<string | CallToolResult, unknown>,
		readRestartFn?: (code: GraphRecoveryCode) => McpToolCall,
	) =>
		runToolFn(
			effect.pipe(
				Effect.catch((cause) => {
					if (!(cause instanceof GraphQueryError)) return Effect.fail(cause);
					const code = readGraphRecoveryCodeFn(cause.reason);
					return code === undefined
						? Effect.fail(cause)
						: Effect.succeed(
								readGraphRecoveryResultFn(cause, code, readRestartFn?.(code)),
							);
				}),
			),
		);
	const runGraphDiscoveryFn = (query: GraphDiscoveryQuerySchema.Type) =>
		runToolFn(
			readGraphFx().pipe(
				Effect.flatMap((snapshot) =>
					snapshot.discoveryFx(query).pipe(
						Effect.map((result) => readGraphResultFn(query, result)),
						Effect.catch((cause) =>
							match(cause)
								.with(
									{
										missingNodeIds: P.select(P.not(undefined)),
									},
									(missingNodeIds) =>
										Effect.succeed(
											readGraphMissingNodeResultFn(
												cause.message,
												readGraphMissingNodeNavigationFn(
													missingNodeIds,
													snapshot,
												),
											),
										),
								)
								.otherwise((cause) => {
									const code = readGraphRecoveryCodeFn(cause.reason);
									return code === undefined
										? Effect.fail(cause)
										: Effect.succeed(
												readGraphRecoveryResultFn(
													cause,
													code,
													readGraphDiscoveryRestartFn(
														query,
														code,
														snapshot,
													),
												),
											);
								}),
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
						const selection = readJsonPointerFn(JSON.parse(document), pointer);
						if (Result.isFailure(selection)) throw new Error(selection.failure);
						return JSON.stringify(selection.success.value);
					},
					catch: (cause) => cause,
				}),
			),
	);
	server.registerTool(
		"graph_audit",
		{
			description:
				"Audit authored Item facts, not gameplay or design correctness. Returns count and complete in structuredContent. List results include matches with exact evidence references. If complete is false, count is a lower bound. Use structuredContent.continue when another page exists and structuredContent.restart on STALE_GRAPH_SNAPSHOT or GRAPH_CURSOR_EXPIRED. Definitions: graph_schema_json pointer /semantics/audit.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphAuditQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphDiscoveryFn({
				...input,
				kind: "audit",
			}),
	);
	server.registerTool(
		"graph_search",
		{
			description:
				"Find titled graph node IDs by exact identity or Studio fuzzy search, including Item descriptions/aliases. Choose a candidate from structuredContent.matches and call the same-index entry in reads. Use structuredContent.restart on STALE_GRAPH_SNAPSHOT.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphSearchQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphDiscoveryFn({
				...input,
				kind: "search",
			}),
	);
	server.registerTool(
		"graph_connections",
		{
			description:
				"Read direct authored relationships and operation references. Use structuredContent.continue with the same filters and snapshot pins, or structuredContent.restart on STALE_GRAPH_SNAPSHOT or GRAPH_CURSOR_EXPIRED.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphConnectionsQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphDiscoveryFn({
				...input,
				kind: "connections",
			}),
	);
	server.registerTool(
		"graph_operations",
		{
			description:
				"List, count or group authored operations without a root node. Use structuredContent.matches and same-index structuredContent.reads to load any listed operation as JSON. Read and structuredContent.read select the first. Move output participation is not production; time filters use seconds. Aggregations expose structuredContent.count and complete. Grouped results also expose by and groups in display order. If complete is false, count is a lower bound. Use structuredContent.continue when another page exists and structuredContent.restart on STALE_GRAPH_SNAPSHOT or GRAPH_CURSOR_EXPIRED.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphOperationsQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphDiscoveryFn({
				...input,
				kind: "operations",
			}),
	);
	server.registerTool(
		"graph_path",
		{
			description:
				"Find structural paths between exact nodes; shared-owner paths do not prove production or gameplay feasibility. Use graph_flow for directed operation paths. Truncated absence is unknown. Use structuredContent.restart on STALE_GRAPH_SNAPSHOT.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphPathQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphDiscoveryFn({
				...input,
				kind: "path",
			}),
	);
	server.registerTool(
		"graph_flow",
		{
			description:
				"Find shortest-first directed paths through authored operations, with scoped rules and stochastic facts. Does not evaluate gameplay feasibility; disabled/zero-chance branches count. No continuation; truncated absence is unknown. Use structuredContent.restart on STALE_GRAPH_SNAPSHOT.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphFlowQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphDiscoveryFn({
				...input,
				kind: "flow",
			}),
	);
	server.registerTool(
		"graph_traverse",
		{
			description:
				"Explore a structural neighborhood, not operation flow or gameplay feasibility. Depth above one requires explicit nonempty kinds. Prefer graph_connections for one hop. Use structuredContent.restart on STALE_GRAPH_SNAPSHOT.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphTraverseQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphDiscoveryFn({
				...input,
				kind: "traverse",
			}),
	);
	server.registerTool(
		"graph_batch",
		{
			description:
				"Run 1–8 uniquely named focused queries on one snapshot. Each result has independent status, truncation, errors and reusable identities; stale batch pins reject all queries with STALE_GRAPH_SNAPSHOT and structuredContent.restart. structuredContent.queries returns each query in input order with status, truncated, reasons, any error and available follow-up calls. Entry shape and semantics: graph_schema_json /semantics/inputs and /semantics/batch.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphBatchQuerySchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphFn(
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
						const nodesById = new Map(
							result.nodes.map((node) => [
								node.id,
								node,
							]),
						);
						const operationsById = new Map(
							result.operations.map((operation) => [
								operation.id,
								operation,
							]),
						);
						const queries = result.queries.map<GraphBatchEntry>((entry) => {
							const { id, status, truncated, reasons, error } = entry;
							const summary = {
								id,
								status,
								truncated,
								reasons,
								...readGraphSummaryFn(entry),
								...(error === undefined
									? {}
									: {
											error,
										}),
							};
							const parsed = GraphDiscoveryQuerySchema.safeParse(
								requests.get(entry.id),
							);
							if (!parsed.success) return summary;
							return match({
								error,
								code: readGraphRecoveryCodeFn(error?.reason),
							})
								.with(
									{
										error: {
											missingNodeIds: P.select(P.nonNullable),
										},
									},
									(missingNodeIds) => ({
										...summary,
										...readGraphMissingNodeNavigationFn(missingNodeIds, result),
									}),
								)
								.with(
									{
										code: P.select(P.nonNullable),
									},
									(code) => ({
										...summary,
										code,
										restart: readGraphDiscoveryRestartFn(
											parsed.data,
											code,
											result,
										),
									}),
								)
								.with(
									{
										error: undefined,
									},
									() => ({
										...summary,
										...readGraphAuditMatchesFn(parsed.data, entry),
										...readGraphCallsFn(
											parsed.data,
											{
												revision: result.revision,
												snapshotId: result.snapshotId,
												nextCursor: entry.nextCursor,
											},
											entry.aggregation === undefined
												? entry.operationIds.flatMap(
														(id) => operationsById.get(id) ?? [],
													)
												: [],
											parsed.data.kind === "search"
												? entry.nodeIds.flatMap(
														(id) => nodesById.get(id) ?? [],
													)
												: [],
										),
									}),
								)
								.otherwise(() => summary);
						});
						const navigation = queries.flatMap(
							({
								id,
								read,
								continue: continuation,
								restart,
								missingNodeIds,
								reads,
							}) => {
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
									...(restart === undefined
										? []
										: [
												`Restart [${label}]: ${formatMcpToolCallFn(restart)}`,
											]),
									...(missingNodeIds === undefined
										? []
										: (reads ?? []).map(
												(call) =>
													`Search [${label}]: ${formatMcpToolCallFn(call)}`,
											)),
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
								...readGraphSnapshotIdentityFn(result),
								queries,
							},
						};
					}),
				),
				() => readGraphBatchRestartFn(input),
			),
	);
	server.registerTool(
		"graph_operations_json",
		{
			description:
				"Hydrate 1–20 selected operations as canonical JSON. Pass opaque discovery references unchanged in operationIds with returned revision and snapshotId. On STALE_GRAPH_SNAPSHOT, repeat discovery to obtain current operation references and pins.",
			inputSchema: yield* createCatalogInputSchemaFx(GraphOperationReadSchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async (input) =>
			runGraphFn(
				readGraphFx().pipe(
					Effect.flatMap((snapshot) => snapshot.readOperationsFx(input)),
					Effect.map((result) => ({
						content: [
							{
								type: "text" as const,
								text: JSON.stringify(result),
							},
						],
						structuredContent: readGraphSnapshotIdentityFn(result),
					})),
				),
			),
	);
}, Effect.uninterruptible);
