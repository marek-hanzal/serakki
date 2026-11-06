import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { projectFn } from "./createProjectGraphFx.test/fixtures";
import { configFn, itemFn, lineFn, outputFn } from "../fn/compileGraphFactsFn.test/fixtures";
it("bounds node-owned operation results", async () => {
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
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("first-line", {
								outcome: outputFn("B"),
							}),
							lineFn("second-line", {
								outcome: outputFn("C"),
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: {
								base: 0,
							},
							ui: "default",
						})),
					},
				}),
				B: itemFn("B"),
				C: itemFn("C"),
			}),
		),
	};
	const graph = await Effect.runPromise(createProjectGraphFx());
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
			"interactions",
			0,
		],
		[
			"items",
			"A",
			"interactions",
			1,
		],
	]);
	expect(direct.edges.map((edge) => edge.source)).toEqual([
		[
			"items",
			"A",
			"interactions",
			0,
			"selector",
			"itemUid",
		],
		[
			"items",
			"A",
			"interactions",
			1,
			"selector",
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
