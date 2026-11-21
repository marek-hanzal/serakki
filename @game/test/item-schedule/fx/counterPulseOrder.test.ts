import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

const hitsFn = (max: number) => ({
	ui: "detail" as const,
	counters: [
		{
			uid: U.hits,
			initial: 0,
			min: 0,
			max,
		},
	],
});
const hitCounters = [
	{
		uid: U.hits,
		title: "Hits",
	},
];
const changedFn = (itemId: number, max: number, previous: number, value: number) => ({
	type: "counter:changed",
	itemId,
	itemUid: U.clock,
	counterUid: U.hits,
	previous: {
		min: 0,
		max,
		value: previous,
	},
	state: {
		min: 0,
		max,
		value,
	},
});
const hitFn = (delta: number) => ({
	type: "counter" as const,
	counterUid: U.hits,
	delta,
});

it.effect("keeps a general pulse's snapshot intact across ordered Self Counter writes", () =>
	Effect.gen(function* () {
		const engine = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(
				createClockConfig(
					{
						...hitsFn(3),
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
						interval: [
							{
								uid: U.first,
								intervalMs: 100,
								type: "sequence",
								outcome: [
									hitFn(1),
								],
							},
							{
								uid: U.read,
								intervalMs: 100,
								type: "sequence",
								outcome: [
									{
										type: "time",
										timeOfDayMs: 54_000_000,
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
									hitFn(3),
									hitFn(-1),
								],
							},
						],
					},
					hitCounters,
				),
			),
		});
		const initial = engine.readCheckpointFn();
		const owner = initial.state.items[0];
		if (owner === undefined) throw new Error("Ordered pulse fixture lost its owner.");
		const reply = engine.advanceFn();
		expect(reply.outcome.kind).toBe("ok");
		const final = engine.readCheckpointFn();
		expect(final.state.timeOfDayMs).toBe(54_000_000);
		expect(final.state.items[0]?.counters?.[U.hits]?.value).toBe(2);
		expect(initial.state.items[0]?.counters?.[U.hits]?.value).toBe(0);
		expect(reply.events).toEqual([
			changedFn(owner.id, 3, 0, 1),
			changedFn(owner.id, 3, 1, 3),
			changedFn(owner.id, 3, 3, 2),
		]);
	}),
);

it.effect(
	"publishes Self Counter pulses in identity order and leaves a saturated Counter untouched",
	() =>
		Effect.gen(function* () {
			const config = prepareGameConfigFn(
				createClockConfig(
					{
						...hitsFn(1),
						interval: [
							{
								uid: U.pulse,
								intervalMs: 100,
								type: "sequence",
								outcome: [
									hitFn(2),
								],
							},
						],
					},
					hitCounters,
					[
						[
							U.clock,
							0,
						],
						[
							U.clock,
							1,
						],
					],
				),
			);
			const original = (yield* createStartedEngineFixtureFx({
				config,
			})).readCheckpointFn();
			const initial = {
				...original,
				state: {
					...original.state,
					items: original.state.items.toReversed(),
				},
			};
			const engine = yield* restoreEngineFixtureFx(config, initial);
			const ids = initial.state.items.map(({ id }) => id).sort((a, b) => a - b);
			const first = engine.advanceFn();
			expect(first.outcome.kind).toBe("ok");
			expect(first.events).toEqual(ids.map((itemId) => changedFn(itemId, 1, 0, 1)));
			const pinned = engine.readCheckpointFn();
			const saturated = engine.advanceFn();
			expect(saturated.outcome.kind).toBe("ok");
			expect(saturated.events).toEqual([]);
			for (const item of engine.readCheckpointFn().state.items) {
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
		}),
);
