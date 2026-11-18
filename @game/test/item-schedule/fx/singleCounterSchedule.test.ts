import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it("keeps ordered Self Counter pulse facts and pinned snapshots intact through saturation", async () => {
	const authored = createClockConfig(
		{
			production: undefined,
			ui: "detail",
			trigger: "open",
			counters: [
				{
					uid: U.hits,
					min: 0,
					max: 1,
					initial: 0,
				},
			],
			interval: [
				{
					uid: U.pulse,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "counter",
							counterUid: U.hits,
							delta: 2,
						},
					],
				},
			],
		},
		[
			{
				uid: U.hits,
				title: "Hits",
			},
		],
	);
	const home = authored.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Counter pulse fixture lost its home.");
	home.board = [
		{
			itemUid: U.clock,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.clock,
			x: 1,
			y: 0,
		},
	];
	const config = prepareGameConfigFn(authored);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const initialEngine = yield* createEngineFixtureFx({
					config,
				});
				expect(
					initialEngine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const original = initialEngine.readCheckpointFn();
				const initial = {
					...original,
					state: {
						...original.state,
						items: [
							...original.state.items,
						].reverse(),
					},
				};
				const engine = yield* createEngineFixtureFx({
					config,
					initial: {
						kind: "restore",
						checkpoint: initial,
					},
				});
				const ids = initial.state.items.map(({ id }) => id).sort((a, b) => a - b);
				const first = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(first.outcome.kind).toBe("ok");
				expect(first.events).toEqual(
					ids.map((itemId) => ({
						type: "counter:changed",
						itemId,
						itemUid: U.clock,
						counterUid: U.hits,
						previous: {
							min: 0,
							max: 1,
							value: 0,
						},
						state: {
							min: 0,
							max: 1,
							value: 1,
						},
					})),
				);
				const pinned = engine.readCheckpointFn();
				const saturated = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(saturated.outcome.kind).toBe("ok");
				expect(saturated.events).toEqual([]);
				const final = engine.readCheckpointFn();
				for (const item of final.state.items) {
					expect(item.counters?.[U.hits]?.value).toBe(1);
					expect(item.schedule?.[U.pulse]).toEqual({
						remainingMs: 100,
					});
					expect(item.revision).toBe(
						pinned.state.items.find(({ id }) => id === item.id)?.revision,
					);
					expect(item.revision).not.toBe(
						initial.state.items.find(({ id }) => id === item.id)?.revision,
					);
				}
				expect(
					initial.state.items.every((item) => item.counters?.[U.hits]?.value === 0),
				).toBe(true);
				expect(
					pinned.state.items.every((item) => item.counters?.[U.hits]?.value === 1),
				).toBe(true);
			}),
		),
	);
});
