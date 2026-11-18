import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	multiSpaceTestConfig,
	MultiSpaceTestUids as U,
} from "~test/space/support/multiSpaceTestConfig";
const intervalUid = 302;
const phaseUid = 303;
const energyUid = 304;
const config = GameConfigSchema.parse({
	...multiSpaceTestConfig,
	counters: [
		{
			uid: energyUid,
			title: "Energy",
		},
	],
	items: {
		...multiSpaceTestConfig.items,
		[U.worker]: {
			...multiSpaceTestConfig.items[U.worker],
			production: {
				lines: [
					{
						...multiSpaceTestConfig.items[U.worker]!.production?.lines[0],
						runtimeMs: 100_000,
					},
				],
			},
			interval: [
				{
					uid: intervalUid,
					intervalMs: 100,
					type: "sequence",
					outcome: [],
				},
				{
					uid: phaseUid,
					intervalMs: 100000,
					type: "sequence",
					outcome: [],
				},
			],
			counters: [
				{
					uid: energyUid,
					min: 0,
					max: 10,
					initial: 10,
				},
			],
		},
	},
});

const setupFx = Effect.fn(function* () {
	const current = structuredClone(config);
	current.start.initialSpaceUids = [
		U.home,
		U.room2,
	];
	for (const uid of [
		U.home,
		U.room2,
	]) {
		const room = current.spaces.find((space) => space.uid === uid);
		if (room === undefined) throw new Error("Cadence fixture lost a room.");
		room.board = [
			{
				itemUid: U.worker,
				x: 0,
				y: 0,
			},
		];
	}
	const prepared = prepareGameConfigFn(current);
	const engine = yield* createEngineFixtureFx({
		config: prepared,
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const owners = engine.readCheckpointFn().state.items;
	for (const owner of owners)
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: owner.id,
					productionUid: U.run,
				},
			}).outcome.kind,
		).toBe("ok");
	return {
		engine,
		owners,
		prepared,
		checkpoint: engine.readCheckpointFn(),
	};
});
it("credits every initialized room exactly once per fixed step", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, owners } = yield* setupFx();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 5,
						},
					}).outcome.kind,
				).toBe("ok");
				const { state } = engine.readCheckpointFn();
				for (const owner of owners) {
					expect(
						state.jobs.find(({ ownerItemId }) => ownerItemId === owner.id)?.remainingMs,
					).toBe(99500);
					expect(state.items.find(({ id }) => id === owner.id)?.schedule).toEqual({
						[intervalUid]: {
							remainingMs: 100,
						},
						[phaseUid]: {
							remainingMs: 99500,
						},
					});
					expect(
						state.items.find(({ id }) => id === owner.id)?.counters?.[energyUid],
					).toEqual({
						min: 0,
						max: 10,
						value: 10,
					});
				}
				expect(state.time).toBe(720.1875);
			}),
		),
	);
});
it("preserves all-room progress through JSON save/load and navigation", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, owners, prepared, checkpoint } = yield* setupFx();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 7,
						},
					}).outcome.kind,
				).toBe("ok");
				const saved = engine.readCheckpointFn();
				const loaded = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: saved,
					},
				});
				expect(loaded.readCheckpointFn()).toEqual(saved);
				expect(
					loaded.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 18,
						},
					}).outcome.kind,
				).toBe("ok");
				const resumed = loaded.readCheckpointFn();
				const grouped = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(
					grouped.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 25,
						},
					}).outcome.kind,
				).toBe("ok");
				const whole = grouped.readCheckpointFn();
				expect(resumed.state).toEqual(whole.state);
				expect(resumed.random).toEqual(whole.random);
				expect(resumed.identityCursor).toBe(whole.identityCursor);
				expect(resumed.sequence).toBe(whole.sequence + 1);
				const remote = resumed.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room2,
				);
				if (remote === undefined) throw new Error("Cadence fixture lost its remote room.");
				expect(
					loaded.commandFn({
						op: "studio.showSpace",
						payload: {
							space: remote.id,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					loaded.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const entered = loaded.readCheckpointFn();
				for (const owner of owners) {
					expect(
						entered.state.jobs.find(({ ownerItemId }) => ownerItemId === owner.id)
							?.remainingMs,
					).toBe(97400);
					expect(
						entered.state.items.find(({ id }) => id === owner.id)?.schedule?.[phaseUid]
							.remainingMs,
					).toBe(97400);
				}
			}),
		),
	);
});
