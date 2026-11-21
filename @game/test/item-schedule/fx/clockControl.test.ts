import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it.effect("runs a manually chosen line ahead of the next pulse without shifting cadence", () =>
	Effect.gen(function* () {
		const empty = {
			type: "sequence" as const,
			outcome: [],
		};
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(
				createClockConfig({
					production: {
						lines: [
							{
								uid: U.manual,
								title: "Manual",
								input: [],
								runtimeMs: 700,
								ui: "default",
								outcome: empty,
							},
						],
					},
					interval: [
						{
							uid: U.interval,
							intervalMs: 500,
							...empty,
						},
						{
							uid: U.phase,
							intervalMs: 2000,
							...empty,
						},
					],
				}),
			),
		});
		const owner = engine.readCheckpointFn().state.items[0];
		if (owner === undefined) throw new Error("Manual clock fixture lost its owner.");
		const scheduleFn = (interval: number, phase: number) => ({
			[U.interval]: {
				remainingMs: interval,
			},
			[U.phase]: {
				remainingMs: phase,
			},
		});
		expect(engine.advanceFn().outcome.kind).toBe("ok");
		const before = engine.readCheckpointFn();
		expect(engine.startLineFn(owner.id, U.manual).outcome.kind).toBe("ok");
		expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual(
			before.state.items[0]?.schedule,
		);
		expect(engine.advanceFn(4).outcome.kind).toBe("ok");
		const pulse = engine.readCheckpointFn();
		expect(pulse.state.jobs).toMatchObject([
			{
				productionUid: U.manual,
				remainingMs: 300,
			},
		]);
		expect(pulse.state.timeOfDayMs).toBe(43_211_250);
		expect(pulse.state.items[0]?.schedule).toEqual(scheduleFn(500, 1500));
		expect(engine.advanceFn(4).outcome.kind).toBe("ok");
		expect(engine.readCheckpointFn().state.jobs).toEqual([]);
		expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual(scheduleFn(100, 1100));
		expect(engine.startLineFn(owner.id, U.manual).outcome.kind).toBe("ok");
		expect(engine.advanceFn().outcome.kind).toBe("ok");
		expect(engine.readCheckpointFn().state.jobs).toMatchObject([
			{
				productionUid: U.manual,
				remainingMs: 600,
			},
		]);
		expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual(scheduleFn(500, 1000));
	}),
);
