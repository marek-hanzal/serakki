import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

it.each([
	{
		available: U.self,
		expectedExpiries: 1,
	},
	{
		available: U.notSelf,
		expectedExpiries: 0,
	},
])("repeats a direct interval under $available", async ({ available, expectedExpiries }) => {
	const config = createClockConfig({
		production: {
			lines: [
				{
					...createLine({
						uid: U.work,
					}),
					uid: U.work,
					runtimeMs: 300,
					ui: "default",
				},
			],
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				...(createLine({
					uid: U.pulse,
				}).outcome ?? {
					type: "sequence",
					outcome: [],
				}),
			},
			{
				uid: U.phase,
				type: "sequence",
				intervalMs: 100,
				available,
				outcome: [
					{
						type: "item",
						subject: "item",
						itemUid: U.expired,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
		],
	});
	const home = config.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Expiry fixture lost its home.");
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
				const prepared = prepareGameConfigFn(config);
				const engine = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.clock);
				if (owner === undefined) throw new Error("Expiry fixture lost its owner.");
				const startFn = () =>
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: U.work,
							},
						}).outcome.kind,
					).toBe("ok");
				startFn();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const fired = engine.readCheckpointFn();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).outcome.kind,
				).toBe("ok");
				const finished = engine.readCheckpointFn();
				startFn();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const restarted = engine.readCheckpointFn();
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: restarted,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(restarted);
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).outcome.kind,
				).toBe("ok");
				const resumed = restored.readCheckpointFn();
				expect(fired.state.jobs).toMatchObject([
					{
						productionUid: U.work,
						remainingMs: 200,
					},
				]);
				expect(finished.state.jobs).toEqual([]);
				expect(restarted.state.jobs).toMatchObject([
					{
						productionUid: U.work,
						remainingMs: 200,
					},
				]);
				for (const [checkpoint, pulses] of [
					[
						fired,
						1,
					],
					[
						finished,
						4,
					],
					[
						restarted,
						5,
					],
					[
						resumed,
						8,
					],
				] as const) {
					expect(
						checkpoint.state.items.find(({ id }) => id === owner.id)?.schedule?.[
							U.phase
						].remainingMs,
					).toBe(100);
					expect(
						checkpoint.state.items.filter(({ itemUid }) => itemUid === U.expired),
					).toHaveLength(expectedExpiries * pulses);
				}
				expect(resumed.state.time).toBe(720.3);
				expect(resumed.state.jobs).toEqual([]);
			}),
		),
	);
});

it("retries blocked intervals at the next period without queuing work", async () => {
	const config = createClockConfig({
		production: undefined,
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				...createOutput([
					{
						itemUid: U.result,
					},
				]),
				available: U.notSelf,
			},
			{
				uid: U.phase,
				type: "sequence",
				intervalMs: 100,
				outcome: [
					{
						type: "time",
						time: 0,
					},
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
		],
	});
	const home = config.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Blocked expiry fixture lost its home.");
	home.board = [
		{
			itemUid: U.clock,
			x: 0,
			y: 0,
		},
	];
	for (let y = 0; y < 2; y++)
		for (let x = 0; x < 6; x++)
			if (x !== 0 || y !== 0)
				home.board.push({
					itemUid: U.permit,
					x,
					y,
				});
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
				const clock = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.clock);
				if (clock === undefined) throw new Error("Blocked expiry fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const blocked = engine.readCheckpointFn();
				const blocker = blocked.state.items.find(({ itemUid }) => itemUid === U.permit);
				if (blocker === undefined)
					throw new Error("Blocked expiry fixture has no blocker.");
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
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const succeeded = engine.readCheckpointFn();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				const later = engine.readCheckpointFn();
				expect(
					blocked.state.items.find(({ id }) => id === clock.id)?.schedule,
				).toMatchObject({
					[U.phase]: {
						remainingMs: 100,
					},
					[U.interval]: {
						remainingMs: 100,
					},
				});
				expect(blocked.state.items.some(({ itemUid }) => itemUid === U.result)).toBe(false);
				expect(blocked.state.time).toBeCloseTo(720.0375);
				expect(succeeded.state.time).toBeLessThan(1);
				expect(later.state.time).toBeCloseTo(0.075);
				for (const checkpoint of [
					succeeded,
					later,
				])
					expect(
						checkpoint.state.items.filter(({ itemUid }) => itemUid === U.result),
					).toHaveLength(1);
				for (const checkpoint of [
					blocked,
					succeeded,
					later,
				])
					expect(checkpoint.state.jobs).toEqual([]);
			}),
		),
	);
});
