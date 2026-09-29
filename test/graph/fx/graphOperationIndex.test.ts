import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { searchProjectFn } from "./graphOperationIndex.test/fixtures";

it("discovers and filters termination lines by their authored cause", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = searchProjectFn();
	requireConfigItem(project.config, "A").units = {
		amount: 2,
	};
	requireConfigItem(project.config, "A").lines = [
		LineSchema.parse({
			...requireConfigItem(project.config, "A").lines[0],
			trigger: "item-termination",
			terminationCause: "expired",
		}),
		LineSchema.parse({
			...requireConfigItem(project.config, "A").lines[1],
			trigger: "item-termination",
			terminationCause: "depleted",
		}),
	];
	const expired = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					filter: {
						terminationCause: "expired",
					},
				}),
			),
		),
	);
	const depleted = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					filter: {
						terminationCause: "depleted",
					},
				}),
			),
		),
	);
	expect(
		expired.operations.map(
			(operation) =>
				operation.kind === "line" && [
					operation.lineUid,
					operation.terminationCause,
				],
		),
	).toEqual([
		[
			"a",
			"expired",
		],
	]);
	expect(
		depleted.operations.map(
			(operation) =>
				operation.kind === "line" && [
					operation.lineUid,
					operation.terminationCause,
				],
		),
	).toEqual([
		[
			"b",
			"depleted",
		],
	]);
});

it("uses canonical Editor relevance for each operation search scope and pins search continuations", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = searchProjectFn();
	const lines = requireConfigItem(project.config, "A").lines!;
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
	expect(first.nextCursor!.length).toBeLessThan(40);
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
	requireConfigItem(refreshed.config, "A").lines![2].title = "Rest";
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
	const hidden = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						trigger: "clock-interval",
						show: false,
						enable: true,
						weight: {
							gt: 15,
						},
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
	const manual = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						trigger: "manual",
						hasOutcomes: false,
					},
				}),
			),
		),
	);
	expect(manual.operations.map((operation) => operation.title)).toEqual([
		"Plague Exposure",
	]);
	const merge = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						action: "spend",
						effect: "keep",
						ownership: "source",
						hasOutcomes: false,
					},
				}),
			),
		),
	);
	expect(merge.operations.map((operation) => operation.kind)).toEqual([
		"merge",
	]);
	const lifetime = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					filter: {
						enable: false,
						durationSeconds: {
							gt: 4.999,
							lt: 5.001,
						},
					},
				}),
			),
		),
	);
	expect(lifetime.operations.map((operation) => operation.kind)).toEqual([
		"lifetime",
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
		{
			kind: "connections",
			from: "item:A",
			filter: {
				enable: true,
			},
		},
		{
			kind: "connections",
			from: "item:A",
			search: {
				text: "Digest",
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
					filter: {
						trigger: "clock-interval",
					},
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
									trigger: "clock-interval",
									show: false,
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
