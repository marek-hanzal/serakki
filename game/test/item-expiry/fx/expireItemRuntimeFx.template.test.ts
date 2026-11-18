import { Effect } from "effect";
import { expect, it } from "vitest";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
it("uses the timer attempt's Board origin when its owner did not exist in the earlier snapshot", async () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			atmosphereUid: U.atmosphere,
			uid: 601,
			mask: [],
			title: "Empty",
			width: 2,
			height: 2,
			board: [],
		},
	];
	const line = createLine({
		uid: 602,
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "space-reset",
									spaceUid: 601,
								},
							],
						},
					],
				},
			],
		},
	});
	config.items[U.forge].interval = [
		...(config.items[U.forge].interval ?? []).filter((timer) => timer.uid !== 603),
		{
			uid: 603,
			intervalMs: 100,
			...(line.outcome ?? {
				type: "sequence",
				outcome: [],
			}),
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDropFixtureFx(config),
					earlier = fixture.readCheckpointFn();
				expect(earlier.state.items).toEqual([]);
				const owner = fixture.spawnFn(U.forge, 0);
				for (let i = 0; i < 6; i++)
					fixture.spawnFn(U.water, 1 + (i % 3), Math.floor(i / 3));
				fixture.spawnFn(U.tool, 4, 1);
				fixture.spawnFn(U.tool, 0, 1);
				expect(
					fixture.readCheckpointFn().state.items.some(({ id }) => id === owner.id),
				).toBe(true);
				fixture.resultFn(
					fixture.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}),
				);
				const after = fixture.readCheckpointFn();
				expect(after.state.items).toEqual([]);
				expect(after.state.spaces).toEqual([
					{
						id: owner.location.space,
						ownerId: 0,
						creatingDef: U.home,
						activeDef: 601,
					},
				]);
			}),
		),
	);
});
