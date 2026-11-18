import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it("runs a manually chosen line ahead of the next pulse without shifting cadence", async () => {
	const authored = createClockConfig({
		production: {
			lines: [
				{
					uid: U.manual,
					title: "Manual",
					input: [],
					runtimeMs: 700,
					ui: "default",
					outcome: {
						type: "sequence",
						outcome: [],
					},
				},
			],
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 500,
				type: "sequence",
				outcome: [],
			},
			{
				uid: U.phase,
				intervalMs: 2000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	const home = authored.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Manual clock fixture lost its home.");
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
				if (owner === undefined) throw new Error("Manual clock fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const start = {
					op: "production.start" as const,
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid: U.manual,
					},
				};
				expect(engine.commandFn(start).outcome.kind).toBe("ok");
				expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual(
					before.state.items[0]?.schedule,
				);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 4,
						},
					}).outcome.kind,
				).toBe("ok");
				const pulse = engine.readCheckpointFn();
				expect(pulse.state.jobs).toMatchObject([
					{
						productionUid: U.manual,
						remainingMs: 300,
					},
				]);
				expect(pulse.state.time).toBe(720.1875);
				expect(pulse.state.items[0]?.schedule).toEqual({
					[U.interval]: {
						remainingMs: 500,
					},
					[U.phase]: {
						remainingMs: 1500,
					},
				});
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 4,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual({
					[U.interval]: {
						remainingMs: 100,
					},
					[U.phase]: {
						remainingMs: 1100,
					},
				});
				expect(engine.commandFn(start).outcome.kind).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toMatchObject([
					{
						productionUid: U.manual,
						remainingMs: 600,
					},
				]);
				expect(engine.readCheckpointFn().state.items[0]?.schedule).toEqual({
					[U.interval]: {
						remainingMs: 500,
					},
					[U.phase]: {
						remainingMs: 1000,
					},
				});
			}),
		),
	);
});
