import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Clock, Effect, Exit, Fiber } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("uses the injected clock for timeout, leaving later queries and the snapshot usable", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const graph = yield* createProjectGraphFx();
			const snapshot = yield* graph.publishFx(
				projectFn([
					[
						101,
						102,
					],
					[
						102,
						103,
					],
				]),
			);
			const live = yield* Clock.Clock;
			let reads = 0;
			const result = yield* snapshot
				.queryFx({
					kind: "path",
					from: "item:101",
					to: "item:103",
					timeoutMs: 1,
				})
				.pipe(
					Effect.provideService(Clock.Clock, {
						currentTimeMillis: Effect.sync(() => reads++ * 2),
						currentTimeMillisUnsafe: () => reads++ * 2,
						currentTimeNanos: live.currentTimeNanos,
						currentTimeNanosUnsafe: () => live.currentTimeNanosUnsafe(),
						monotonicTimeNanos: live.monotonicTimeNanos,
						monotonicTimeNanosUnsafe: () => live.monotonicTimeNanosUnsafe(),
						sleep: (duration) => live.sleep(duration),
					}),
				);
			expect(result.status).toBe("unknown");
			expect(result.reasons).toEqual([
				"timeout",
			]);
			expect(
				(yield* snapshot.queryFx({
					kind: "path",
					from: "item:101",
					to: "item:103",
				})).status,
			).toBe("yes");
		}),
	);
});
it("isolates captured revisions during overlapping requests and detaches result data", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const first = projectFn([
		[
			101,
			102,
		],
		[
			102,
			103,
		],
	]);
	const original = await Effect.runPromise(graph.publishFx(first));
	const changed = structuredClone(first);
	requireConfigItem(changed.config, 101).interactions![0] = {
		uid: 4010,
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
	const second = {
		...changed,
		revision: 2,
	};
	const query = {
		kind: "connections",
		from: "item:101",
	};
	const inFlight = Effect.runPromise(original.queryFx(query));
	const current = await Effect.runPromise(graph.publishFx(second));
	const [old, next] = await Promise.all([
		inFlight,
		Effect.runPromise(current.queryFx(query)),
	]);
	expect(old.revision).toBe(1);
	expect(old.edges[0].to).toBe("item:102");
	expect(next.revision).toBe(2);
	expect(next.edges[0].to).toBe("item:103");
	Reflect.set(next.edges[0], "to", "corrupted");
	expect((await Effect.runPromise(current.queryFx(query))).edges[0].to).toBe("item:103");
	expect((await Effect.runPromise(original.queryFx(query))).edges[0].to).toBe("item:102");
	const stale = await Effect.runPromise(
		current
			.queryFx({
				...query,
				revision: 1,
			})
			.pipe(Effect.flip),
	);
	expect(stale.reason).toBe("stale-revision");
});
it("keeps detached readers through rematerialization and same-marker replacements", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const first = projectFn([
		[
			101,
			102,
		],
	]);
	const snapshot = await Effect.runPromise(graph.publishFx(first));
	const query = {
		kind: "node",
		from: "item:101",
	};
	expect((await Effect.runPromise(snapshot.queryFx(query))).nodes[0].title).toBe("101");
	const discovered = await Effect.runPromise(
		snapshot.discoveryFx({
			kind: "connections",
			from: "item:101",
		}),
	);
	const operationIds = discovered.operations.map(({ id }) => id);
	expect(operationIds.length).toBeGreaterThan(0);
	const hydrated = await Effect.runPromise(
		snapshot.readOperationsFx({
			revision: snapshot.revision,
			snapshotId: snapshot.snapshotId,
			operationIds,
		}),
	);
	expect(hydrated.operations).toHaveLength(operationIds.length);
	expect(hydrated.issues).toEqual([]);
	const batch = await Effect.runPromise(
		snapshot.batchFx({
			queries: [
				{
					id: "a",
					query: {
						kind: "connections",
						from: "item:101",
					},
				},
			],
		}),
	);
	expect(batch.snapshotId).toBe(snapshot.snapshotId);
	const rematerialized = structuredClone(first);
	const unchanged = await Effect.runPromise(graph.publishFx(rematerialized));
	expect(unchanged.snapshotId).toBe(snapshot.snapshotId);
	requireConfigItem(rematerialized.config, 101).title = "Refreshed from disk";
	expect((await Effect.runPromise(unchanged.queryFx(query))).nodes[0].title).toBe("101");
	const replacement = await Effect.runPromise(graph.publishFx(rematerialized));
	expect(replacement.revision).toBe(snapshot.revision);
	expect(replacement.snapshotId).not.toBe(snapshot.snapshotId);
	expect((await Effect.runPromise(replacement.queryFx(query))).nodes[0].title).toBe(
		"Refreshed from disk",
	);
	expect(
		(
			await Effect.runPromise(
				replacement
					.readOperationsFx({
						revision: snapshot.revision,
						snapshotId: snapshot.snapshotId,
						operationIds,
					})
					.pipe(Effect.flip),
			)
		).reason,
	).toBe("stale-snapshot");
});
it("interrupts exploration without poisoning the reusable revision snapshot", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const graph = yield* createProjectGraphFx();
			const project = projectFn(
				Array.from(
					{
						length: 200,
					},
					(_, i) =>
						[
							101,
							20000 + i,
						] as const,
				),
			);
			const snapshot = yield* graph.publishFx(project);
			const fiber = yield* snapshot
				.queryFx({
					kind: "traverse",
					from: "item:101",
				})
				.pipe(Effect.forkChild);
			yield* Effect.yieldNow;
			yield* Fiber.interrupt(fiber);
			const exit = yield* Fiber.await(fiber);
			expect(Exit.isFailure(exit)).toBe(true);
			const next = yield* snapshot.queryFx({
				kind: "connections",
				from: "item:101",
				limit: 1000,
			});
			expect(next.edges).toHaveLength(200);
		}),
	);
});
