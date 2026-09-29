import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { attemptQueuedLineStartFx } from "~/production-job/fx/attemptQueuedLineStartFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { useGameFx } from "~test/support/useGameFx";
import { config, prepareCapacityStartFx } from "./attemptQueuedLineStartFx.capacity.test/fixture";

it("keeps a capacity-blocked final-unit start atomic and retries the same request when space is freed", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* prepareCapacityStartFx;
			const original = structuredClone(before);
			const request = before.jobQueue[0];
			for (let attempt = 0; attempt < 2; attempt += 1) {
				const result = yield* attemptQueuedLineStartFx({
					requestId: request.id,
					runtime: before,
				});
				expect(result).toMatchObject({
					type: "blocked",
					error: {
						_tag: "PlacementUnavailableError",
						reason: "board:full",
					},
				});
				expect(result.runtime).toBe(before);
				expect(result).not.toHaveProperty("facts");
			}
			expect(before).toEqual(original);
			expect(yield* Random.next).toBe(
				Effect.runSync(Random.next.pipe(Random.withSeed("capacity-retry"))),
			);
			const available = {
				...before,
				items: before.items.filter((item) => item.id !== "independent"),
				jobQueue: [
					request,
				],
			};
			const retried = yield* attemptQueuedLineStartFx({
				requestId: request.id,
				runtime: available,
			});
			expect(retried.type).toBe("started");
			expect(retried.runtime.jobQueue).toEqual([]);
			expect(retried.runtime.items.some((item) => item.id === "payer")).toBe(false);
			for (const id of [
				"buffer:1",
				"buffer:2",
			]) {
				expect(retried.runtime.items.find((item) => item.id === id)?.location.scope).toBe(
					"board",
				);
			}
		}).pipe(
			Random.withSeed("capacity-retry"),
			useGameFx({
				config,
			}),
		),
	);
});

it("lets an independent owner progress while the older capacity-blocked request remains queued", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* prepareCapacityStartFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const after = yield* readRuntimeFx();
			expect(after.jobs.map((job) => job.ownerItemId)).toEqual([
				"independent",
			]);
			expect(after.jobQueue).toEqual([
				before.jobQueue[0],
			]);
			expect(after.items).toEqual(before.items);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("does not fail-stop a live session loaded with the same capacity-blocked queue", async () => {
	const state = Effect.runSync(
		prepareCapacityStartFx.pipe(
			Effect.map((runtime) =>
				fromRuntimeFn({
					runtime,
				}),
			),
			useGameFx({
				config,
			}),
		),
	);
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		state,
		tickIntervalMs: 5,
	});
	try {
		await expect
			.poll(() => {
				const fatal = session.getFatalErrorFn();
				if (fatal !== null) throw fatal;
				return session
					.getSnapshotFn()
					.jobs.some((job) => job.ownerItemId === "independent");
			})
			.toBe(true);
		expect(session.getFatalErrorFn()).toBeNull();
		expect(session.getSnapshotFn().jobQueue).toMatchObject([
			{
				ownerItemId: "consumer",
			},
		]);
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
