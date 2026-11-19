import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { projectFn } from "./createProjectGraphFx.test/fixtures";
import { configFn, itemFn } from "../fn/compileGraphFactsFn.test/fixtures";

it("searches canonical node names and identities across kinds and rebuilds after same-revision edits", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(
			configFn(
				{
					101: itemFn(101, {
						title: "Candle",
					}),
					102: itemFn(102, {
						title: "Candle Wick",
					}),
				},
				{
					spaces: [
						{
							atmosphereUid: 701,
							mask: [],
							uid: 211,
							title: "Farmland",
							width: 4,
							height: 2,
							board: [],
						},
					],
					start: {
						time: 720,
						currentSpaceUid: 211,
						initialSpaceUids: [
							211,
						],
					},
				},
			),
		),
	};
	const candle = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "search",
					query: "Candle",
					limit: 1,
				}),
			),
		),
	);
	expect(candle.nodes).toEqual([
		{
			id: "item:101",
			kind: "item",
			title: "Candle",
		},
	]);
	expect(candle.truncated).toBe(true);
	const wrongKind = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "search",
					query: "Candle",
					nodeKinds: [
						"space",
					],
				}),
			),
		),
	);
	expect(wrongKind.status).toBe("no");
	requireConfigItem(project.config, 101).title = "Lantern";
	const refreshed = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "search",
					query: "Lantern",
				}),
			),
		),
	);
	expect(refreshed.nodes[0].id).toBe("item:101");
	expect(refreshed.snapshotId).not.toBe(candle.snapshotId);
});

it("pages direct occurrences without duplicates and binds connections cursors to scope and snapshot", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn([
		[
			101,
			101,
		],
		[
			101,
			102,
		],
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
			101,
		],
	]);
	requireConfigItem(project.config, 101).title = "A";
	requireConfigItem(project.config, 102).title = "B";
	requireConfigItem(project.config, 103).title = "C";
	const query = {
		kind: "connections",
		from: "item:101",
		direction: "both",
		kinds: [
			"interaction-selector",
		],
		limit: 1,
	};
	const complete = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...query,
					limit: 50,
				}),
			),
		),
	);
	const structural = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.queryFx({
					...query,
					limit: 50,
				}),
			),
		),
	);
	expect(structural.edges.map(({ id }) => id)).toEqual(complete.edges.map(({ id }) => id));
	expect(structural.expansions).toBe(5);
	const first = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(query))),
	);
	const ids = first.edges.map((edge) => edge.id);
	let cursor = first.nextCursor;
	while (cursor !== undefined) {
		const page = await Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...query,
						revision: first.revision,
						snapshotId: first.snapshotId,
						cursor,
					}),
				),
			),
		);
		ids.push(...page.edges.map((edge) => edge.id));
		cursor = page.nextCursor;
	}
	expect(ids).toEqual(complete.edges.map((edge) => edge.id));
	expect(ids).toHaveLength(5);
	expect(new Set(ids).size).toBe(5);
	for (const changed of [
		{
			...query,
			direction: "in",
		},
		{
			...query,
			to: "item:102",
		},
		{
			kind: "operations",
		},
	]) {
		const error = await Effect.runPromise(
			graph
				.publishFx(project)
				.pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							...changed,
							cursor: first.nextCursor,
						}),
					),
				)
				.pipe(Effect.flip),
		);
		expect(error.reason).toBe("invalid-query");
	}
	const bounded = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...query,
					limit: 50,
					maxExpansions: 1,
				}),
			),
		),
	);
	expect(bounded.reasons).toContain("expansions");
	expect(bounded.nextCursor).toBeDefined();
	const counterpart = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...query,
					to: "item:103",
				}),
			),
		),
	);
	expect(counterpart.edges.map((edge) => edge.to)).toEqual([
		"item:103",
	]);
	expect(counterpart.truncated).toBe(false);
	const revised = {
		...project,
		revision: project.revision + 1,
	};
	expect(
		(
			await Effect.runPromise(
				graph
					.publishFx(revised)
					.pipe(
						Effect.flatMap((publishedGraph) =>
							publishedGraph.discoveryFx({
								...query,
								cursor: first.nextCursor,
							}),
						),
					)
					.pipe(Effect.flip),
			)
		).reason,
	).toBe("stale-revision");
});

it("requires explicit edge scope for deep discovery without restricting the internal Studio traversal", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn([
		[
			101,
			102,
		],
		[
			102,
			103,
		],
	]);
	requireConfigItem(project.config, 101).title = "A";
	requireConfigItem(project.config, 102).title = "B";
	requireConfigItem(project.config, 103).title = "C";
	const query = {
		kind: "traverse",
		from: "item:101",
		maxDepth: 2,
	};
	expect(
		(
			await Effect.runPromise(
				graph
					.publishFx(project)
					.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(query)))
					.pipe(Effect.flip),
			)
		).reason,
	).toBe("invalid-query");
	expect(
		(
			await Effect.runPromise(
				graph
					.publishFx(project)
					.pipe(Effect.flatMap((publishedGraph) => publishedGraph.queryFx(query))),
			)
		).status,
	).toBe("yes");
	expect(
		(
			await Effect.runPromise(
				graph.publishFx(project).pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							...query,
							kinds: [
								"interaction-selector",
							],
						}),
					),
				),
			)
		).nodes.map((node) => node.id),
	).toContain("item:103");
});
