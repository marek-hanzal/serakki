import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { projectFn } from "./createProjectGraphFx.test/fixtures";
import { configFn, itemFn, lineFn, outputFn } from "../fn/compileGraphFactsFn.test/fixtures";
it("keeps distinct line UIDs in separate operations and bounds node-owned operation results", async () => {
	const project = {
		...projectFn(
			[],
			[
				"A",
			],
		),
		config: prepareGameConfigFn(
			configFn({
				A: itemFn("A", {
					lines: [
						lineFn("first-line", {
							outcome: outputFn("B"),
						}),
						lineFn("second-line", {
							outcome: outputFn("C"),
						}),
					],
				}),
				B: itemFn("B"),
				C: itemFn("C"),
			}),
		),
	};
	const graph = await Effect.runPromise(createProjectGraphFx());
	const result = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "connections",
					from: "item:A",
				}),
			),
		),
	);
	expect(result.edges).toHaveLength(2);
	expect(new Set(result.edges.map((edge) => edge.id)).size).toBe(2);
	expect(new Set(result.edges.map((edge) => edge.operationId)).size).toBe(2);
	expect(new Set(result.edges.map((edge) => edge.annotations.setId)).size).toBe(2);
	expect(new Set(result.edges.map((edge) => edge.annotations.rollId)).size).toBe(2);
	expect(result.operations.map((operation) => operation.source)).toEqual([
		[
			"items",
			"A",
			"lines",
			0,
		],
		[
			"items",
			"A",
			"lines",
			1,
		],
	]);
	const capped = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "node",
					from: "item:A",
					limit: 1,
				}),
			),
		),
	);
	expect(capped.operations).toHaveLength(1);
	expect(capped.truncated).toBe(true);
});
it("explains distinct directed occurrences and reverse traversal without inventing reverse edges", async () => {
	const project = projectFn([
		[
			"A",
			"B",
		],
		[
			"A",
			"B",
		],
		[
			"B",
			"C",
		],
	]);
	const graph = await Effect.runPromise(createProjectGraphFx());
	const query = {
		kind: "connections",
		from: "item:A",
		to: "item:B",
	};
	const direct = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.queryFx(query))),
	);
	expect(direct.edges).toHaveLength(2);
	expect(direct.operations.map((op) => op.source)).toEqual([
		[
			"items",
			"A",
			"merge",
			0,
		],
		[
			"items",
			"A",
			"merge",
			1,
		],
	]);
	expect(direct.edges.map((edge) => edge.source)).toEqual([
		[
			"items",
			"A",
			"merge",
			0,
			"target",
			"itemUid",
		],
		[
			"items",
			"A",
			"merge",
			1,
			"target",
			"itemUid",
		],
	]);
	const reverse = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					...query,
					from: "item:B",
					to: "item:A",
				}),
			),
		),
	);
	expect(reverse.status).toBe("no");
	const inbound = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					...query,
					from: "item:B",
					to: "item:A",
					direction: "in",
				}),
			),
		),
	);
	expect(inbound.edges).toEqual(direct.edges);
});
