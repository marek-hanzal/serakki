import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~/graph/fn/compileGraphOperationIndexFn";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { configFn, itemFn, lineFn } from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("preserves template-qualified Inventory recipes and distinct owner provenance through graph discovery", async () => {
	const space = {
		type: "inventory",
		spaceUid: "T",
	};
	const config = configFn(
		{
			A: itemFn("A", {
				lines: [
					lineFn("entry", {
						outcome: [
							{
								...constantOutcomeConditions,
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "space",
												space,
												...constantOutcomeConditions,
											},
										],
									},
								],
							},
						],
					}),
				],
			}),
			B: itemFn("B", {
				merge: [
					{
						action: "space",
						effect: "keep",
						space,
					},
				],
			}),
			C: itemFn("C", {
				merge: [
					{
						action: "space",
						effect: "keep",
						space: {
							type: "inventory",
							spaceUid: "missing",
						},
					},
				],
			}),
			Source: itemFn("Source"),
		},
		{
			spaces: [
				{
					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "T",
					title: "T",
					width: 3,
					height: 3,
					board: [
						{
							itemUid: "Source",
							x: 0,
							y: 0,
						},
						{
							itemUid: "Source",
							x: 2,
							y: 2,
						},
					],
				},
			],
		},
	);
	const facts = compileGraphFactsFn(prepareGameConfigFn(config));
	const recipeId = "destination:inventory:T";
	expect(facts.nodes.find(({ id }) => id === recipeId)).toMatchObject({
		kind: "destination",
		spaceUid: "T",
		missing: false,
	});
	expect(facts.nodes.find(({ id }) => id === "destination:inventory:missing")).toMatchObject({
		spaceUid: "missing",
		missing: true,
	});
	expect(facts.edges.filter(({ to }) => to === recipeId)).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				from: "item:A",
				kind: "space-outcome",
				source: [
					"items",
					"A",
					"lines",
					0,
					"outcome",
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
				from: "item:B",
				kind: "merge-space",
				source: [
					"items",
					"B",
					"merge",
					0,
					"space",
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
		"space:T",
		"space:T",
	]);
	expect(recipeEdges.map(({ source }) => source[1]).sort()).toEqual([
		"A",
		"B",
	]);
	expect(new Set(recipeEdges.map(({ operationId }) => operationId)).size).toBe(2);
	expect(
		facts.edges
			.filter(({ kind, from }) => kind === "space-item" && from === "space:T")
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
			({ kind, from }) =>
				kind === "inventory-space" && from === "destination:inventory:missing",
		),
	).toMatchObject({
		to: "space:missing",
	});
	expect(facts.nodes.find(({ id }) => id === "space:missing")?.missing).toBe(true);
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
					role: "output",
				}),
			),
		),
	);
	expect(operations.operations.map(({ owner }) => owner).sort()).toEqual([
		"item:A",
		"item:B",
	]);
	expect(operations.operations.find(({ kind }) => kind === "merge")).toMatchObject({
		owner: "item:B",
		destination: recipeId,
		ownership: "receiver",
	});
	expect(operations.nodes.find(({ id }) => id === recipeId)).toMatchObject({
		spaceUid: "T",
	});
	const path = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "path",
					from: "item:A",
					to: "item:Source",
					direction: "out",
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
					"item:A",
					recipeId,
					"space:T",
					"item:Source",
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
			"item:A",
			"item:B",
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
					from: "item:A",
					to: "space:T",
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
	expect(audit.audit?.matches.map(({ nodeId }) => nodeId)).toContain("item:Source");
	const produced = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					participant: "item:Source",
					role: "output",
				}),
			),
		),
	);
	expect(produced.operations).toEqual([]);
});
