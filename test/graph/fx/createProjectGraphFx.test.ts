import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Clock, Effect, Exit, Fiber } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import * as encoding from "~/game-config/fn/encodeGameConfigJsonFn";
import { projectFn } from "./createProjectGraphFx.test/fixtures";
import datascript from "datascript";

afterEach(() => vi.restoreAllMocks());

it("uses the injected clock for timeout, leaving later queries and the snapshot usable", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const graph = yield* createProjectGraphFx();
			const snapshot = yield* graph.publishFx(
				projectFn([
					[
						"A",
						"B",
					],
					[
						"B",
						"C",
					],
				]),
			);
			const live = yield* Clock.Clock;
			let reads = 0;
			const result = yield* snapshot
				.queryFx({
					kind: "path",
					from: "item:A",
					to: "item:C",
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
					from: "item:A",
					to: "item:C",
				})).status,
			).toBe("yes");
		}),
	);
});
it("isolates captured revisions during overlapping requests and detaches result data", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const first = projectFn([
		[
			"A",
			"B",
		],
		[
			"B",
			"C",
		],
	]);
	const original = await Effect.runPromise(graph.publishFx(first));
	const changed = structuredClone(first);
	requireConfigItem(changed.config, "A").interactions![0] = {
		uid: "interaction:dfa87ef221d36f683c0585d5",
		on: "apply" as const,
		selector: {
			type: "item",
			itemUid: "C",
		},
		dragged: [
			{
				lineUid: "interaction-line:dfa87ef221d36f683c0585d5:dragged",
				weight: 1,
			},
		],
	};
	requireConfigItem(changed.config, "A").lines.push({
		uid: "interaction-line:dfa87ef221d36f683c0585d5:dragged",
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
	const second = {
		...changed,
		revision: 2,
	};
	const query = {
		kind: "connections",
		from: "item:A",
	};
	const inFlight = Effect.runPromise(original.queryFx(query));
	const current = await Effect.runPromise(graph.publishFx(second));
	const [old, next] = await Promise.all([
		inFlight,
		Effect.runPromise(current.queryFx(query)),
	]);
	expect(old.revision).toBe(1);
	expect(old.edges[0].to).toBe("item:B");
	expect(next.revision).toBe(2);
	expect(next.edges[0].to).toBe("item:C");
	Reflect.set(next.edges[0], "to", "corrupted");
	expect((await Effect.runPromise(current.queryFx(query))).edges[0].to).toBe("item:C");
	expect((await Effect.runPromise(original.queryFx(query))).edges[0].to).toBe("item:B");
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
it("admits content once for bound reads, reuses rematerializations and detects same-marker replacements", async () => {
	const init = vi.spyOn(datascript, "init_db");
	const encode = vi.spyOn(encoding, "encodeGameConfigJsonFn");
	const graph = await Effect.runPromise(createProjectGraphFx());
	const first = projectFn([
		[
			"A",
			"B",
		],
	]);
	const snapshot = await Effect.runPromise(graph.publishFx(first));
	const query = {
		kind: "node",
		from: "item:A",
	};
	expect((await Effect.runPromise(snapshot.queryFx(query))).nodes[0].title).toBe("A");
	const discovered = await Effect.runPromise(
		snapshot.discoveryFx({
			kind: "connections",
			from: "item:A",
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
						from: "item:A",
					},
				},
			],
		}),
	);
	expect(batch.snapshotId).toBe(snapshot.snapshotId);
	// Delegating spies retain real serialization and DataScript; only publication may repeat them.
	expect(encode).toHaveBeenCalledTimes(1);
	expect(init).toHaveBeenCalledTimes(1);
	const rematerialized = structuredClone(first);
	const unchanged = await Effect.runPromise(graph.publishFx(rematerialized));
	expect(unchanged.snapshotId).toBe(snapshot.snapshotId);
	expect(init).toHaveBeenCalledTimes(1);
	requireConfigItem(rematerialized.config, "A").title = "Refreshed from disk";
	expect((await Effect.runPromise(unchanged.queryFx(query))).nodes[0].title).toBe("A");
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
	expect(init).toHaveBeenCalledTimes(2);
	await Effect.runPromise(
		graph.publishFx({
			...rematerialized,
			revision: 2,
		}),
	);
	expect(init).toHaveBeenCalledTimes(3);
	expect(encode).toHaveBeenCalledTimes(4);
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
							"A",
							`B${i}`,
						] as const,
				),
			);
			const snapshot = yield* graph.publishFx(project);
			const fiber = yield* snapshot
				.queryFx({
					kind: "traverse",
					from: "item:A",
				})
				.pipe(Effect.forkChild);
			yield* Effect.yieldNow;
			yield* Fiber.interrupt(fiber);
			const exit = yield* Fiber.await(fiber);
			expect(Exit.isFailure(exit)).toBe(true);
			const next = yield* snapshot.queryFx({
				kind: "connections",
				from: "item:A",
				limit: 1000,
			});
			expect(next.edges).toHaveLength(200);
		}),
	);
});
