import { Effect } from "effect";
import { expect, it } from "vitest";
import { createPlacementFixtureFx } from "../support/createPlacementFixtureFx";
import {
	placementTestConfig,
	PlacementTestUids as U,
	configuredDrop,
} from "../support/placementTestConfig";

it.each([
	{
		name: "Manhattan rather than gameplay distance",
		origin: {
			x: 0,
			y: 0,
		},
		cells: [
			[
				2,
				2,
			],
			[
				0,
				3,
			],
		],
	},
	{
		name: "row before column",
		origin: {
			x: 1,
			y: 1,
		},
		cells: [
			[
				0,
				1,
			],
			[
				1,
				0,
			],
		],
	},
	{
		name: "column after equal rows",
		origin: {
			x: 1,
			y: 1,
		},
		cells: [
			[
				2,
				1,
			],
			[
				0,
				1,
			],
		],
	},
])("selects by $name", async ({ origin, cells }) => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = structuredClone(placementTestConfig);
				const home = config.spaces.find(({ uid }) => uid === U.home)!;
				home.width = 4;
				home.height = 4;
				home.mask = [];
				for (let y = 0; y < home.height; y++)
					for (let x = 0; x < home.width; x++)
						if (
							!(origin.x === x && origin.y === y) &&
							!cells.some(([cx, cy]) => cx === x && cy === y)
						)
							home.mask.push({
								x,
								y,
							});
				const beforeConfig = structuredClone(config);
				const fixture = yield* createPlacementFixtureFx({
					config,
					outcome: [
						configuredDrop({
							itemUid: U.boardOnly,
							placement: "drop",
							quantity: 1,
						}),
					],
				});
				fixture.spawnFn(U.origin, origin.x, origin.y);
				const before = fixture.readCheckpointFn();
				expect(fixture.stepFn().outcome.kind).toBe("ok");
				const after = fixture.readCheckpointFn();
				expect(
					after.state.items.find(({ itemUid }) => itemUid === U.boardOnly)?.location
						.position,
				).toEqual({
					x: cells[1][0],
					y: cells[1][1],
				});
				expect(after.random).toEqual(before.random);
				expect(config).toEqual(beforeConfig);
			}),
		),
	);
});
