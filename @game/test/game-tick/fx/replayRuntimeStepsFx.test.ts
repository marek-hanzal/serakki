import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it.effect("erases a Job started earlier in the same commit when a later step resets its Space", () =>
	Effect.gen(function* () {
		const base = createJobTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			spaces: [
				...base.spaces,
				{
					uid: 201,
					title: "Empty",
					width: 10,
					height: 10,
					board: [],
					atmosphereUid: U.atmosphere,
				},
			],
			items: {
				...base.items,
				[U.forge]: {
					...base.items[U.forge],
					interval: [
						{
							uid: 211,
							intervalMs: 100,
							type: "sequence",
							outcome: [
								{
									type: "order",
									target: {
										type: "self",
									},
									productionUid: 301,
								},
							],
						},
					],
					production: {
						lines: [
							{
								uid: 301,
								title: "Reset",
								input: [],
								runtimeMs: 1000,
								outcome: {
									type: "sequence",
									outcome: [
										{
											type: "space-reset",
											spaceUid: 201,
										},
									],
								},
							},
						],
					},
				},
			},
		});
		const home = config.spaces.find(({ uid }) => uid === U.home);
		if (home === undefined) throw new Error("Reset fixture lost its home.");
		home.board = [
			{
				itemUid: U.forge,
				x: 0,
				y: 0,
			},
			{
				itemUid: U.forge,
				x: 1,
				y: 0,
			},
		];
		const prepared = prepareGameConfigFn(config);
		const initial = yield* createStartedEngineFixtureFx({
			config: prepared,
		});
		const owner = initial
			.readCheckpointFn()
			.state.items.find(({ location }) => location.position.x === 1);
		if (owner === undefined) throw new Error("Reset fixture lost its paid owner.");
		initial.resultFn(initial.startLineFn(owner.id, 301));
		const paid = initial.readCheckpointFn();
		const job = paid.state.jobs[0];
		if (job === undefined) throw new Error("Reset fixture has no paid Job.");
		const restored = yield* createEngineFixtureFx({
			config: prepared,
			initial: {
				kind: "restore",
				checkpoint: {
					...paid,
					state: {
						...paid.state,
						jobs: [
							{
								...job,
								remainingMs: 200,
							},
						],
					},
				},
			},
		});
		const reply = restored.advanceFn(2);
		expect(reply.outcome.kind).toBe("ok");
		const final = restored.readCheckpointFn();
		expect(final.state).toMatchObject({
			items: [],
			jobs: [],
			spaces: [
				{
					id: owner.location.space,
					creatingDef: U.home,
					activeDef: 201,
				},
			],
		});
		expect(paid.state.items).toHaveLength(2);
		expect(paid.state.jobs).toEqual([
			job,
		]);
	}),
);
