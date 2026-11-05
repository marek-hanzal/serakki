import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { queryGraphStructureFx } from "~/graph/fx/queryGraphStructureFx";
import { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import { projectFn } from "./createProjectGraphFx.test/fixtures";
import {
	adjacency,
	facts,
	interactionOccurrences,
	nodes,
} from "./queryGraphStructureFx.adjacency.test/fixture";

it("shares convergent adjacency without collapsing parallel paths, BFS order or path-local cycle guards", async () => {
	const adjacentFn = vi.fn((nodeId: string) => adjacency.get(nodeId) ?? []);
	const queryFx = queryGraphStructureFx({
		facts,
		nodes,
		projectId: "graph",
		revision: 1,
		query: GraphQuerySchema.parse({
			kind: "path",
			from: "item:A",
			to: "item:T",
			maxDepth: 6,
			kinds: [
				"interaction-selector",
			],
		}),
		adjacentFn,
	});
	const first = await Effect.runPromise(queryFx);
	expect(first.paths.map((path) => path.nodes.join(" → "))).toEqual([
		"item:A → item:T",
		"item:A → item:B → item:T",
		"item:A → item:B → item:T",
		"item:A → item:B → item:D → item:T",
		"item:A → item:B → item:D → item:T",
		"item:A → item:C → item:D → item:T",
		"item:A → item:C → item:D → item:B → item:T",
	]);
	expect(
		first.paths.map((path) => path.edges.map((edgeId) => interactionOccurrences.get(edgeId))),
	).toEqual([
		[
			"A:3",
		],
		[
			"A:0",
			"B:1",
		],
		[
			"A:1",
			"B:1",
		],
		[
			"A:0",
			"B:0",
			"D:1",
		],
		[
			"A:1",
			"B:0",
			"D:1",
		],
		[
			"A:2",
			"C:0",
			"D:1",
		],
		[
			"A:2",
			"C:0",
			"D:0",
			"B:1",
		],
	]);
	expect(first).toMatchObject({
		status: "yes",
		truncated: false,
		reasons: [],
		expansions: 17,
	});
	const expandedNodes = [
		"item:A",
		"item:B",
		"item:C",
		"item:D",
	];
	expect(adjacentFn.mock.calls.map(([nodeId]) => nodeId)).toEqual(expandedNodes);
	// A reusable Effect still owns a fresh query-local lookup on each execution.
	expect(await Effect.runPromise(queryFx)).toEqual(first);
	expect(adjacentFn.mock.calls.map(([nodeId]) => nodeId)).toEqual([
		...expandedNodes,
		...expandedNodes,
	]);
});

it("isolates warmed paths from sibling direction and kind filters and same-marker snapshot replacement", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn(
		[
			[
				"A",
				"B",
			],
			[
				"B",
				"C",
			],
		],
		[
			"D",
		],
	);
	const original = await Effect.runPromise(graph.publishFx(project));
	const query = {
		kind: "path",
		from: "item:A",
		to: "item:C",
		direction: "out",
		kinds: [
			"interaction-selector",
		],
	};
	const first = await Effect.runPromise(original.queryFx(query));
	expect(first.paths.map((path) => path.nodes)).toEqual([
		[
			"item:A",
			"item:B",
			"item:C",
		],
	]);
	const batch = await Effect.runPromise(
		original.batchFx({
			queries: [
				{
					id: "reverse",
					query: {
						...query,
						from: "item:C",
						to: "item:A",
						direction: "in",
					},
				},
				{
					id: "wrong-direction",
					query: {
						...query,
						from: "item:C",
						to: "item:A",
					},
				},
				{
					id: "wrong-kind",
					query: {
						...query,
						kinds: [
							"line-item-outcome",
						],
					},
				},
				{
					id: "forward",
					query,
				},
			],
		}),
	);
	expect(
		batch.queries.map((entry) => [
			entry.id,
			entry.status,
			entry.paths.map((path) => path.nodes),
		]),
	).toEqual([
		[
			"reverse",
			"yes",
			[
				[
					"item:C",
					"item:B",
					"item:A",
				],
			],
		],
		[
			"wrong-direction",
			"no",
			[],
		],
		[
			"wrong-kind",
			"no",
			[],
		],
		[
			"forward",
			"yes",
			[
				[
					"item:A",
					"item:B",
					"item:C",
				],
			],
		],
	]);
	const changed = structuredClone(project);
	requireConfigItem(changed.config, "B").interactions = [
		{
			uid: "interaction:6fb5a4bf70c4523f4fe8f210",
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: "D",
			},
			dragged: [
				{
					lineUid: "interaction-line:6fb5a4bf70c4523f4fe8f210:dragged",
					weight: 1,
				},
			],
		},
	];
	requireConfigItem(changed.config, "B").lines.push({
		uid: "interaction-line:6fb5a4bf70c4523f4fe8f210:dragged",
		title: "dragged Apply/Receive",
		enable: "condition:always",
		disable: "condition:never",
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	});
	const replacement = await Effect.runPromise(graph.publishFx(changed));
	expect(replacement.revision).toBe(original.revision);
	expect(replacement.snapshotId).not.toBe(original.snapshotId);
	expect(await Effect.runPromise(original.queryFx(query))).toEqual(first);
	expect((await Effect.runPromise(replacement.queryFx(query))).status).toBe("no");
	expect(
		(
			await Effect.runPromise(
				replacement.queryFx({
					...query,
					to: "item:D",
				}),
			)
		).paths.map((path) => path.nodes),
	).toEqual([
		[
			"item:A",
			"item:B",
			"item:D",
		],
		[
			"item:A",
			"item:B",
			"item:D",
		],
	]);
});
