import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { queryGraphStructureFx } from "~studio/graph/fx/queryGraphStructureFx";
import { GraphQuerySchema } from "~studio/graph/schema/GraphQuerySchema";
import { projectFn } from "./createProjectGraphFx.test/fixtures";
import {
	adjacency,
	facts,
	interactionOccurrences,
	nodes,
} from "./queryGraphStructureFx.adjacency.test/fixture";

it("shares convergent adjacency without collapsing parallel paths, BFS order or path-local cycle guards", async () => {
	const adjacentFn = (nodeId: string) => adjacency.get(nodeId) ?? [];
	const queryFx = queryGraphStructureFx({
		facts,
		nodes,
		projectId: "graph",
		revision: 1,
		query: GraphQuerySchema.parse({
			kind: "path",
			from: "item:101",
			to: "item:105",
			maxDepth: 6,
			kinds: [
				"interaction-selector",
			],
		}),
		adjacentFn,
	});
	const first = await Effect.runPromise(queryFx);
	expect(first.paths.map((path) => path.nodes.join(" → "))).toEqual([
		"item:101 → item:105",
		"item:101 → item:102 → item:105",
		"item:101 → item:102 → item:105",
		"item:101 → item:102 → item:104 → item:105",
		"item:101 → item:102 → item:104 → item:105",
		"item:101 → item:103 → item:104 → item:105",
		"item:101 → item:103 → item:104 → item:102 → item:105",
	]);
	expect(
		first.paths.map((path) => path.edges.map((edgeId) => interactionOccurrences.get(edgeId))),
	).toEqual([
		[
			"101:3",
		],
		[
			"101:0",
			"102:1",
		],
		[
			"101:1",
			"102:1",
		],
		[
			"101:0",
			"102:0",
			"104:1",
		],
		[
			"101:1",
			"102:0",
			"104:1",
		],
		[
			"101:2",
			"103:0",
			"104:1",
		],
		[
			"101:2",
			"103:0",
			"104:0",
			"102:1",
		],
	]);
	expect(first).toMatchObject({
		status: "yes",
		truncated: false,
		reasons: [],
		expansions: 17,
	});
});

it("isolates warmed paths from sibling direction and kind filters and same-marker snapshot replacement", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn(
		[
			[
				101,
				102,
			],
			[
				102,
				103,
			],
		],
		[
			104,
		],
	);
	const original = await Effect.runPromise(graph.publishFx(project));
	const query = {
		kind: "path",
		from: "item:101",
		to: "item:103",
		direction: "out",
		kinds: [
			"interaction-selector",
		],
	};
	const first = await Effect.runPromise(original.queryFx(query));
	expect(first.paths.map((path) => path.nodes)).toEqual([
		[
			"item:101",
			"item:102",
			"item:103",
		],
	]);
	const batch = await Effect.runPromise(
		original.batchFx({
			queries: [
				{
					id: "reverse",
					query: {
						...query,
						from: "item:103",
						to: "item:101",
						direction: "in",
					},
				},
				{
					id: "wrong-direction",
					query: {
						...query,
						from: "item:103",
						to: "item:101",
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
					"item:103",
					"item:102",
					"item:101",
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
					"item:101",
					"item:102",
					"item:103",
				],
			],
		],
	]);
	const changed = structuredClone(project);
	requireConfigItem(changed.config, 102).interactions = [
		{
			uid: 4006,
			on: "apply" as const,
			selector: {
				type: "item",
				itemUid: 104,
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
									},
								],
							},
						],
					},
				],
			},
		},
	];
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
					to: "item:104",
				}),
			)
		).paths.map((path) => path.nodes),
	).toEqual([
		[
			"item:101",
			"item:102",
			"item:104",
		],
		[
			"item:101",
			"item:102",
			"item:104",
		],
	]);
});
