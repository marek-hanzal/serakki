import { Effect } from "effect";
import { expect, it } from "vitest";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";
import {
	placementTestConfig,
	PlacementTestUids as U,
	configuredDrop,
} from "../support/placementTestConfig";

it("orders locations by Manhattan distance and scan-order ties", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = structuredClone(placementTestConfig);
				const home = config.spaces.find(({ uid }) => uid === U.home)!;
				home.width = 4;
				home.height = 5;
				const cells = [
					[
						3,
						3,
					],
					[
						2,
						1,
					],
					[
						0,
						1,
					],
					[
						1,
						4,
					],
					[
						1,
						0,
					],
					[
						1,
						1,
					],
				];
				home.mask = [];
				for (let y = 0; y < home.height; y++)
					for (let x = 0; x < home.width; x++)
						if (!cells.some(([cx, cy]) => cx === x && cy === y))
							home.mask.push({
								x,
								y,
							});
				const fixture = yield* createPlacementFixtureFx({
					config,
					outcome: [
						configuredDrop({
							itemUid: U.boardOnly,
							placement: "drop",
							quantity: 5,
						}),
					],
				});
				fixture.spawnFn(U.origin, 1, 1);
				const before = fixture.readCheckpointFn();
				expect(fixture.stepFn().outcome.kind).toBe("ok");
				const after = fixture.readCheckpointFn();
				expect(
					after.state.items
						.filter(({ itemUid }) => itemUid === U.boardOnly)
						.map(({ location }) => location.position),
				).toEqual([
					{
						x: 1,
						y: 0,
					},
					{
						x: 0,
						y: 1,
					},
					{
						x: 2,
						y: 1,
					},
					{
						x: 1,
						y: 4,
					},
					{
						x: 3,
						y: 3,
					},
				]);
				expect(after.random).toEqual(before.random);
				expect(after.identityCursor).toBe(before.identityCursor + 10);
			}),
		),
	);
});
