import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { adversarialConfigFn, lineFn } from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("filters authored Outcome objects across alternatives without treating Merge replacement as an Item outcome", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(adversarialConfigFn()),
	};
	project.config.itemById.get("A")!.lines.push(
		LineSchema.parse(
			lineFn("A-move", {
				outcome: [
					{
						weight: 1,
						rules: [],
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "move",
										distance: "near-close",
										rules: [],
									},
								],
							},
						],
					},
				],
			}),
		),
	);
	const listFn = async (outcomeType: "item" | "move" | "space" | "template") =>
		Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "operations",
						filter: {
							outcomeType,
						},
					}),
				),
			),
		);
	const item = await listFn("item");
	expect(item.operations.map((operation) => operation.title)).toContain("A-L");
	expect(item.operations.map((operation) => operation.title)).toContain("A-expiry");
	expect(item.operations).not.toContainEqual(
		expect.objectContaining({
			kind: "merge",
			action: "consume",
			effect: "replace",
		}),
	);
	expect((await listFn("move")).operations.map((operation) => operation.title)).toEqual([
		"A-move",
	]);
	expect((await listFn("space")).operations.map((operation) => operation.title)).toEqual([
		"A-L",
	]);
	expect((await listFn("template")).operations.map((operation) => operation.title)).toEqual([
		"A-L",
	]);
	const counted = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						outcomeType: "item",
					},
					aggregate: {
						mode: "count",
					},
				}),
			),
		),
	);
	expect(counted.aggregation).toMatchObject({
		count: item.operations.length,
		complete: true,
	});
	const grouped = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						outcomeType: "item",
					},
					aggregate: {
						mode: "group",
						by: "owner",
					},
				}),
			),
		),
	);
	expect(grouped.aggregation).toMatchObject({
		count: item.operations.length,
		complete: true,
	});
	const first = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						outcomeType: "item",
					},
					limit: 1,
				}),
			),
		),
	);
	expect(first.nextCursor).toBeDefined();
	const changed = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "operations",
						filter: {
							outcomeType: "move",
						},
						cursor: first.nextCursor,
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(changed.reason).toBe("invalid-query");
	const filtered = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					owner: "item:A",
					operationKinds: [
						"line",
					],
					filter: {
						outcomeType: "template",
						trigger: "clock-interval",
						enable: false,
					},
				}),
			),
		),
	);
	expect(filtered.operations.map((operation) => operation.title)).toEqual([
		"A-L",
	]);
});
