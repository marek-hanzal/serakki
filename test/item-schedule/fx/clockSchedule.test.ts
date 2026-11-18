import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it("keeps elapsed timers independent of paused Production conditions", async () => {
	const authored = createClockConfig({
		interval: [
			{
				uid: U.interval,
				intervalMs: 250,
				type: "sequence",
				outcome: [],
			},
			{
				uid: U.phase,
				intervalMs: 1000,
				type: "sequence",
				outcome: [],
			},
		],
		production: {
			lines: [
				{
					uid: U.line,
					title: "Work",
					input: [],
					runtimeMs: 600,
					ui: "default",
					runWhile: U.permitCondition,
					outcome: {
						type: "sequence",
						outcome: [],
					},
				},
			],
		},
	});
	const home = authored.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Paused clock fixture lost its home.");
	home.board = [
		{
			itemUid: U.clock,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.permit,
			x: 5,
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
				const state = engine.readCheckpointFn().state;
				const owner = state.items.find(({ itemUid }) => itemUid === U.clock);
				const permit = state.items.find(({ itemUid }) => itemUid === U.permit);
				if (owner === undefined || permit === undefined)
					throw new Error("Paused clock fixture lost its participants.");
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
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(300);
				expect(
					engine.readCheckpointFn().state.items.find(({ id }) => id === owner.id)
						?.schedule,
				).toEqual({
					[U.interval]: {
						remainingMs: 200,
					},
					[U.phase]: {
						remainingMs: 700,
					},
				});
				expect(
					engine.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: permit.id,
								revision: permit.revision,
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(300);
				expect(
					engine.readCheckpointFn().state.items.find(({ id }) => id === owner.id)
						?.schedule,
				).toEqual({
					[U.interval]: {
						remainingMs: 150,
					},
					[U.phase]: {
						remainingMs: 400,
					},
				});
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.permit,
							origin: permit.location,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(200);
				expect(
					engine.readCheckpointFn().state.items.find(({ id }) => id === owner.id)
						?.schedule,
				).toEqual({
					[U.interval]: {
						remainingMs: 50,
					},
					[U.phase]: {
						remainingMs: 300,
					},
				});
			}),
		),
	);
});

it("consumes rejected pulses and applies a later eligible pulse without queued work", async () => {
	const authored = createClockConfig({
		production: undefined,
		interval: [
			{
				uid: U.interval,
				intervalMs: 250,
				available: U.permitCondition,
				type: "sequence",
				outcome: [
					{
						type: "item",
						subject: "item",
						itemUid: U.result,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
			{
				uid: U.phase,
				intervalMs: 1000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	const home = authored.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Rejected pulse fixture lost its home.");
	home.board = [
		{
			itemUid: U.clock,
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
				if (owner === undefined) throw new Error("Rejected pulse fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).events,
				).toEqual([]);
				expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual({
					[U.interval]: {
						remainingMs: 200,
					},
					[U.phase]: {
						remainingMs: 700,
					},
				});
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.permit,
							origin: {
								space: owner.location.space,
								position: {
									x: 5,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				const final = engine.readCheckpointFn().state;
				expect(final.items.find(({ id }) => id === owner.id)?.schedule).toEqual({
					[U.interval]: {
						remainingMs: 250,
					},
					[U.phase]: {
						remainingMs: 500,
					},
				});
				expect(final.items.filter(({ itemUid }) => itemUid === U.result)).toHaveLength(1);
				expect(final.jobs).toEqual([]);
			}),
		),
	);
});

it("restores UID-stable phases and replays each authored order on the shared stream without per-Interval seed invariance", async () => {
	const counterIds = [
		U.fastCounter,
		U.fastChance,
		U.slowCounter,
		U.slowChance,
	];
	const authored = createClockConfig(
		{
			production: undefined,
			counters: counterIds.map((uid) => ({
				uid,
				initial: 0,
				min: 0,
				max: 100,
			})),
			interval: [
				{
					uid: U.fast,
					intervalMs: 200,
					type: "roll",
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "counter",
									counterUid: U.fastCounter,
									delta: 1,
								},
							],
						},
						{
							chance: 0.5,
							outcome: [
								{
									type: "counter",
									counterUid: U.fastChance,
									delta: 1,
								},
							],
						},
					],
				},
				{
					uid: U.slow,
					intervalMs: 300,
					type: "roll",
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "counter",
									counterUid: U.slowCounter,
									delta: 1,
								},
							],
						},
						{
							chance: 0.5,
							outcome: [
								{
									type: "counter",
									counterUid: U.slowChance,
									delta: 1,
								},
							],
						},
					],
				},
			],
		},
		counterIds.map((uid) => ({
			uid,
			title: String(uid),
		})),
	);
	const home = authored.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("UID phase fixture lost its home.");
	home.board = [
		{
			itemUid: U.clock,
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
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 5,
						},
					}).outcome.kind,
				).toBe("ok");
				const checkpoint = engine.readCheckpointFn();
				expect(checkpoint.state.items[0]?.schedule).toEqual({
					[U.fast]: {
						remainingMs: 100,
					},
					[U.slow]: {
						remainingMs: 100,
					},
				});
				expect(checkpoint.state.items[0]?.counters?.[U.fastCounter]?.value).toBe(2);
				expect(checkpoint.state.items[0]?.counters?.[U.slowCounter]?.value).toBe(1);
				const finals = [];
				for (const reversed of [
					false,
					true,
				]) {
					const config = structuredClone(authored);
					if (reversed) config.items[U.clock].interval?.reverse();
					const prepared = prepareGameConfigFn(config);
					const replay = Effect.gen(function* () {
						const restored = yield* createEngineFixtureFx({
							config: prepared,
							initial: {
								kind: "restore",
								checkpoint,
							},
						});
						expect(restored.readCheckpointFn()).toEqual(checkpoint);
						expect(
							restored.commandFn({
								op: "simulation.advance",
								payload: {
									steps: 1,
								},
							}).outcome.kind,
						).toBe("ok");
						const first = restored.readCheckpointFn();
						expect(first.state.items[0]?.schedule).toEqual({
							[U.fast]: {
								remainingMs: 200,
							},
							[U.slow]: {
								remainingMs: 300,
							},
						});
						expect(first.state.items[0]?.counters?.[U.fastCounter]?.value).toBe(3);
						expect(first.state.items[0]?.counters?.[U.slowCounter]?.value).toBe(2);
						expect(
							restored.commandFn({
								op: "simulation.advance",
								payload: {
									steps: 12,
								},
							}).outcome.kind,
						).toBe("ok");
						return restored.readCheckpointFn();
					});
					const final = yield* replay;
					expect(yield* replay).toEqual(final);
					finals.push(final);
				}
				expect(finals[0]?.state.items[0]?.schedule).toEqual(
					finals[1]?.state.items[0]?.schedule,
				);
				expect(finals[0]?.random).toEqual(finals[1]?.random);
				expect(finals[0]?.state.items[0]?.counters?.[U.fastCounter]?.value).toBe(9);
				expect(finals[1]?.state.items[0]?.counters?.[U.slowCounter]?.value).toBe(6);
			}),
		),
	);
});
