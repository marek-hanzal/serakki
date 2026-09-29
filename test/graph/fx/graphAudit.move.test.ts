import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { configFn, itemFn, lineFn, outputFn } from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("counts Move-only lines as behavior without inventing producers", async () => {
	const move = [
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
	];
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(
			configFn({
				mover: itemFn("mover", {
					interval: {
						intervalMs: 1000,
					},
					lines: [
						lineFn("wander", {
							trigger: "clock-interval",
							outcome: move,
						}),
					],
				}),
				disabled: itemFn("disabled", {
					interval: {
						intervalMs: 1000,
					},
					lines: [
						lineFn("wander-disabled", {
							trigger: "clock-interval",
							enable: false,
							outcome: move,
						}),
					],
				}),
				chanceZero: itemFn("chanceZero", {
					interval: {
						intervalMs: 1000,
					},
					lines: [
						lineFn("wander-chance", {
							trigger: "clock-interval",
							outcome: [
								{
									weight: 1,
									rules: [],
									roll: [
										{
											...move[0]!.roll[0],
											type: "chance",
											chance: 0,
										},
									],
								},
							],
						}),
					],
				}),
				mixed: itemFn("mixed", {
					lines: [
						lineFn("wander-and-create", {
							outcome: [
								{
									weight: 1,
									rules: [],
									roll: [
										{
											type: "guaranteed",
											outcome: [
												...move[0]!.roll[0]!.outcome,
												...outputFn("product")[0]!.roll[0]!.outcome,
											],
										},
									],
								},
							],
						}),
					],
				}),
				passive: itemFn("passive", {
					lines: [
						lineFn("empty"),
					],
				}),
				product: itemFn("product"),
			}),
		),
	};
	const graph = await Effect.runPromise(createProjectGraphFx());
	const outputParticipation = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					participant: "item:mover",
					role: "output",
				}),
			),
		),
	);
	expect(outputParticipation.operations.map((operation) => operation.title)).toEqual([
		"wander",
	]);
	const behavior = (
		await Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "audit",
						audit: "no-behavior",
					}),
				),
			),
		)
	).audit!;
	const unproduced = (
		await Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "audit",
						audit: "no-producer",
					}),
				),
			),
		)
	).audit!;
	for (const uid of [
		"mover",
		"disabled",
		"chanceZero",
		"mixed",
	])
		expect(behavior.matches.map((match) => match.nodeId)).not.toContain(`item:${uid}`);
	expect(behavior.matches.map((match) => match.nodeId)).toContain("item:passive");
	for (const uid of [
		"mover",
		"disabled",
		"chanceZero",
	])
		expect(unproduced.matches.map((match) => match.nodeId)).toContain(`item:${uid}`);
	const mover = unproduced.matches.find((match) => match.nodeId === "item:mover")!;
	expect(mover.reason).toContain("No authored operation produces a new instance");
	expect(mover.facts).toContainEqual({
		kind: "producer",
		count: 0,
		operationIds: [],
	});
	expect(mover.facts).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "behavior",
				count: 1,
			}),
		]),
	);
	const mixed = unproduced.matches.find((match) => match.nodeId === "item:mixed")!;
	expect(mixed.facts).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "behavior",
				count: 1,
			}),
		]),
	);
	expect(unproduced.matches.map((match) => match.nodeId)).not.toContain("item:product");
	const count = (
		await Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "audit",
						audit: "no-behavior",
						mode: "count",
					}),
				),
			),
		)
	).audit!;
	expect(count.count).toBe(behavior.count);
	const batch = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.batchFx({
					queries: [
						{
							id: "behavior",
							query: {
								kind: "audit",
								audit: "no-behavior",
							},
						},
						{
							id: "producer",
							query: {
								kind: "audit",
								audit: "no-producer",
							},
						},
					],
				}),
			),
		),
	);
	expect(batch.queries[0]?.audit?.count).toBe(behavior.count);
	expect(batch.queries[1]?.audit?.count).toBe(unproduced.count);
});
