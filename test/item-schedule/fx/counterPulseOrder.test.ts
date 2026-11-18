import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it("keeps a general pulse's snapshot intact across ordered Self Counter writes", async () => {
	const base = createClockConfig(
		{
			production: undefined,
			ui: "detail",
			trigger: "open",
			counters: [
				{
					uid: U.hits,
					initial: 0,
					min: 0,
					max: 3,
				},
			],
			interval: [
				{
					uid: U.first,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "counter",
							counterUid: U.hits,
							delta: 1,
						},
					],
				},
				{
					uid: U.read,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: 900,
							available: U.ready,
						},
					],
				},
				{
					uid: U.last,
					intervalMs: 100,
					type: "sequence",
					available: U.ready,
					outcome: [
						{
							type: "counter",
							counterUid: U.hits,
							delta: 3,
						},
						{
							type: "counter",
							counterUid: U.hits,
							delta: -1,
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
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.clock]: {
				...base.items[U.clock],
				conditions: [
					{
						uid: U.ready,
						title: "Ready",
						root: {
							type: "counter",
							counterUid: U.hits,
							min: 1,
							minInclusive: true,
						},
					},
				],
			},
		},
	});
	const home = config.spaces.find(({ uid }) => uid === U.initial);
	if (home === undefined) throw new Error("Ordered pulse fixture lost its home.");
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
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items[0];
				if (owner === undefined) throw new Error("Ordered pulse fixture lost its owner.");
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const final = engine.readCheckpointFn();
				expect(final.state.time).toBe(900);
				expect(final.state.items[0]?.counters?.[U.hits]?.value).toBe(2);
				expect(initial.state.items[0]?.counters?.[U.hits]?.value).toBe(0);
				expect(reply.events).toEqual(
					[
						[
							0,
							1,
						],
						[
							1,
							3,
						],
						[
							3,
							2,
						],
					].map(([previous, value]) => ({
						type: "counter:changed",
						itemId: owner.id,
						itemUid: U.clock,
						counterUid: U.hits,
						previous: {
							min: 0,
							max: 3,
							value: previous,
						},
						state: {
							min: 0,
							max: 3,
							value,
						},
					})),
				);
			}),
		),
	);
});
