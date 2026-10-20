import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { Effect, Result, Random } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	boardLocation,
	configuredDrop,
	placementTestConfig,
} from "~test/item-placement/support/placementTestConfig";
import { placeDropForTestFx } from "~test/item-placement/support/placeDropForTestFx";

const requirePlacement = <Value>(value: Value | undefined): Value => {
	expect(value).toBeDefined();
	if (value === undefined) {
		throw new Error("Expected configured drop to be placed.");
	}

	return value;
};

describe("drop placement transition", () => {
	it("does not consume randomness for configured-origin drop placement", () => {
		const nextRandom = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "runtime:origin",
					itemUid: "origin",
					location: boardLocation(0),
				});
				yield* placeDropForTestFx({
					drop: configuredDrop({
						itemId: "board-only",
						placement: "drop",
						quantity: 1,
					}),
					originItemId: "runtime:origin",
				});
				return yield* Random.next;
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.75,
						0.25,
					]),
				),
				useGameFx({
					config: placementTestConfig,
				}),
			),
		);

		expect(nextRandom).toBe(0.75);
	});

	it("uses a fresh random board origin for every quantity unit in a ranged drop", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "runtime:origin",
					itemUid: "origin",
					location: boardLocation(0),
				});
				const placement = yield* placeDropForTestFx({
					drop: {
						...configuredDrop({
							itemId: "board-only",
							placement: "random",
							quantity: 2,
						}),
						quantity: {
							min: 2,
							max: 3,
						},
					},
					originItemId: "runtime:origin",
				});
				const nextRandom = yield* Random.next;

				return {
					nextRandom,
					placement,
				};
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0,
						0.75,
						0.25,
						0.5,
					]),
				),
				useGameFx({
					config: placementTestConfig,
				}),
			),
		);

		const placement = requirePlacement(result.placement);

		expect(placement.placement.spawn).toEqual([
			expect.objectContaining({
				location: boardLocation(3),
			}),
			expect.objectContaining({
				location: boardLocation(1),
			}),
		]);
		expect(result.nextRandom).toBe(0.5);
	});

	it("serializes concurrent drops competing for the last board cell", async () => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "runtime:origin",
					itemUid: "origin",
					location: boardLocation(0),
				});
				for (const x of [
					2,
					3,
				]) {
					yield* spawnItemFx({
						id: `runtime:blocker:${x}`,
						itemUid: "blocker",
						location: boardLocation(x),
					});
				}
				const drop = configuredDrop({
					itemId: "board-only",
					placement: "drop",
					quantity: 1,
				});
				const attempts = yield* Effect.all(
					[
						Effect.result(
							placeDropForTestFx({
								drop,
								originItemId: "runtime:origin",
							}),
						),
						Effect.result(
							placeDropForTestFx({
								drop,
								originItemId: "runtime:origin",
							}),
						),
					],
					{
						concurrency: "unbounded",
					},
				);
				const runtime = yield* readRuntimeFx();

				return {
					attempts,
					runtime,
				};
			}).pipe(
				useGameFx({
					config: placementTestConfig,
				}),
			),
		);

		expect(result.attempts.filter(Result.isSuccess)).toHaveLength(1);
		expect(result.attempts.filter(Result.isFailure)).toHaveLength(1);
		expect(result.runtime.items.filter((item) => item.item.uid === "board-only")).toHaveLength(
			1,
		);
	});
});
