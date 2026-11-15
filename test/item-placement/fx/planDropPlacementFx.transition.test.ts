import { Effect, Result, Random } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { makeGameRandomFx } from "~/game-random/fx/makeGameRandomFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	PlacementTestUids as U,
	boardLocation,
	configuredDrop,
	placementTestConfig,
} from "~test/item-placement/support/placementTestConfig";
import { placeDropForTestFx } from "~test/item-placement/support/placeDropForTestFx";
const requirePlacement = <Value>(value: Value | undefined): Value => {
	expect(value).toBeDefined();
	if (value === undefined) throw new Error("Expected configured drop to be placed.");
	return value;
};
describe("drop placement transition", () => {
	it("does not consume randomness for configured-origin drop placement", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* spawnItemFx({
					itemUid: U.origin,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const store = yield* RuntimeStoreFx;
				const before = yield* store.readCheckpoint;
				yield* placeDropForTestFx({
					drop: configuredDrop({
						itemUid: U.boardOnly,
						placement: "drop",
						quantity: 1,
					}),
					originItemId: origin.id,
				});
				const after = yield* store.readCheckpoint;
				expect(after.random).toEqual(before.random);
				expect(after.identityCursor).toBe(before.identityCursor + 2);
			}).pipe(
				useGameFx({
					config: placementTestConfig,
				}),
			),
		);
	});
	it("uses a fresh random board origin for every quantity unit in a ranged drop", () => {
		// The world stream selects quantity2, then distinct Board origins3 and1.
		const initial = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* spawnItemFx({
					itemUid: U.origin,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				return {
					origin,
					checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config: placementTestConfig,
					random: [
						0,
						1,
						0x90001,
						0x40200,
					],
				}),
			),
		);
		const runFn = () =>
			Effect.runSync(
				Effect.gen(function* () {
					const store = yield* RuntimeStoreFx;
					const expected = yield* makeGameRandomFx(initial.checkpoint.random);
					// One ranged quantity draw followed by one origin draw per unit.
					expected.random.nextDoubleUnsafe();
					expected.random.nextDoubleUnsafe();
					expected.random.nextDoubleUnsafe();
					const expectedAfterPlacement = yield* expected.readState;
					const expectedNext = expected.random.nextDoubleUnsafe();
					const placement = yield* placeDropForTestFx({
						drop: {
							...configuredDrop({
								itemUid: U.boardOnly,
								placement: "random",
								quantity: 2,
							}),
							quantity: {
								min: 2,
								max: 3,
							},
						},
						originItemId: initial.origin.id,
					});
					const afterPlacement = yield* store.readCheckpoint;
					expect(afterPlacement.random).toEqual(expectedAfterPlacement);
					expect(afterPlacement.identityCursor).toBe(
						initial.checkpoint.identityCursor + 4,
					);
					const nextRandom = yield* modifyRuntimeFx((runtime) =>
						Random.next.pipe(
							Effect.map(
								(value) =>
									[
										value,
										runtime,
										[],
									] as const,
							),
						),
					);
					expect(nextRandom).toBe(expectedNext);
					return {
						placement,
						nextRandom,
						afterPlacement,
						checkpoint: yield* store.readCheckpoint,
					};
				}).pipe(
					useGameFx({
						config: placementTestConfig,
						checkpoint: initial.checkpoint,
					}),
				),
			);
		const result = runFn();
		const placement = requirePlacement(result.placement);
		expect(placement.placement.spawn).toEqual([
			expect.objectContaining({
				location: boardLocation(3, initial.origin.location.space),
			}),
			expect.objectContaining({
				location: boardLocation(1, initial.origin.location.space),
			}),
		]);
		expect(runFn()).toEqual(result);
	});
	it("serializes concurrent drops competing for the last board cell", async () => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const origin = yield* spawnItemFx({
					itemUid: U.origin,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				for (const x of [
					2,
					3,
				])
					yield* spawnItemFx({
						itemUid: U.blocker,
						spaceUid: U.home,
						position: {
							x,
							y: 0,
						},
					});
				const store = yield* RuntimeStoreFx;
				const before = yield* store.readCheckpoint;
				const drop = configuredDrop({
					itemUid: U.boardOnly,
					placement: "drop",
					quantity: 1,
				});
				const attempts = yield* Effect.all(
					[
						Effect.result(
							placeDropForTestFx({
								drop,
								originItemId: origin.id,
							}),
						),
						Effect.result(
							placeDropForTestFx({
								drop,
								originItemId: origin.id,
							}),
						),
					],
					{
						concurrency: "unbounded",
					},
				);
				return {
					attempts,
					runtime: yield* readRuntimeFx(),
					before,
					checkpoint: yield* store.readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config: placementTestConfig,
				}),
			),
		);
		expect(result.attempts.filter(Result.isSuccess)).toHaveLength(1);
		expect(result.attempts.filter(Result.isFailure)).toHaveLength(1);
		expect(result.runtime.items.filter((item) => item.item.uid === U.boardOnly)).toHaveLength(
			1,
		);
		expect(result.checkpoint.random).toEqual(result.before.random);
		expect(result.checkpoint.identityCursor).toBe(result.before.identityCursor + 2);
	});
});
