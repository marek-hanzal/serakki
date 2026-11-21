import { Effect } from "effect";
import { expect } from "vitest";
import type { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const RollTestUids = {
	source: 11,
	target: 12,
	home: 101,
	counter: 701,
	closed: 702,
	open: 703,
	line: 704,
} as const;
const L = RollTestUids;
export const counterFn = (delta: number) => ({
	type: "counter" as const,
	counterUid: L.counter,
	delta,
});
const configFn = (outcome: z.input<typeof OutcomePlanSchema>) =>
	createTestConfigFn({
		counters: [
			{
				uid: L.counter,
				title: "Counter",
			},
		],
		items: [
			{
				uid: L.source,
				counters: [
					{
						uid: L.counter,
						initial: 5,
						min: 0,
						max: 100,
					},
				],
				conditions: [
					{
						uid: L.closed,
						title: "Closed",
						root: {
							type: "counter",
							counterUid: L.counter,
							min: 100,
						},
					},
					{
						uid: L.open,
						title: "Open",
						root: {
							type: "counter",
							counterUid: L.counter,
							min: 0,
						},
					},
				],
				production: {
					lines: [
						{
							uid: L.line,
							title: "Roll",
							runtimeMs: 0,
							input: [],
							outcome,
						},
					],
				},
			},
			{
				uid: L.target,
			},
		],
		spaces: [
			{
				uid: L.home,
				width: 5,
				height: 5,
				board: [
					{
						itemUid: L.source,
						x: 2,
						y: 2,
					},
				],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: L.home,
			initialSpaceUids: [
				L.home,
			],
		},
	});

/** Starts the zero-time Line from a fresh seeded session and completes it in the next Tick. */
export const completeRollFx = Effect.fn("completeRollFx")(function* (
	outcome: z.input<typeof OutcomePlanSchema>,
	random: GameRandomStateSchema.Type,
) {
	const engine = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(configFn(outcome)),
		initial: {
			kind: "new",
			random,
		},
	});
	engine.resultFn(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}),
	);
	const owner = engine.readCheckpointFn().state.items[0];
	if (owner === undefined) throw new Error("Roll fixture lost its owner.");
	engine.resultFn(engine.startLineFn(owner.id, L.line));
	const reply = engine.advanceFn();
	engine.resultFn(reply);
	const after = engine.readCheckpointFn();
	expect(after.state.jobs).toEqual([]);
	return {
		events: reply.events,
		random: after.random,
		counter: after.state.items.find(({ id }) => id === owner.id)?.counters?.[L.counter]?.value,
		spawned: after.state.items.filter(({ itemUid }) => itemUid === L.target).length,
	};
});
