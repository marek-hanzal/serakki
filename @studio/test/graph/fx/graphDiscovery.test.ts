import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Clock, Effect, Exit, Fiber } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("discovers indexed operations without a root, including owners with no relationship edges", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn([
		[
			101,
			102,
		],
		[
			103,
			102,
		],
	]);
	requireConfigItem(project.config, 101).title = "A";
	requireConfigItem(project.config, 102).title = "B";
	requireConfigItem(project.config, 103).title = "C";
	requireConfigItem(project.config, 101).interval = [
		IntervalSchema.parse({
			uid: 801,
			intervalMs: 1000,
			...(ProductionLineSchema.parse({
				outcome: {
					type: "sequence",
					outcome: [],
				},
				runtimeMs: 0,
				uid: 803,
				title: "Idle",
				description: "Idle operation",
				input: [],
			}).outcome ?? {
				type: "sequence",
				outcome: [],
			}),
		}),
	];
	const operations = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					owner: "item:101",
				}),
			),
		),
	);
	expect(operations.operations.map((operation) => operation.kind).sort()).toEqual([
		"interaction",
		"interval",
	]);
	const targets = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					operationKinds: [
						"interaction",
					],
					participant: "item:102",
					role: "target",
				}),
			),
		),
	);
	expect(targets.operations.map((operation) => operation.owner).sort()).toEqual([
		"item:101",
		"item:103",
	]);
	const owners = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					participant: "item:102",
					role: "owner",
				}),
			),
		),
	);
	expect(owners.status).toBe("no");
	expect(owners.truncated).toBe(false);
});

it("continues operation listings without duplicates and binds cursors to filters and exact snapshots", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn([
		[
			101,
			102,
		],
		[
			101,
			103,
		],
		[
			104,
			102,
		],
	]);
	requireConfigItem(project.config, 101).title = "A";
	requireConfigItem(project.config, 102).title = "B";
	requireConfigItem(project.config, 103).title = "C";
	requireConfigItem(project.config, 104).title = "D";
	const query = {
		kind: "operations",
		operationKinds: [
			"interaction",
		],
		limit: 1,
	};
	const first = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.discoveryFx(query))),
	);
	expect(first.reasons).toEqual([
		"limit",
	]);
	const second = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					...query,
					cursor: first.nextCursor,
					limit: 2,
				}),
			),
		),
	);
	expect(second.truncated).toBe(false);
	expect(second.nextCursor).toBeUndefined();
	const all = [
		...first.operations,
		...second.operations,
	];
	expect(new Set(all.map((operation) => operation.id)).size).toBe(3);
	expect(second.snapshotId).toBe(first.snapshotId);
	const changedFilter = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...query,
						owner: "item:101",
						cursor: first.nextCursor,
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(changedFilter.reason).toBe("invalid-query");
	const malformed = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...query,
						cursor: "garbage",
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(malformed.reason).toBe("invalid-query");
	const refreshed = structuredClone(project);
	requireConfigItem(refreshed.config, 101).title = "Fresh";
	const stale = await Effect.runPromise(
		graph
			.publishFx(refreshed)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						...query,
						cursor: first.nextCursor,
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(stale.reason).toBe("stale-snapshot");
});

it("hydrates only selected canonical operations, deduplicates requests and rejects same-revision replacements", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = projectFn([
		[
			101,
			102,
		],
		[
			101,
			103,
		],
	]);
	requireConfigItem(project.config, 101).title = "A";
	requireConfigItem(project.config, 102).title = "B";
	requireConfigItem(project.config, 103).title = "C";
	const discovery = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
				}),
			),
		),
	);
	const [first, second] = discovery.operations;
	const input = {
		revision: discovery.revision,
		snapshotId: discovery.snapshotId,
		operationIds: [
			second.id,
			first.id,
			second.id,
			"missing",
		],
	};
	const hydrated = await Effect.runPromise(
		graph
			.publishFx(project)
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.readOperationsFx(input))),
	);
	expect(hydrated.operations.map((operation) => operation.id)).toEqual([
		second.id,
		first.id,
	]);
	expect(hydrated.operations[0].data).toEqual(
		requireConfigItem(project.config, 101).interactions![1],
	);
	expect(hydrated.issues).toEqual([
		{
			operationId: "missing",
			reason: "missing-operation",
		},
	]);
	const original = structuredClone(hydrated.operations[0]);
	const selected = hydrated.operations[0];
	if (selected.kind !== "interaction") throw new Error("Expected a hydrated interaction.");
	selected.data.uid = 999991;
	const reread = await Effect.runPromise(
		graph
			.publishFx(structuredClone(project))
			.pipe(Effect.flatMap((publishedGraph) => publishedGraph.readOperationsFx(input))),
	);
	expect(reread.operations[0]).toEqual(original);
	const unchanged = await Effect.runPromise(
		graph.publishFx(structuredClone(project)).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "connections",
					from: "item:101",
				}),
			),
		),
	);
	expect(unchanged.snapshotId).toBe(discovery.snapshotId);
	const revised = {
		...project,
		revision: 2,
	};
	expect(
		(
			await Effect.runPromise(
				graph
					.publishFx(revised)
					.pipe(
						Effect.flatMap((publishedGraph) => publishedGraph.readOperationsFx(input)),
					)
					.pipe(Effect.flip),
			)
		).reason,
	).toBe("stale-revision");
	const changed = structuredClone(project);
	requireConfigItem(changed.config, 101).interactions!.reverse();
	expect(
		(
			await Effect.runPromise(
				graph
					.publishFx(changed)
					.pipe(
						Effect.flatMap((publishedGraph) => publishedGraph.readOperationsFx(input)),
					)
					.pipe(Effect.flip),
			)
		).reason,
	).toBe("stale-snapshot");
});

it("keeps every batch query on one captured snapshot during interleaved revisions and isolates query admission failures", async () => {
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
	const next = {
		...structuredClone(project),
		revision: 2,
	};
	requireConfigItem(next.config, 101).interactions![0] = {
		uid: 9001,
		on: "apply" as const,
		selector: {
			type: "item",
			itemUid: 103,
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
	};
	const [batch, latest] = await Promise.all([
		Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.batchFx({
						queries: [
							{
								id: "first",
								query: {
									kind: "connections",
									from: "item:101",
								},
							},
							{
								id: "repeat",
								query: {
									kind: "connections",
									from: "item:101",
								},
							},
							{
								id: "missing",
								query: {
									kind: "connections",
									from: "item:132",
								},
							},
							{
								id: "invalid",
								query: {
									kind: "path",
									from: "item:101",
								},
							},
						],
					}),
				),
			),
		),
		Effect.runPromise(
			graph.publishFx(next).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "connections",
						from: "item:101",
					}),
				),
			),
		),
	]);
	expect(batch.revision).toBe(1);
	expect(latest.revision).toBe(2);
	expect(batch.snapshotId).not.toBe(latest.snapshotId);
	expect(batch.edges).toHaveLength(1);
	expect(batch.edges[0].to).toBe("item:102");
	expect(batch.queries[0].edgeIds).toEqual(batch.queries[1].edgeIds);
	expect(batch.queries[0].operationIds).toEqual(batch.queries[1].operationIds);
	expect(batch.operations).toHaveLength(1);
	expect(batch.queries[2].error?.reason).toBe("missing-node");
	expect(batch.queries[3].error?.reason).toBe("invalid-query");
	const failed = await Effect.runPromise(
		graph
			.publishFx(next)
			.pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.batchFx({
						snapshotId: batch.snapshotId,
						queries: [
							{
								id: "q",
								query: {
									kind: "operations",
								},
							},
						],
					}),
				),
			)
			.pipe(Effect.flip),
	);
	expect(failed.reason).toBe("stale-snapshot");
});

it("interrupts a batch without publishing partial results or poisoning the captured operation index", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const graph = yield* createProjectGraphFx();
			const project = projectFn(
				Array.from(
					{
						length: 130,
					},
					(_, index) =>
						[
							101,
							1000 + index,
						] as const,
				),
			);
			requireConfigItem(project.config, 101).title = "A";
			for (let index = 0; index < 130; index++)
				requireConfigItem(project.config, 1000 + index).title = `target-${index}`;
			const batch = yield* graph
				.publishFx(project)
				.pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.batchFx({
							queries: [
								{
									id: "operations",
									query: {
										kind: "operations",
										limit: 200,
									},
								},
							],
						}),
					),
				)
				.pipe(Effect.forkChild);
			yield* Effect.yieldNow;
			yield* Fiber.interrupt(batch);
			expect(Exit.isFailure(yield* Fiber.await(batch))).toBe(true);
			const next = yield* graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "operations",
						limit: 200,
					}),
				),
			);
			expect(next.operations).toHaveLength(130);
			expect(next.truncated).toBe(false);
		}),
	);
});

it("marks an operation timeout before any result as unknown and allows continuation", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const graph = yield* createProjectGraphFx();
			const project = projectFn([
				[
					101,
					102,
				],
			]);
			requireConfigItem(project.config, 101).title = "A";
			requireConfigItem(project.config, 102).title = "B";
			const clock = yield* Clock.Clock;
			let reads = 0;
			const timed = yield* graph
				.publishFx(project)
				.pipe(
					Effect.flatMap((publishedGraph) =>
						publishedGraph.discoveryFx({
							kind: "operations",
							timeoutMs: 1,
						}),
					),
				)
				.pipe(
					Effect.provideService(Clock.Clock, {
						currentTimeMillis: Effect.sync(() => reads++ * 2),
						currentTimeMillisUnsafe: () => reads++ * 2,
						currentTimeNanos: clock.currentTimeNanos,
						currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
						monotonicTimeNanos: clock.monotonicTimeNanos,
						monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
						sleep: (duration) => clock.sleep(duration),
					}),
				);
			expect(timed.status).toBe("unknown");
			expect(timed.reasons).toEqual([
				"timeout",
			]);
			const resumed = yield* graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "operations",
						cursor: timed.nextCursor,
					}),
				),
			);
			expect(resumed.status).toBe("yes");
			expect(resumed.operations).toHaveLength(1);
		}),
	);
});
