import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

const U = {
	owner: 11,
	peer: 12,
	home: 21,
	empty: 601,
	reset: 603,
} as const;

it.effect(
	"uses the timer attempt's Board origin when its owner did not exist in the earlier snapshot",
	() =>
		Effect.gen(function* () {
			const fixture = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(
					createTestConfigFn({
						start: {
							timeOfDayMs: 43_200_000,
							currentSpaceUid: U.home,
							initialSpaceUids: [
								U.home,
							],
						},
						items: [
							{
								uid: U.owner,
								interval: [
									{
										uid: U.reset,
										intervalMs: 100,
										type: "sequence",
										outcome: [
											{
												type: "space-reset",
												spaceUid: U.empty,
											},
										],
									},
								],
							},
							{
								uid: U.peer,
							},
						],
						spaces: [
							{
								uid: U.home,
								width: 5,
								height: 2,
							},
							{
								uid: U.empty,
								width: 2,
								height: 2,
							},
						],
					}),
				),
			});
			expect(fixture.readCheckpointFn().state.items).toEqual([]);
			const owner = fixture.spawnFn(U.owner, 0);
			for (let x = 1; x < 5; x++) fixture.spawnFn(U.peer, x, x % 2);
			fixture.resultFn(fixture.advanceFn());
			const after = fixture.readCheckpointFn();
			expect(after.state.items).toEqual([]);
			expect(after.state.spaces).toEqual([
				{
					id: owner.location.space,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: U.empty,
				},
			]);
		}),
);
