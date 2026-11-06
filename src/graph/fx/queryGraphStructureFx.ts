import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { Clock, Effect } from "effect";
import { match, P } from "ts-pattern";
import { GraphQueryError } from "~/graph/error/GraphQueryError";
import type { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import type { GraphFacts } from "~/graph/type/GraphFacts";
import type { GraphNode } from "~/graph/type/GraphNode";
import type { GraphResult } from "~/graph/type/GraphResult";

interface StructurePath {
	readonly nodes: string[];
	readonly edges: string[];
}

const readStructureResultFn = ({
	facts,
	projectId,
	revision,
	query,
	selected,
	nodeIds,
	paths,
	found,
	reasons,
	expansions,
}: {
	readonly facts: GraphFacts;
	readonly projectId: string;
	readonly revision: number;
	readonly query: GraphQuerySchema.Type;
	readonly selected: ReadonlySet<number>;
	readonly nodeIds: ReadonlySet<string>;
	readonly paths: readonly StructurePath[];
	readonly found: boolean;
	readonly reasons: ReadonlySet<GraphResult["reasons"][number]>;
	readonly expansions: number;
}): GraphResult => {
	const selectedEdges = new Set(selected);
	const selectedNodes = new Set(nodeIds);
	const resultReasons = new Set(reasons);
	if (query.kind === "path") {
		const edgeIds = new Set(paths.flatMap((path) => path.edges));
		for (const [index, edge] of facts.edges.entries())
			if (edgeIds.has(edge.id)) selectedEdges.add(index);
		for (const path of paths) for (const node of path.nodes) selectedNodes.add(node);
	}
	const edges = [
		...selectedEdges,
	]
		.sort((a, b) => a - b)
		.map((index) => facts.edges[index]);
	const operationIds = new Set(edges.map((edge) => edge.operationId));
	const operations =
		query.detail === "summary"
			? []
			: facts.operations.filter(
					(operation) =>
						operationIds.has(operation.id) ||
						(query.kind === "node" && operation.owner === query.from),
				);
	if (query.kind === "node" && operations.length > query.limit) resultReasons.add("limit");
	const compactPath = query.kind === "path" && query.detail === "summary";
	const result: GraphResult = {
		projectId,
		revision,
		status: match([
			found,
			resultReasons.size > 0,
		])
			.with(
				[
					true,
					P._,
				],
				() => "yes" as const,
			)
			.with(
				[
					false,
					true,
				],
				() => "unknown" as const,
			)
			.otherwise(() => "no" as const),
		truncated: resultReasons.size > 0,
		reasons: [
			...resultReasons,
		].sort(),
		expansions,
		nodes: compactPath ? [] : facts.nodes.filter((node) => selectedNodes.has(node.id)),
		edges: compactPath ? [] : edges,
		operations: query.kind === "node" ? operations.slice(0, query.limit) : operations,
		paths: query.detail === "summary" ? [] : paths,
	};
	return structuredClone(result);
};

const readAdjacentFn = (
	facts: GraphFacts,
	query: GraphQuerySchema.Type,
	adjacentFn: queryGraphStructureFx.Props["adjacentFn"],
	current: string,
) =>
	[
		...adjacentFn(current),
	]
		.filter(
			([index]) => query.kinds === undefined || query.kinds.includes(facts.edges[index].kind),
		)
		.sort(([a], [b]) => a - b);

const advanceExpansionFx = Effect.fn("queryGraphStructureFx.advanceExpansionFx")(function* (
	started: number,
	expansions: number,
	query: GraphQuerySchema.Type,
): Effect.fn.Return<{
	readonly expansions: number;
	readonly reason?: "expansions" | "timeout";
}> {
	if (expansions >= query.maxExpansions)
		return {
			expansions,
			reason: "expansions",
		};
	const attempted = expansions + 1;
	if (attempted % 64 === 1) {
		yield* Effect.yieldNow;
		if ((yield* Clock.currentTimeMillis) - started >= query.timeoutMs)
			return {
				expansions: attempted,
				reason: "timeout",
			};
	}
	return {
		expansions: attempted,
	};
});

const searchStructureFx = Effect.fn("queryGraphStructureFx.searchStructureFx")(function* (
	facts: GraphFacts,
	query: GraphQuerySchema.Type,
	adjacentFn: queryGraphStructureFx.Props["adjacentFn"],
	started: number,
): Effect.fn.Return<StructureSearchResult> {
	const initial: StructurePath = {
		nodes: [
			query.from,
		],
		edges: [],
	};
	const foundInitially =
		query.kind === "node" || (query.kind === "path" && query.from === query.to);
	const pending: StructurePath[] = foundInitially
		? []
		: [
				initial,
			];
	const paths: StructurePath[] =
		query.kind === "path" && foundInitially
			? [
					initial,
				]
			: [];
	const selected = new Set<number>();
	const nodeIds = new Set([
		query.from,
	]);
	const visited = new Set([
		query.from,
	]);
	const reasons = new Set<GraphResult["reasons"][number]>();
	const adjacency =
		query.kind === "path" ? new Map<string, ReturnType<typeof readAdjacentFn>>() : undefined;
	let found = foundInitially;
	let expansions = 0;
	search: for (let cursor = 0; cursor < pending.length; cursor++) {
		const path = pending[cursor];
		const current = path.nodes[path.nodes.length - 1];
		let adjacent = adjacency?.get(current);
		if (adjacent === undefined) {
			adjacent = readAdjacentFn(facts, query, adjacentFn, current);
			adjacency?.set(current, adjacent);
		}
		for (const [index, next] of adjacent) {
			const budget = yield* advanceExpansionFx(started, expansions, query);
			expansions = budget.expansions;
			if (budget.reason !== undefined) {
				reasons.add(budget.reason);
				break search;
			}
			const stop = match(query.kind)
				.with("path", () => {
					if (path.edges.length >= query.maxDepth) {
						if (!path.nodes.includes(next)) reasons.add("depth");
						return false;
					}
					const nextPath: StructurePath = {
						nodes: [
							...path.nodes,
							next,
						],
						edges: [
							...path.edges,
							facts.edges[index].id,
						],
					};
					if (next === query.to) {
						found = true;
						if (paths.length >= query.limit) {
							reasons.add("limit");
							return true;
						}
						paths.push(nextPath);
						if (query.detail === "summary") return true;
					}
					if (!path.nodes.includes(next) && next !== query.to) pending.push(nextPath);
					return false;
				})
				.otherwise(() => {
					if (query.kind === "connections" && query.to !== undefined && next !== query.to)
						return false;
					if (path.edges.length >= query.maxDepth) {
						if (!selected.has(index)) reasons.add("depth");
						return false;
					}
					if (!selected.has(index) && selected.size >= query.limit) {
						reasons.add("limit");
						return true;
					}
					selected.add(index);
					nodeIds.add(next);
					found = true;
					if (query.kind === "traverse" && !visited.has(next)) {
						visited.add(next);
						const nextPath: StructurePath = {
							nodes: [
								...path.nodes,
								next,
							],
							edges: [
								...path.edges,
								facts.edges[index].id,
							],
						};
						pending.push(nextPath);
						paths.push(nextPath);
					}
					return false;
				});
			if (stop) break search;
		}
		if (query.kind === "connections") break;
	}
	return {
		paths,
		selected,
		nodeIds,
		found,
		reasons,
		expansions,
	};
});

interface StructureSearchResult {
	readonly paths: readonly StructurePath[];
	readonly selected: ReadonlySet<number>;
	readonly nodeIds: ReadonlySet<string>;
	readonly found: boolean;
	readonly reasons: ReadonlySet<GraphResult["reasons"][number]>;
	readonly expansions: number;
}

/** Bounded structural traversal over authored edge occurrences, independent of session state. */
export const queryGraphStructureFx = Effect.fn("queryGraphStructureFx")(function* ({
	facts,
	nodes,
	projectId,
	revision,
	query,
	adjacentFn,
}: queryGraphStructureFx.Props): Effect.fn.Return<GraphResult, GraphQueryError> {
	for (const nodeId of [
		query.from,
		query.to,
	]) {
		if (nodeId !== undefined && !nodes.has(nodeId))
			return yield* Effect.fail(
				new GraphQueryError({
					reason: "missing-node",
					message: `Unknown graph node ${readSingleLineValueFn(nodeId)}.`,
					missingNodeIds: [
						nodeId,
					],
				}),
			);
	}
	const started = yield* Clock.currentTimeMillis;
	const search = yield* searchStructureFx(facts, query, adjacentFn, started);
	return readStructureResultFn({
		facts,
		projectId,
		revision,
		query,
		...search,
	});
});
export namespace queryGraphStructureFx {
	export interface Props {
		readonly facts: GraphFacts;
		readonly nodes: ReadonlyMap<string, GraphNode>;
		readonly projectId: string;
		readonly revision: number;
		readonly query: GraphQuerySchema.Type;
		readonly adjacentFn: (nodeId: string) => readonly (readonly [
			number,
			string,
		])[];
	}
}
