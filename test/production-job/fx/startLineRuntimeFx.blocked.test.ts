import { GameRandomFx } from "~/game-random/context/GameRandomFx";
import { makeGameRandomFx } from "~/game-random/fx/makeGameRandomFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	createBlockedStartFixture,
	type Blocker,
	BlockedUids,
	BlockedIds,
} from "./startLineRuntimeFx.blocked.test/fixture";

describe("blocked start attempts", () => {
	it.each<Blocker>([
		"missing-input",
		"rule",
	])("preserves Board stock and randomness on %s rejection", (blocker) => {
		const { config, runtime } = createBlockedStartFixture(blocker);
		const snapshot = structuredClone(runtime);
		const expectedRandom = [
			1,
			2,
			3,
			4,
		];
		const capsule = Effect.runSync(
			makeGameRandomFx([
				1,
				2,
				3,
				4,
			]),
		);
		const result = Effect.runSync(
			Effect.gen(function* () {
				const props = {
					ownerItemId: BlockedIds.owner,
					productionUid: BlockedUids.blocked,
					runtime,
				};
				const first = yield* startLineRuntimeFx(props).pipe(Effect.result);
				const retry = yield* startLineRuntimeFx(props).pipe(Effect.result);
				const random = yield* capsule.readState;
				const later = yield* startLineRuntimeFx({
					ownerItemId: BlockedIds.owner,
					productionUid: BlockedUids.ready,
					runtime,
				});
				return {
					first,
					retry,
					random,
					later,
				};
			}).pipe(
				Effect.provideService(GameRandomFx, capsule),
				Effect.provideService(Random.Random, capsule.random),
				useGameFx({
					config,
					checkpoint: {
						sequence: 0,
						identityCursor: BlockedIds.supplyRevision,
						random: [
							1,
							2,
							3,
							4,
						],
						state: fromRuntimeFn({
							runtime,
						}),
					},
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
		expect(result.random).toEqual(expectedRandom);
		expect(result.later.runtime.jobs).toHaveLength(1);
		expect(result.later.runtime.items.find(({ id }) => id === BlockedIds.buffer)).toEqual(
			snapshot.items.find(({ id }) => id === BlockedIds.buffer),
		);
	});
});
