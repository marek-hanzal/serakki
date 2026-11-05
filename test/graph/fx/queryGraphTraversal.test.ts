import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("bounds chains across shallow and deeper frontiers while retaining cycles", async () => {
	const project = projectFn([
		[
			"A",
			"B",
		],
		[
			"B",
			"C",
		],
		[
			"C",
			"A",
		],
		[
			"C",
			"D",
		],
		[
			"D",
			"D",
		],
	]);
	const graph = await Effect.runPromise(createProjectGraphFx());
	for (const [maxDepth, expected] of [
		[
			1,
			[
				"item:A",
				"item:B",
			],
		],
		[
			3,
			[
				"item:A",
				"item:B",
				"item:C",
				"item:D",
			],
		],
	] as const) {
		const query = {
			kind: "traverse",
			from: "item:A",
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
					from: "item:A",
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
				"A",
				"B",
			],
			[
				"A",
				"C",
			],
			[
				"B",
				"D",
			],
			[
				"C",
				"D",
			],
			[
				"D",
				"A",
			],
		],
		[
			"Z",
		],
	);
	const graph = await Effect.runPromise(createProjectGraphFx());
	const query = {
		kind: "path",
		from: "item:A",
		to: "item:D",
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
				"A",
				"B",
			],
			[
				"B",
				"C",
			],
			[
				"C",
				"D",
			],
		],
		[
			"Z",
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
						from: "item:A",
						to: "item:D",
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
							from: "item:A",
							to: "item:Z",
							maxDepth: 3,
						}),
					),
				),
			)
		).status,
	).toBe("no");
});
it("keeps shared spaces, receiver transport and disconnected spaces distinct", async () => {
	const project = projectFn(
		[],
		[
			"portal",
			"B",
			"C",
		],
	);
	project.config.spaces = [
		{
			conditions: [],
			lines: [],
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "first",
			title: "First",
			width: 2,
			height: 1,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: "portal",
				},
			],
		},
		{
			conditions: [],
			lines: [],
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "second",
			title: "Second",
			width: 2,
			height: 1,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: "B",
				},
			],
		},
		{
			conditions: [],
			lines: [],
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "isolated",
			title: "Isolated",
			width: 2,
			height: 1,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: "C",
				},
			],
		},
	];
	project.config.start.currentSpaceUid = "first";
	project.config.start.initialSpaceUids = [
		"first",
		"second",
		"isolated",
	];
	requireConfigItem(project.config, "portal").interactions = [
		{
			uid: "interaction:fe9ecfb61b77412944702800",
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: [
				{
					lineUid: "interaction-line:fe9ecfb61b77412944702800:dragged",
					weight: 1,
				},
			],
		},
	];
	requireConfigItem(project.config, "portal").lines.push({
		uid: "interaction-line:fe9ecfb61b77412944702800:dragged",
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
									destination: {
										type: "space",
										spaceUid: "second",
									},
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
	const graph = await Effect.runPromise(createProjectGraphFx());
	const connected = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "path",
					from: "space:first",
					to: "item:B",
					maxDepth: 6,
				}),
			),
		),
	);
	expect(connected.paths[0].nodes).toEqual([
		"space:first",
		"item:portal",
		"item:B",
	]);
	const movedSubject = connected.edges.find(
		({ kind, from, to }) =>
			kind === "self-drop-outcome" && from === "item:portal" && to === "item:B",
	);
	expect(movedSubject?.source).toEqual([
		"items",
		"portal",
		"lines",
		0,
		"outcome",
		"sets",
		0,
		"roll",
		0,
		"outcome",
		0,
		"subject",
	]);
	expect(connected.operations.find(({ id }) => id === movedSubject?.operationId)).toMatchObject({
		kind: "line",
		owner: "item:portal",
		execution: {
			type: "interaction",
			interactionOn: "receive",
			interactionBranch: "dragged",
		},
	});
	const spatial = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					kind: "path",
					from: "space:first",
					to: "item:B",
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
		"space:first",
		"item:portal",
		"space:second",
		"item:B",
	]);
	expect(
		(
			await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.queryFx({
							kind: "path",
							from: "space:first",
							to: "item:C",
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
							to: "item:C",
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
			"A",
			"B",
		],
		[
			"A",
			"A",
		],
	]);
	const result = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "path",
					from: "item:A",
					to: "item:A",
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
					"item:A",
				],
				edges: [],
			},
		],
		edges: [],
		operations: [],
	});
});
