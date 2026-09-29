import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import {
	configFn,
	itemFn,
	lineFn,
	outputFn,
	queryFn,
} from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("exposes fractional authored seconds without evaluating timing rules or leaking cached records", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(
			configFn({
				A: itemFn("A", {
					lifetime: {
						rules: [],
						durationMs: 1250,
						enable: false,
					},
					interval: {
						intervalMs: 250,
					},
					lines: [
						lineFn("line", {
							runtimeMs: 1500,
							enable: false,
							outcome: outputFn("B"),
							rules: [
								{
									type: "runtime:adjust",
									adjustMs: -250,
									when: [
										{
											type: "exists",
											query: queryFn("B"),
										},
									],
								},
							],
						}),
						lineFn("instant"),
					],
				}),
				B: itemFn("B", {
					lifetime: {
						enable: true,
						rules: [],
						durationMs: 500,
					},
				}),
				C: itemFn("C"),
			}),
		),
	};
	const query = {
		kind: "operations",
		owner: "item:A",
	};
	const result = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(query))),
	);
	expect(
		result.operations.find((op) => op.kind === "line" && op.lineUid === "line"),
	).toMatchObject({
		runtimeSeconds: 1.5,
	});
	expect(
		result.operations.find((op) => op.kind === "line" && op.lineUid === "instant"),
	).toMatchObject({
		runtimeSeconds: 0,
	});
	expect(result.operations.find((op) => op.kind === "lifetime")).toMatchObject({
		durationSeconds: 1.25,
		enable: false,
	});
	expect(result.operations.find((op) => op.kind === "interval")).toMatchObject({
		intervalSeconds: 0.25,
	});
	expect(result.nodes.find((node) => node.id === "item:A")).toMatchObject({
		intervalSeconds: 0.25,
		lifetimeSeconds: 1.25,
	});
	const filtered = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						runtimeSeconds: {
							gt: 1,
							lt: 2,
						},
					},
				}),
			),
		),
	);
	expect(filtered.operations.map((op) => op.title)).toEqual([
		"line",
	]);
	const timers = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						durationSeconds: {
							gte: 1.25,
						},
					},
				}),
			),
		),
	);
	expect(timers.operations.map((op) => op.owner)).toEqual([
		"item:A",
	]);
	const connections = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "connections",
					from: "item:A",
					kinds: [
						"rule-reference",
					],
				}),
			),
		),
	);
	expect(connections.edges[0].metadata.adjustSeconds).toBe(-0.25);
	const search = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "search",
					query: "B",
				}),
			),
		),
	);
	expect(search.nodes.find((node) => node.id === "item:B")?.lifetimeSeconds).toBe(0.5);
	const untimed = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "search",
					query: "C",
				}),
			),
		),
	);
	expect(untimed.nodes.find((node) => node.id === "item:C")).not.toHaveProperty(
		"lifetimeSeconds",
	);
	const line = result.operations.find((op) => op.kind === "line" && op.lineUid === "line")!;
	Object.assign(line, {
		runtimeSeconds: 999,
	});
	Object.assign(result.nodes.find((node) => node.id === "item:A")!, {
		lifetimeSeconds: 999,
	});
	Object.assign(search.nodes.find((node) => node.id === "item:B")!, {
		lifetimeSeconds: 999,
	});
	const again = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(query))),
	);
	expect(
		again.operations.find((op) => op.kind === "line" && op.lineUid === "line"),
	).toMatchObject({
		runtimeSeconds: 1.5,
	});
	expect(again.nodes.find((node) => node.id === "item:A")?.lifetimeSeconds).toBe(1.25);
	const searchAgain = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "search",
					query: "B",
				}),
			),
		),
	);
	expect(searchAgain.nodes.find((node) => node.id === "item:B")?.lifetimeSeconds).toBe(0.5);
});
