import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

const emptyFn = () => ({
	type: "sequence" as const,
	outcome: [],
});

it.effect("keeps elapsed timers independent of paused Production conditions", () =>
	Effect.gen(function* () {
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(
				createClockConfig(
					{
						interval: [
							{
								uid: U.interval,
								intervalMs: 250,
								...emptyFn(),
							},
							{
								uid: U.phase,
								intervalMs: 1000,
								...emptyFn(),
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
									outcome: emptyFn(),
								},
							],
						},
					},
					[],
					[
						[
							U.clock,
							0,
						],
						[
							U.permit,
							5,
						],
					],
				),
			),
		});
		const state = engine.readCheckpointFn().state;
		const owner = state.items.find(({ itemUid }) => itemUid === U.clock);
		const permit = state.items.find(({ itemUid }) => itemUid === U.permit);
		if (owner === undefined || permit === undefined)
			throw new Error("Paused clock fixture lost its participants.");
		const observeFn = () => {
			const { jobs, items } = engine.readCheckpointFn().state;
			return {
				job: jobs[0]?.remainingMs,
				interval: items.find(({ id }) => id === owner.id)?.schedule?.[U.interval]
					.remainingMs,
				phase: items.find(({ id }) => id === owner.id)?.schedule?.[U.phase].remainingMs,
			};
		};
		expect(engine.startLineFn(owner.id, U.line).outcome.kind).toBe("ok");
		expect(engine.advanceFn(3).outcome.kind).toBe("ok");
		expect(observeFn()).toEqual({
			job: 300,
			interval: 200,
			phase: 700,
		});
		expect(engine.removeFn(permit.id).outcome.kind).toBe("ok");
		expect(engine.advanceFn(3).outcome.kind).toBe("ok");
		expect(observeFn()).toEqual({
			job: 300,
			interval: 150,
			phase: 400,
		});
		engine.spawnFn(U.permit, 5);
		expect(engine.advanceFn().outcome.kind).toBe("ok");
		expect(observeFn()).toEqual({
			job: 200,
			interval: 50,
			phase: 300,
		});
	}),
);

it.effect("consumes rejected pulses and applies a later eligible pulse without queued work", () =>
	Effect.gen(function* () {
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(
				createClockConfig({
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
							...emptyFn(),
						},
					],
				}),
			),
		});
		const owner = engine.readCheckpointFn().state.items[0];
		if (owner === undefined) throw new Error("Rejected pulse fixture lost its owner.");
		expect(engine.advanceFn(3).events).toEqual([]);
		expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual({
			[U.interval]: {
				remainingMs: 200,
			},
			[U.phase]: {
				remainingMs: 700,
			},
		});
		engine.spawnFn(U.permit, 5);
		expect(engine.advanceFn(2).outcome.kind).toBe("ok");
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
);
