import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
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

it.effect("blocks a hidden Action without losing accepted work", () =>
	Effect.gen(function* () {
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
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(authored),
		});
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
		engine.spawnFn(U.water, 1, 0, owner.location.space);
		const before = engine.readCheckpointFn();
		expect(engine.commandFn(activate).outcome).toMatchObject({
			kind: "error",
			error: {
				code: EngineErrorCode.ActionLineUnavailableError,
			},
		});
		expect(engine.readCheckpointFn()).toEqual(before);
		engine.resultFn(engine.advanceFn(10));
		expect(engine.readCheckpointFn().state.jobs).toEqual([]);
		const blocker = engine
			.readCheckpointFn()
			.state.items.find(({ itemUid }) => itemUid === U.water);
		if (blocker === undefined) throw new Error("Action fixture lost its blocker.");
		engine.resultFn(engine.removeFn(blocker.id));
		expect(engine.commandFn(activate).outcome.kind).toBe("ok");
		expect(engine.readCheckpointFn().state.jobs[0]?.productionUid).toBe(lineUid);
	}),
);
