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
		const reply = engine.advanceFn();
		expect(reply.outcome.kind).toBe("ok");
		const final = engine.readCheckpointFn();
		expect(final.state.timeOfDayMs).toBe(54_000_000);
		expect(final.state.items[0]?.counters?.[U.hits]?.value).toBe(2);
		expect(initial.state.items[0]?.counters?.[U.hits]?.value).toBe(0);
	}),
);

it.effect(
	"applies Self Counter pulses in identity order and leaves a saturated Counter untouched",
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
			const pinned = engine.readCheckpointFn();
			// Each pulse write issues a revision, so ascending revisions by identity replay the pulse order.
			const revisions = ids.map(
				(itemId) => pinned.state.items.find(({ id }) => id === itemId)?.revision ?? 0,
			);
			expect(revisions).toEqual(revisions.toSorted((a, b) => a - b));
			expect(pinned.state.items.map((item) => item.counters?.[U.hits]?.value)).toEqual([
				1,
				1,
			]);
			const saturated = engine.advanceFn();
			expect(saturated.outcome.kind).toBe("ok");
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
