import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";
import {
	PlacementTestUids as U,
	boardLocation,
	configuredDrop,
} from "../support/placementTestConfig";

describe("C++ drop placement transition", () => {
	it("does not consume randomness for configured-origin drop placement", async () => {
		await Effect.runPromise(
			Effect.scoped(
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
					const before = fixture.readCheckpointFn();
					expect(fixture.stepFn().outcome.kind).toBe("ok");
					const after = fixture.readCheckpointFn();
					expect(after.random).toEqual(before.random);
					expect(after.identityCursor).toBe(before.identityCursor + 2);
				}),
			),
		);
	});
	it("uses a fresh random board origin for every quantity unit in a ranged drop", async () => {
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
					expect(fixture.stepFn().outcome.kind).toBe("ok");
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
		expect(await Effect.runPromise(runFn())).toEqual(await Effect.runPromise(runFn()));
	});
	it("serializes two due drops competing for the last board cell", async () => {
		await Effect.runPromise(
			Effect.scoped(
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
					expect(fixture.stepFn().outcome.kind).toBe("ok");
					const after = fixture.readCheckpointFn();
					expect(
						after.state.items.filter(({ itemUid }) => itemUid === U.boardOnly),
					).toHaveLength(1);
					expect(after.random).toEqual(before.random);
					expect(after.identityCursor).toBe(before.identityCursor + 2);
				}),
			),
		);
	});
});
