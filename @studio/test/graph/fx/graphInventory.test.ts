import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { configFn, itemFn, lineFn } from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("preserves template-qualified Inventory recipes and distinct owner provenance through graph discovery", async () => {
	const space = {
		type: "inventory",
		spaceUid: 201,
	};
	const config = configFn(
		{
			101: itemFn(101, {
				title: "A",
				production: {
					lines: [
						lineFn(621, {
							title: "entry",
							description: "entry",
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
														type: "space",
														space,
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
			102: itemFn(102, {
				title: "B",
				interactions: [
					{
						uid: 9001,
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: {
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
													type: "item",
													subject: "self",
													placement: "drop",
													destination: {
														...space,
														owner: "interaction-target" as const,
													},
												},
											],
										},
									],
								},
							],
						},
					},
				],
			}),
			103: itemFn(103, {
				title: "C",
				interactions: [
					{
						uid: 9002,
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: {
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
													type: "item",
													subject: "self",
													placement: "drop",
													destination: {
														...{
															type: "inventory",
															spaceUid: 299,
														},
														owner: "interaction-target",
													},
												},
											],
										},
									],
								},
							],
						},
					},
				],
			}),
			131: itemFn(131, {
				title: "Source",
			}),
		},
		{
			spaces: [
				{
					atmosphereUid: 701,
					mask: [],
					uid: 201,
					title: "T",
					width: 3,
					height: 3,
					board: [
						{
							itemUid: 131,
							x: 0,
							y: 0,
						},
						{
							itemUid: 131,
							x: 2,
							y: 2,
						},
					],
				},
			],
		},
	);
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const recipeId = "destination:inventory:201";
	expect(facts.nodes.find(({ id }) => id === recipeId)).toMatchObject({
		kind: "destination",
		spaceUid: 201,
		missing: false,
	});
	expect(facts.nodes.find(({ id }) => id === "destination:inventory:299")).toMatchObject({
		spaceUid: 299,
		missing: true,
	});
	expect(facts.edges.filter(({ to }) => to === recipeId)).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:101",
				kind: "space-outcome",
				source: [
					"items",
					101,
					"production",
					"lines",
					0,
					"outcome",
					"sets",
					0,
					"roll",
					0,
					"outcome",
					0,
					"space",
					"spaceUid",
				],
			}),
			expect.objectContaining({
				from: "item:102",
				kind: "item-space",
				source: [
					"items",
					102,
					"interactions",
					0,
					"dragged",
					"sets",
					0,
					"roll",
					0,
					"outcome",
					0,
					"destination",
					"spaceUid",
				],
			}),
		]),
	);
	const recipeEdges = facts.edges.filter(
		({ kind, from }) => kind === "inventory-space" && from === recipeId,
	);
	expect(recipeEdges).toHaveLength(2);
	expect(recipeEdges.map(({ to }) => to)).toEqual([
		"space:201",
		"space:201",
	]);
	expect(recipeEdges.map(({ source }) => source[1]).sort()).toEqual([
		101,
		102,
	]);
	expect(new Set(recipeEdges.map(({ operationId }) => operationId)).size).toBe(2);
	expect(
		facts.edges
			.filter(({ kind, from }) => kind === "space-item" && from === "space:201")
			.map(({ annotations }) => annotations.position),
	).toEqual([
		{
			x: 0,
			y: 0,
		},
		{
			x: 2,
			y: 2,
		},
	]);
	expect(
		facts.edges.find(
			({ kind, from }) => kind === "inventory-space" && from === "destination:inventory:299",
		),
	).toMatchObject({
		to: "space:299",
	});
	expect(facts.nodes.find(({ id }) => id === "space:299")?.missing).toBe(true);
	expect(
		compileGraphOperationIndexFn(facts)
			.operations.flatMap(({ outputs }) => outputs)
			.some(({ kind }) => kind === "inventory-space"),
	).toBe(false);
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(config),
	};
	const operations = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					participant: recipeId,
				}),
			),
		),
	);
	expect(operations.operations.map(({ owner }) => owner).sort()).toEqual([
		"item:101",
		"item:102",
	]);
	expect(operations.operations.find(({ owner }) => owner === "item:102")).toMatchObject({
		owner: "item:102",
		kind: "interaction-branch",
		interactionBranch: "dragged",
	});
	expect(operations.nodes.find(({ id }) => id === recipeId)).toMatchObject({
		spaceUid: 201,
	});
	const path = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "path",
					from: "item:101",
					to: "item:131",
					direction: "out",
					kinds: [
						"space-outcome",
						"item-space",
						"inventory-space",
						"space-item",
					],
					maxDepth: 5,
				}),
			),
		),
	);
	expect(path.status).toBe("yes");
	expect(path.paths).toHaveLength(4);
	expect(
		path.paths.every(
			({ nodes }) =>
				JSON.stringify(nodes) ===
				JSON.stringify([
					"item:101",
					recipeId,
					"space:201",
					"item:131",
				]),
		),
	).toBe(true);
	const pathEdges = new Map(
		path.edges.map((edge) => [
			edge.id,
			edge,
		]),
	);
	const pathOperations = new Map(
		path.operations.map((operation) => [
			operation.id,
			operation,
		]),
	);
	expect(
		new Set(
			path.paths.map(
				({ edges }) => pathOperations.get(pathEdges.get(edges[1])!.operationId!)?.owner,
			),
		),
	).toEqual(
		new Set([
			"item:101",
			"item:102",
		]),
	);
	expect(
		new Set(
			path.paths.map(({ edges }) => {
				const placement = pathEdges.get(edges[2])!.metadata;
				return `${placement.x},${placement.y}`;
			}),
		),
	).toEqual(
		new Set([
			"0,0",
			"2,2",
		]),
	);
	const flow = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "flow",
					from: "item:101",
					to: "space:201",
				}),
			),
		),
	);
	expect(flow.status).toBe("no");
	const audit = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "audit",
					audit: "no-producer",
				}),
			),
		),
	);
	expect(audit.audit?.matches.map(({ nodeId }) => nodeId)).toContain("item:131");
	const participations = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					participant: "item:131",
					role: "source",
				}),
			),
		),
	);
	expect(participations.operations.map(({ owner, kind }) => `${owner}:${kind}`).sort()).toEqual([
		"item:102:interaction",
		"item:102:interaction-branch",
		"item:103:interaction",
		"item:103:interaction-branch",
	]);
});
