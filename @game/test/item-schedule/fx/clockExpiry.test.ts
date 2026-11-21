import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it.effect("repeats an available direct interval across Job restart and restore", () =>
	Effect.gen(function* () {
		const config = prepareGameConfigFn(
			createClockConfig({
				production: {
					lines: [
						{
							uid: U.work,
							title: "Work",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 300,
							ui: "default",
						},
					],
				},
				interval: [
					{
						uid: U.interval,
						intervalMs: 100,
						type: "sequence",
						outcome: [],
					},
					{
						uid: U.phase,
						type: "sequence",
						intervalMs: 100,
						available: U.self,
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
			}),
		);
		const engine = yield* createStartedEngineFixtureFx({
			config,
		});
		const owner = engine.readCheckpointFn().state.items[0];
		if (owner === undefined) throw new Error("Expiry fixture lost its owner.");
		expect(engine.startLineFn(owner.id, U.work).outcome.kind).toBe("ok");
		expect(engine.advanceFn().outcome.kind).toBe("ok");
		const fired = engine.readCheckpointFn();
		expect(engine.advanceFn(3).outcome.kind).toBe("ok");
		const finished = engine.readCheckpointFn();
		expect(engine.startLineFn(owner.id, U.work).outcome.kind).toBe("ok");
		expect(engine.advanceFn().outcome.kind).toBe("ok");
		const restarted = engine.readCheckpointFn();
		const restored = yield* restoreEngineFixtureFx(config, restarted);
		expect(restored.readCheckpointFn()).toEqual(restarted);
		expect(restored.advanceFn(3).outcome.kind).toBe("ok");
		const resumed = restored.readCheckpointFn();
		for (const checkpoint of [
			fired,
			restarted,
		])
			expect(checkpoint.state.jobs).toMatchObject([
				{
					productionUid: U.work,
					remainingMs: 200,
				},
			]);
		expect(finished.state.jobs).toEqual([]);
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
				checkpoint.state.items.find(({ id }) => id === owner.id)?.schedule?.[U.phase]
					.remainingMs,
			).toBe(100);
			expect(
				checkpoint.state.items.filter(({ itemUid }) => itemUid === U.expired),
			).toHaveLength(pulses);
		}
		expect(resumed.state.timeOfDayMs).toBe(43_218_000);
		expect(resumed.state.jobs).toEqual([]);
	}),
);
