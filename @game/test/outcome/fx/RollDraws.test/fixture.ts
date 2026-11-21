import { Effect } from "effect";
import { expect } from "vitest";
import type { z } from "zod";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

export const RollTestUids = {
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
const configFn = (outcome: z.input<typeof OutcomePlanSchema>) => {
	const base = createInteractionTestConfig({
		board: {
			width: 5,
			height: 5,
		},
		rule: {
			uid: 705,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.target,
			},
		},
	});
	return GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: L.counter,
				title: "Counter",
			},
		],
		items: {
			...base.items,
			[U.source]: {
				...base.items[U.source],
				interactions: undefined,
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
		},
		spaces: base.spaces.map((space) =>
			space.uid === U.home
				? {
						...space,
						board: [
							{
								itemUid: U.source,
								x: 2,
								y: 2,
							},
						],
					}
				: space,
		),
	});
};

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
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const owner = engine.readCheckpointFn().state.items[0];
	if (owner === undefined) throw new Error("Roll fixture lost its owner.");
	expect(
		engine.commandFn({
			op: "production.start",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId: owner.id,
				productionUid: L.line,
			},
		}).outcome.kind,
	).toBe("ok");
	const reply = engine.commandFn({
		op: "simulation.advance",
		payload: {
			steps: 1,
		},
	});
	expect(reply.outcome.kind).toBe("ok");
	const after = engine.readCheckpointFn();
	expect(after.state.jobs).toEqual([]);
	return {
		events: reply.events,
		random: after.random,
		counter: after.state.items.find(({ id }) => id === owner.id)?.counters?.[L.counter]?.value,
		spawned: after.state.items.filter(({ itemUid }) => itemUid === U.target).length,
	};
});
