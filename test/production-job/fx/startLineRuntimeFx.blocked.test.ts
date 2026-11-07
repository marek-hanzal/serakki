import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { createBlockedStartFixture, type Blocker } from "./startLineRuntimeFx.blocked.test/fixture";

describe("blocked start attempts", () => {
	it.each<Blocker>([
		"missing-input",
		"rule",
	])("preserves Board stock and randomness on %s rejection", (blocker) => {
		const { config, runtime } = createBlockedStartFixture(blocker);
		const snapshot = structuredClone(runtime);
		const expectedRandom = Effect.runSync(Random.next.pipe(Random.withSeed("start-probes")));
		const result = Effect.runSync(
			Effect.gen(function* () {
				const props = {
					ownerItemId: "owner",
					productionUid: "blocked",
					runtime,
				};
				const first = yield* startLineRuntimeFx(props).pipe(Effect.result);
				const retry = yield* startLineRuntimeFx(props).pipe(Effect.result);
				const random = yield* Random.next;
				const later = yield* startLineRuntimeFx({
					ownerItemId: "owner",
					productionUid: "ready",
					runtime,
				});
				return {
					first,
					retry,
					random,
					later,
				};
			}).pipe(
				Random.withSeed("start-probes"),
				useGameFx({
					config,
				}),
			),
		);
		for (const attempt of [
			result.first,
			result.retry,
		])
			expect(attempt).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
				},
			});
		expect(runtime).toEqual(snapshot);
		expect(result.random).toBe(expectedRandom);
		expect(result.later.runtime.jobs).toHaveLength(1);
		expect(result.later.runtime.items.find(({ id }) => id === "buffer")).toEqual(
			snapshot.items.find(({ id }) => id === "buffer"),
		);
	});
});
