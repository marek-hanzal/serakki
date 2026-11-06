import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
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
				dj: itemFn("dj", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("switch-music", {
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
							runtimeMs: {
								base: 0,
							},
							ui: "default",
						})),
					},
				}),
				mover: itemFn("mover", {
					interval: {
						intervalMs: 1000,
					},
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("wander", {
								outcome: move,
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
				mixed: itemFn("mixed", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("wander-and-create", {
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
														...outputFn("product").sets[0]!.roll[0]!
															.outcome,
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
							runtimeMs: {
								base: 0,
							},
							ui: "default",
						})),
					},
				}),
				passive: itemFn("passive", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("empty"),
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
				remover: itemFn("remover", {
					production: {
						maxQueueSize: 1,
						lines: [
							lineFn("clear", {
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
							runtimeMs: {
								base: 0,
							},
							ui: "default",
						})),
					},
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
		"mixed",
		"dj",
		"remover",
	])
		expect(behavior.matches.map((match) => match.nodeId)).not.toContain(`item:${uid}`);
	expect(behavior.matches.map((match) => match.nodeId)).toContain("item:passive");
	for (const uid of [
		"mover",
		"dj",
		"remover",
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
});
