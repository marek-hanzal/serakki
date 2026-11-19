import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("bounds chains across shallow and deeper frontiers while retaining cycles", async () => {
	const project = projectFn([
		[
			101,
			102,
		],
		[
			102,
			103,
		],
		[
			103,
			101,
		],
		[
			103,
			104,
		],
		[
			104,
			104,
		],
	]);
	const graph = await Effect.runPromise(createProjectGraphFx());
	for (const [maxDepth, expected] of [
		[
			1,
			[
				"item:101",
				"item:102",
			],
		],
		[
			3,
			[
				"item:101",
				"item:102",
				"item:103",
				"item:104",
			],
		],
	] as const) {
		const query = {
			kind: "traverse",
			from: "item:101",
			maxDepth,
		};
		const result = await Effect.runPromise(
			graph
				.publishFx(project)
				.pipe(Effect.flatMap((publishedGraph) => publishedGraph.queryFx(query))),
		);
		expect(result.nodes.map((node) => node.id)).toEqual(expected);
	}
	const complete = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "traverse",
					from: "item:101",
					maxDepth: 12,
				}),
			),
		),
	);
	expect(complete.edges).toHaveLength(5);
	expect(complete.truncated).toBe(false);
});
it("keeps positive limited and summary path answers", async () => {
	const project = projectFn(
		[
			[
				101,
				102,
			],
			[
				101,
				103,
			],
			[
				102,
				104,
			],
			[
				103,
				104,
			],
			[
				104,
				101,
			],
		],
		[
			106,
		],
	);
	const graph = await Effect.runPromise(createProjectGraphFx());
	const query = {
		kind: "path",
		from: "item:101",
		to: "item:104",
	};
	const limited = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					...query,
					limit: 1,
				}),
			),
		),
	);
	expect(limited.status).toBe("yes");
	expect(limited.reasons).toContain("limit");
	const compact = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					...query,
					detail: "summary",
				}),
			),
		),
	);
	expect(compact.status).toBe("yes");
	expect(compact.paths).toEqual([]);
});

it("never reports absence after a depth/expansion budget cut and distinguishes a complete negative", async () => {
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
			[
				103,
				104,
			],
		],
		[
			106,
		],
	);
	const graph = await Effect.runPromise(createProjectGraphFx());
	for (const limits of [
		{
			maxDepth: 1,
		},
		{
			maxExpansions: 1,
		},
	]) {
		const result = await Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.queryFx({
						kind: "path",
						from: "item:101",
						to: "item:104",
						...limits,
					}),
				),
			),
		);
		expect(result.status).toBe("unknown");
		expect(result.truncated).toBe(true);
	}
	expect(
		(
			await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.queryFx({
							kind: "path",
							from: "item:101",
							to: "item:106",
							maxDepth: 3,
						}),
					),
				),
			)
		).status,
	).toBe("no");
});
it("keeps shared spaces, receiver transport and disconnected spaces distinct", async () => {
	const initialProject = projectFn(
		[],
		[
			118,
			102,
			103,
		],
	);
	const config = GameConfigSchema.parse(serializeGameConfigFn(initialProject.config));
	config.spaces = [
		{
			atmosphereUid: 2,
			mask: [],
			uid: 202,
			title: "First",
			width: 2,
			height: 1,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: 118,
				},
			],
		},
		{
			atmosphereUid: 2,
			mask: [],
			uid: 213,
			title: "Second",
			width: 2,
			height: 1,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: 102,
				},
			],
		},
		{
			atmosphereUid: 2,
			mask: [],
			uid: 204,
			title: "Isolated",
			width: 2,
			height: 1,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: 103,
				},
			],
		},
	];
	config.start.currentSpaceUid = 202;
	config.start.initialSpaceUids = [
		202,
		213,
		204,
	];
	config.items[118]!.interactions = [
		{
			uid: 4015,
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
											type: "space",
											spaceUid: 213,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	];
	const project = {
		...initialProject,
		config: prepareGameConfigFn(config),
	};
	const graph = await Effect.runPromise(createProjectGraphFx());
	const connected = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "path",
					from: "space:202",
					to: "item:102",
					maxDepth: 6,
				}),
			),
		),
	);
	expect(connected.paths[0].nodes).toEqual([
		"space:202",
		"item:118",
		"item:102",
	]);
	const movedSubject = connected.edges.find(
		({ kind, from, to }) =>
			kind === "self-drop-outcome" && from === "item:118" && to === "item:102",
	);
	expect(movedSubject?.source).toEqual([
		"items",
		118,
		"interactions",
		0,
		"dragged",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"subject",
	]);
	expect(connected.operations.find(({ id }) => id === movedSubject?.operationId)).toMatchObject({
		kind: "interaction-branch",
		owner: "item:118",
		interaction: {
			on: "receive",
		},
		branch: "dragged",
	});
	const spatial = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "path",
					from: "space:202",
					to: "item:102",
					kinds: [
						"space-item",
						"item-space",
					],
					maxDepth: 6,
				}),
			),
		),
	);
	expect(spatial.paths[0].nodes).toEqual([
		"space:202",
		"item:118",
		"space:213",
		"item:102",
	]);
	expect(
		(
			await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.queryFx({
							kind: "path",
							from: "space:202",
							to: "item:103",
							kinds: [
								"space-item",
								"item-space",
							],
							maxDepth: 12,
						}),
					),
				),
			)
		).status,
	).toBe("no");
	expect(
		(
			await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.queryFx({
							kind: "path",
							from: "start",
							to: "item:103",
							maxDepth: 12,
						}),
					),
				),
			)
		).status,
	).toBe("yes");
});

it("completes a structural identity without enumerating self edges or reversed return cycles", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn([
		[
			101,
			102,
		],
		[
			101,
			101,
		],
	]);
	const result = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "path",
					from: "item:101",
					to: "item:101",
					direction: "both",
					limit: 1,
					maxExpansions: 1,
				}),
			),
		),
	);
	expect(result).toMatchObject({
		status: "yes",
		truncated: false,
		reasons: [],
		expansions: 0,
		paths: [
			{
				nodes: [
					"item:101",
				],
				edges: [],
			},
		],
		edges: [],
		operations: [],
	});
});
