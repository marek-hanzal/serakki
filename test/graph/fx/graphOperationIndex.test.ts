import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { searchProjectFn } from "./graphOperationIndex.test/fixtures";

it("uses canonical Studio relevance for each operation search scope and pins search continuations", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = searchProjectFn();
	const item = requireConfigItem(project.config, "A");
	const lines = [
		...(item.production?.lines ?? []).map((line) => line),
	];
	const searchFn = createFuzzySearchFn({
		candidates: lines.map((line) => ({
			terms: [
				line.title,
			],
			value: line.uid,
		})),
	});
	const input = {
		kind: "operations",
		operationKinds: [
			"line",
		],
		search: {
			text: "Digest",
			scope: "title",
		},
		limit: 1,
	};
	const first = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(input))),
	);
	const second = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...input,
					cursor: first.nextCursor,
				}),
			),
		),
	);
	expect(
		[
			...first.operations,
			...second.operations,
		].map((operation) => operation.kind === "line" && operation.lineUid),
	).toEqual(searchFn("Digest"));
	expect(first.operations[0].title).toBe("Digest");
	expect(second.nextCursor).toBeUndefined();
	const mismatched = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...input,
						search: {
							text: "Food",
							scope: "title",
						},
						cursor: first.nextCursor,
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(mismatched.reason).toBe("invalid-query");
	const owner = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					search: {
						text: "Beagle Puppy",
						scope: "owner",
					},
				}),
			),
		),
	);
	expect(owner.operations).toHaveLength(3);
	const participant = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					search: {
						text: "Bio-Waste",
						scope: "participant",
					},
				}),
			),
		),
	);
	expect(participant.operations.map((operation) => operation.title)).toEqual([
		"Digest",
		"Plague Exposure",
	]);
	const all = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					search: {
						text: "Plague Exposure",
					},
				}),
			),
		),
	);
	expect(all.operations[0].title).toBe("Plague Exposure");
	const refreshed = structuredClone(project);
	requireConfigItem(refreshed.config, "A").production!.lines.find(
		({ uid }) => uid === "production:c",
	)!.title = "Rest";
	const changed = await Effect.runPromise(
		graph.publishFx(refreshed).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					search: {
						text: "Plague Exposure",
						scope: "title",
					},
				}),
			),
		),
	);
	expect(changed.operations).toHaveLength(0);
	expect(changed.snapshotId).not.toBe(first.snapshotId);
});

it("combines scalar filters without treating missing fields as false and applies exclusive numeric bounds", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = searchProjectFn();
	const digest = requireConfigItem(project.config, "A").production!.lines.find(
		({ uid }) => uid === "production:b",
	)!;
	digest.available = "condition:daytime";
	digest.runWhile = "condition:nighttime";
	const hidden = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						visibleConditionUid: "condition:nighttime",
						availableConditionUid: "condition:daytime",
						runWhileConditionUid: "condition:nighttime",
						runtimeSeconds: {
							gte: 2,
							lte: 2,
						},
						hasOutcomes: true,
						default: false,
					},
				}),
			),
		),
	);
	expect(hidden.operations.map((operation) => operation.title)).toEqual([
		"Digest",
	]);
	expect(hidden.operations[0]).toMatchObject({
		availableConditionUid: "condition:daytime",
		runWhileConditionUid: "condition:nighttime",
	});
	const weighted = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						runtimeSeconds: {
							gt: 1,
							lt: 3,
						},
					},
				}),
			),
		),
	);
	expect(weighted.operations.map(({ title }) => title)).toEqual([
		"Digest",
	]);
	const manual = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					filter: {
						hasOutcomes: false,
					},
				}),
			),
		),
	);
	expect(manual.operations.map((operation) => operation.title)).toEqual([
		"Digest Food",
		"Plague Exposure",
	]);
	const interaction = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						on: "apply",
						ownership: "source",
						hasOutcomes: false,
					},
				}),
			),
		),
	);
	expect(interaction.operations.map((operation) => operation.kind)).toEqual([
		"interaction",
	]);
	const lifetime = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						intervalSeconds: {
							gt: 4.999,
							lt: 5.001,
						},
					},
				}),
			),
		),
	);
	expect(lifetime.operations.map((operation) => operation.kind)).toEqual([
		"interval",
	]);
	const excluded = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						runtimeSeconds: {
							lt: 1,
						},
					},
				}),
			),
		),
	);
	expect(excluded.status).toBe("no");
	for (const input of [
		{
			kind: "operations",
			filter: {
				runtimeSeconds: {
					gte: 4,
					lte: 2,
				},
			},
		},
		{
			kind: "operations",
			filter: {
				runtimeSeconds: {
					gte: 4,
					lt: 4,
				},
			},
		},
		{
			kind: "operations",
			filter: {
				runtimeSeconds: {},
			},
		},
	])
		expect(
			(
				await Effect.runPromise(
					graph
						.publishFx(project)
						.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(input)))
						.pipe(Effect.flip),
				)
			).reason,
		).toBe("invalid-query");
	const page = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					limit: 1,
				}),
			),
		),
	);
	expect(
		(
			await Effect.runPromise(
				graph
					.publishFx(project)
					.pipe(
						Effect.flatMap((publishedGraph) =>
							publishedGraph.discoveryFx({
								kind: "operations",
								filter: {
									visibleConditionUid: "condition:nighttime",
								},
								cursor: page.nextCursor,
							}),
						),
					)
					.pipe(Effect.flip),
			)
		).reason,
	).toBe("invalid-query");
});
