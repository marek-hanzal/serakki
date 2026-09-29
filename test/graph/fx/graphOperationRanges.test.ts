import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { configFn, itemFn, lineFn } from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("applies inclusive and exclusive bounds at 30 to every numeric operation filter", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(
			configFn(
				Object.fromEntries(
					[
						29,
						30,
						31,
					].map((value) => [
						String(value),
						itemFn(String(value), {
							lifetime: {
								enable: true,
								rules: [],
								durationMs: value * 1000,
							},
							interval: {
								intervalMs: value * 1000,
							},
							lines: [
								lineFn(`line-${value}`, {
									runtimeMs: value * 1000,
									trigger: "clock-interval",
									weight: value,
								}),
							],
						}),
					]),
				),
			),
		),
	};
	for (const field of [
		"runtimeSeconds",
		"durationSeconds",
		"intervalSeconds",
		"weight",
	]) {
		for (const [bounds, expected] of [
			[
				{
					gte: 30,
				},
				[
					"item:30",
					"item:31",
				],
			],
			[
				{
					gt: 30,
				},
				[
					"item:31",
				],
			],
			[
				{
					lte: 30,
				},
				[
					"item:29",
					"item:30",
				],
			],
			[
				{
					lt: 30,
				},
				[
					"item:29",
				],
			],
			[
				{
					gte: 30,
					lte: 30,
				},
				[
					"item:30",
				],
			],
		] as const) {
			const result = await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							kind: "operations",
							filter: {
								[field]: bounds,
							},
						}),
					),
				),
			);
			expect(
				result.operations.map((operation) => operation.owner).sort(),
				`${field} ${JSON.stringify(bounds)}`,
			).toEqual(expected);
		}
	}
});
