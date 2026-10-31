import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { attemptQueuedLineStartFx } from "~/production-job/fx/attemptQueuedLineStartFx";
import { useGameFx } from "~test/support/useGameFx";
import { config, prepareCapacityStartFx } from "./attemptQueuedLineStartFx.capacity.test/fixture";

it("keeps a final-unit payer and its buffers when no reaction is authored, without claiming Board capacity", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* prepareCapacityStartFx;
			const original = structuredClone(before);
			const request = before.jobQueue[0];
			const started = yield* attemptQueuedLineStartFx({
				requestId: request.id,
				runtime: before,
			});
			expect(started.type).toBe("started");
			expect(before).toEqual(original);
			expect(started.runtime.items.find((item) => item.id === "payer")?.remainingUnits).toBe(
				0,
			);
			expect(
				started.runtime.items
					.filter((item) => item.id.startsWith("buffer:"))
					.map((item) => item.location.scope),
			).toEqual([
				"input",
				"input",
			]);
			expect(started.runtime.jobs).toMatchObject([
				{
					ownerItemId: "consumer",
					durationMs: 5000,
				},
			]);
			expect(started.runtime.jobQueue).toEqual(before.jobQueue.slice(1));
			expect(yield* Random.next).toBe(
				Effect.runSync(Random.next.pipe(Random.withSeed("capacity-zero"))),
			);
		}).pipe(
			Random.withSeed("capacity-zero"),
			useGameFx({
				config,
			}),
		),
	);
});
