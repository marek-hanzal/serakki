import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { configFn, itemFn, lineFn, outputFn } from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("counts command-only Lines as behavior without inventing producers", async () => {
	const move = {
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				roll: [
					{
						chance: 1,
						outcome: [
							{
								type: "move",
							},
						],
					},
				],
			},
		],
	};
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(
			configFn({
				451: itemFn(451, {
					title: "dj",
					production: {
						lines: [
							lineFn(551, {
								title: "switch-music",
								description: "switch-music",
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "playlist",
															playlistUid: 990,
														},
													],
												},
											],
										},
									],
								},
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				453: itemFn(453, {
					title: "mover",
					interval: [
						{
							uid: 845,
							intervalMs: 1000,
							type: "sequence",
							outcome: [],
						},
					],
					production: {
						lines: [
							lineFn(552, {
								title: "wander",
								description: "wander",
								outcome: move,
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				452: itemFn(452, {
					title: "mixed",
					production: {
						lines: [
							lineFn(553, {
								title: "wander-and-create",
								description: "wander-and-create",
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														...move.sets[0]!.roll[0]!.outcome,
														...outputFn(455).sets[0]!.roll[0]!.outcome,
													],
												},
											],
										},
									],
								},
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				454: itemFn(454, {
					title: "passive",
					production: {
						lines: [
							lineFn(554, {
								title: "empty",
								description: "empty",
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				456: itemFn(456, {
					title: "remover",
					production: {
						lines: [
							lineFn(555, {
								title: "clear",
								description: "clear",
								outcome: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "remove",
														},
													],
												},
											],
										},
									],
								},
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
				}),
				455: itemFn(455, {
					title: "product",
				}),
			}),
		),
	};
	const graph = await Effect.runPromise(createProjectGraphFx());
	const outputParticipation = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					participant: "item:453",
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
		453,
		452,
		451,
		456,
	])
		expect(behavior.matches.map((match) => match.nodeId)).not.toContain(`item:${uid}`);
	expect(behavior.matches.map((match) => match.nodeId)).toContain("item:454");
	for (const uid of [
		453,
		451,
		456,
	])
		expect(unproduced.matches.map((match) => match.nodeId)).toContain(`item:${uid}`);
	const mover = unproduced.matches.find((match) => match.nodeId === "item:453")!;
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
	const mixed = unproduced.matches.find((match) => match.nodeId === "item:452")!;
	expect(mixed.facts).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				kind: "behavior",
				count: 1,
			}),
		]),
	);
	expect(unproduced.matches.map((match) => match.nodeId)).not.toContain("item:455");
});
