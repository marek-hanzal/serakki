import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { describe } from "vitest";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";
import {
	PlacementTestUids as U,
	boardLocation,
	configuredDrop,
} from "../support/placementTestConfig";

describe("C++ drop placement transition", () => {
	it.effect("uses a fresh random board origin for every quantity unit in a ranged drop", () => {
		const runFn = () =>
			Effect.scoped(
				Effect.gen(function* () {
					const setup = yield* createPlacementFixtureFx({
						outcome: [
							{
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
						],
					});
					const origin = setup.spawnFn(U.origin, 0),
						checkpoint = setup.readCheckpointFn();
					checkpoint.random = [
						0,
						1,
						0x90001,
						0x40200,
					];
					const fixture = yield* createPlacementFixtureFx({
						config: serializeGameConfigFn(setup.config),
						checkpoint,
					});
					expect(fixture.advanceFn().outcome.kind).toBe("ok");
					const after = fixture.readCheckpointFn();
					expect(
						after.state.items
							.filter(({ itemUid }) => itemUid === U.boardOnly)
							.map(({ location }) => location),
					).toEqual([
						boardLocation(3, origin.location.space),
						boardLocation(1, origin.location.space),
					]);
					expect(after.random).toEqual([
						3898149633,
						840174081,
						974129665,
						537396802,
					]);
					expect(after.identityCursor).toBe(checkpoint.identityCursor + 4);
					return after;
				}),
			);
		return Effect.gen(function* () {
			expect(yield* runFn()).toEqual(yield* runFn());
		});
	});
	it.effect("serializes two due drops competing for the last board cell", () =>
		Effect.gen(function* () {
			const fixture = yield* createPlacementFixtureFx({
				outcome: [
					configuredDrop({
						itemUid: U.boardOnly,
						placement: "drop",
						quantity: 1,
					}),
				],
			});
			fixture.spawnFn(U.origin, 0);
			fixture.spawnFn(U.origin, 2);
			fixture.spawnFn(U.blocker, 3);
			const before = fixture.readCheckpointFn();
			expect(fixture.advanceFn().outcome.kind).toBe("ok");
			const after = fixture.readCheckpointFn();
			expect(after.state.items.filter(({ itemUid }) => itemUid === U.boardOnly)).toHaveLength(
				1,
			);
			expect(after.random).toEqual(before.random);
			expect(after.identityCursor).toBe(before.identityCursor + 2);
		}),
	);
});
