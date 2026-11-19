import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { projectFn } from "./createProjectGraphFx.test/fixtures";
import { configFn, itemFn, lineFn, outputFn } from "../fn/compileGraphFactsFn.test/fixtures";
it("bounds node-owned operation results", async () => {
	const project = {
		...projectFn(
			[],
			[
				101,
			],
		),
		config: prepareGameConfigFn(
			configFn({
				101: itemFn(101, {
					title: "A",
					production: {
						lines: [
							lineFn(517, {
								title: "first-line",
								description: "first-line",
								outcome: outputFn(102),
							}),
							lineFn(527, {
								title: "second-line",
								description: "second-line",
								outcome: outputFn(103),
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				102: itemFn(102, {
					title: "B",
				}),
				103: itemFn(103, {
					title: "C",
				}),
			}),
		),
	};
	const graph = await Effect.runPromise(createProjectGraphFx());
	const capped = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "node",
					from: "item:101",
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
			101,
			102,
		],
		[
			101,
			102,
		],
		[
			102,
			103,
		],
	]);
	const graph = await Effect.runPromise(createProjectGraphFx());
	const query = {
		kind: "connections",
		from: "item:101",
		to: "item:102",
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
			101,
			"interactions",
			0,
		],
		[
			"items",
			101,
			"interactions",
			1,
		],
	]);
	expect(direct.edges.map((edge) => edge.source)).toEqual([
		[
			"items",
			101,
			"interactions",
			0,
			"selector",
			"itemUid",
		],
		[
			"items",
			101,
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
					from: "item:102",
					to: "item:101",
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
					from: "item:102",
					to: "item:101",
					direction: "in",
				}),
			),
		),
	);
	expect(inbound.edges).toEqual(direct.edges);
});
