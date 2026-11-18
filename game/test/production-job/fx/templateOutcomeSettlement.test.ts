import { Effect } from "effect";
import { expect, it } from "vitest";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
it("commits a production template reset and discards the paid Job and all Board stock", async () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			atmosphereUid: U.atmosphere,
			uid: 201,
			mask: [],
			title: "Empty",
			width: 2,
			height: 2,
			board: [],
		},
	];
	config.items[U.forge]!.production!.lines[0]!.outcome = {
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
								spaceUid: 201,
							},
						],
					},
				],
			},
		],
	};
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Paid reset fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		...Array.from(
			{
				length: 6,
			},
			(_, index) => ({
				itemUid: U.water,
				x: 1 + (index % 3),
				y: Math.floor(index / 3),
			}),
		),
		{
			itemUid: U.tool,
			x: 4,
			y: 1,
		},
		{
			itemUid: U.tool,
			x: 0,
			y: 1,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined) throw new Error("Paid reset fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toHaveLength(1);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 50,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state).toMatchObject({
					items: [],
					jobs: [],
					spaces: [
						{
							id: owner.location.space,
							ownerId: 0,
							creatingDef: U.home,
							activeDef: 201,
						},
					],
				});
			}),
		),
	);
});
