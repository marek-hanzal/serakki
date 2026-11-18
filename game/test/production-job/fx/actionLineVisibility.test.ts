import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";

const lineUid = 201;
const visibleUid = 301;
const visibleRootUid = 302;
const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	items: {
		...base.items,
		[U.forge]: {
			...base.items[U.forge],
			trigger: "action",

			production: {
				lines: [
					{
						uid: lineUid,
						title: "Selected",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1_000,
						ui: "default",
						visible: visibleUid,
					},
				],
			},
			conditions: [
				...timeConditions({
					daytime: 1001,
					daytimeRuleSet: 1002,
					nighttime: 1003,
					nighttimeRuleSet: 1004,
				}).conditions,
				{
					uid: visibleUid,
					title: "Visibility gate",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: visibleRootUid,
						title: "Visibility gate",
						children: [
							{
								type: "range",
								min: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.water,
									},
								},
								not: false,
							},
						],
						not: true,
					},
				},
			],
		},
	},
});

it("blocks a hidden Action without losing accepted work", async () => {
	const authored = structuredClone(config);
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Action fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(authored),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = engine.readCheckpointFn().state.items[0];
				if (owner === undefined) throw new Error("Action fixture lost its owner.");
				const activate = {
					op: "item.activate" as const,
					payload: {
						origin: {
							kind: "tool",
						},
						item: {
							itemId: owner.id,
							itemUid: owner.itemUid,
							location: owner.location,
						},
					},
				};
				expect(engine.commandFn(activate).outcome.kind).toBe("ok");
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.water,
							origin: {
								space: owner.location.space,
								position: {
									x: 1,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				expect(engine.commandFn(activate).outcome).toMatchObject({
					kind: "error",
					error: {
						code: EngineErrorCode.ActionLineUnavailableError,
					},
				});
				expect(engine.readCheckpointFn()).toEqual(before);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 10,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				const blocker = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.water);
				if (blocker === undefined) throw new Error("Action fixture lost its blocker.");
				expect(
					engine.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: blocker.id,
								revision: blocker.revision,
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.commandFn(activate).outcome.kind).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs[0]?.productionUid).toBe(lineUid);
			}),
		),
	);
});
