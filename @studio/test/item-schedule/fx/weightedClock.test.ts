import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { optimizeGameConfigFn } from "~studio/game-config/fn/optimizeGameConfigFn";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it("keeps ordered weighted rolls on the same restored world random stream when optimized and hydrated", async () => {
	const incrementFn = (delta: number) => ({
		type: "counter" as const,
		counterUid: U.pulses,
		delta,
	});
	const config = createClockConfig({
		production: undefined,
		counters: [
			{
				uid: U.pulses,
				initial: 0,
				min: 0,
			},
		],
		interval: [
			{
				uid: U.interval,
				intervalMs: 100,
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 2,
						available: U.self,
						roll: [
							{
								chance: 0,
								outcome: [
									incrementFn(1000),
								],
							},
							{
								chance: 0.45,
								outcome: [
									incrementFn(1),
								],
							},
							{
								chance: 1,
								outcome: [
									incrementFn(10),
								],
							},
							{
								chance: 0.5,
								outcome: [
									incrementFn(2),
								],
							},
						],
					},
					{
						type: "roll",
						weight: 5,
						roll: [
							{
								chance: 0.7,
								outcome: [
									incrementFn(3),
								],
							},
							{
								chance: 1,
								outcome: [
									incrementFn(4),
								],
							},
						],
					},
					{
						type: "sequence",
						weight: 99,
						available: U.notSelf,
						outcome: [
							incrementFn(1000),
						],
					},
				],
				available: U.self,
			},
		],
	});
	config.counters = [
		{
			uid: U.pulses,
			title: "Pulses",
		},
	];
	const home = config.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Weighted fixture lost its home.");
	home.board = [
		{
			itemUid: U.clock,
			x: 0,
			y: 0,
		},
	];
	const optimized = optimizeGameConfigFn(config);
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
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).outcome.kind,
				).toBe("ok");
				const checkpoint = engine.readCheckpointFn();
				expect(checkpoint.state.items[0]?.schedule?.[U.interval]).toEqual({
					remainingMs: 100,
				});
				expect(checkpoint.state.time).toBe(720.1125);
				// Published seed[1,2,3,4] words select13,12,4 across these first3 pulses.
				expect(checkpoint.state.items[0]?.counters?.[U.pulses]?.value).toBe(29);
				const direct = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(optimized),
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				const weighted = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				const request = {
					op: "simulation.advance" as const,
					payload: {
						steps: 30,
					},
				};
				const first = direct.commandFn(request);
				const second = weighted.commandFn(request);
				expect(first.outcome.kind).toBe("ok");
				expect(second.outcome.kind).toBe("ok");
				expect(first.events.length).toBeGreaterThanOrEqual(30);
				expect(first.events).toEqual(second.events);
				const final = direct.readCheckpointFn();
				expect(final).toEqual(weighted.readCheckpointFn());
				expect(final.state.items[0]?.schedule?.[U.interval]).toEqual({
					remainingMs: 100,
				});
				expect(final.state.time).toBe(721.2375);
				expect(final.random).not.toEqual(checkpoint.random);
			}),
		),
	);
});
