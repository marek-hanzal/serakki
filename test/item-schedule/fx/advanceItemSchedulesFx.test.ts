import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import * as ItemLineSelector from "~/outcome/fx/attemptOutcomePlanFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceItemSchedulesFx } from "~/item-schedule/fx/advanceItemSchedulesFx";
import { createPulseConfigFn, spawnFx } from "./advanceItemSchedulesFx.test/fixture";
import { useGameFx } from "~test/support/useGameFx";
import { createClockConfig } from "./clockSchedule.test/fixture";

it("ages all eligible timers without mutating the input or replacing untouched identities", () => {
	const base = createClockConfig({
		production: undefined,
		interval: [
			{
				uid: U.phase,
				intervalMs: 1000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	const config = base;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx(U.clock, 0);
			yield* spawnFx(U.clock, 0, U.remote);
			yield* spawnFx(U.result, 1);
			yield* spawnFx(U.permit, 2);
			const initial = yield* readRuntimeFx();
			const runtime = initial;
			const original = structuredClone(runtime);
			const advanced = yield* advanceItemSchedulesFx({
				stepStart: runtime,
				runtime,
			});
			expect(advanced.runtime).not.toBe(runtime);
			expect(advanced.runtime.items.map((item) => item.id)).toEqual(
				runtime.items.map((item) => item.id),
			);
			for (const [index, item] of advanced.runtime.items.entries()) {
				const before = runtime.items[index];
				if (item.item.uid === U.clock) {
					expect(item.schedule?.[U.phase].remainingMs).toBe(900);
					expect(item).not.toBe(before);
					expect(item.schedule).not.toBe(before.schedule);
					expect(item.item).toBe(before.item);
					expect(item.location).toBe(before.location);
					expect(item.revision).toBe(before.revision);
				} else {
					expect(item).toBe(before);
				}
			}
			expect(runtime).toEqual(original);
			expect(advanced.runtime.jobs).toBe(runtime.jobs);
			expect(advanced.facts).toEqual([]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it.each([
	{
		sourceFirst: true,
		emitted: 0,
	},
	{
		sourceFirst: false,
		emitted: 1,
	},
])(
	"a pulse observes earlier aging, not the final batch (source first: $sourceFirst)",
	({ sourceFirst, emitted }) => {
		const config = createPulseConfigFn({
			interval: [
				{
					uid: U.permitPhase,
					intervalMs: 100,
					...{
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
				},
			],
		});
		Effect.runSync(
			Effect.gen(function* () {
				// Issue both orderings, then retain the same deliberately unsorted storage layout.
				const earlyClock = sourceFirst ? undefined : yield* spawnFx(U.clock, 0);
				const source = yield* spawnFx(U.permit, 1);
				const tail = yield* spawnFx(U.result, 2);
				const clock = earlyClock ?? (yield* spawnFx(U.clock, 0));
				const initial = yield* readRuntimeFx();
				const runtime = {
					...initial,
					items: [
						source,
						tail,
						clock,
					],
				};
				const original = structuredClone(runtime);
				const advanced = yield* advanceItemSchedulesFx({
					stepStart: runtime,
					runtime,
				});

				expect(advanced.runtime.jobs).toEqual([]);
				expect(
					advanced.runtime.items.filter((item) => item.item.uid === U.result),
				).toHaveLength(1 + emitted);
				expect(advanced.runtime.items.some((item) => item.id === source.id)).toBe(false);
				for (const item of advanced.runtime.items)
					if (item.item.uid === U.result && item.id !== tail.id)
						expect(item.schedule?.[U.resultPhase].remainingMs).toBe(1000);
				expect(
					advanced.runtime.items.find((item) => item.id === tail.id)?.schedule?.[
						U.resultPhase
					].remainingMs,
				).toBe(900);
				expect(
					advanced.runtime.items.find((item) => item.id === clock.id)?.schedule,
				).toMatchObject({
					[U.interval]: {
						remainingMs: 100,
					},
				});
				expect(runtime).toEqual(original);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	},
);

it("keeps pinned pulse snapshots intact while a timer attempt changes cohort positions", () => {
	const reads: {
		actual: RuntimeSchema.Type;
		expected: RuntimeSchema.Type;
	}[] = [];
	const selectFx = ItemLineSelector.attemptOutcomePlanFx;
	const spy = vi.spyOn(ItemLineSelector, "attemptOutcomePlanFx").mockImplementation((props) => {
		reads.push({
			actual: props.runtime,
			expected: structuredClone(props.runtime),
		});
		return selectFx(props);
	});
	try {
		Effect.runSync(
			Effect.gen(function* () {
				// Resetting the remote Space removes an earlier slot while both local
				// owners survive with Interval and Lifetime due in the same step.
				yield* spawnFx(U.permit, 0, U.remote);
				const first = yield* spawnFx(U.clock, 0);
				const second = yield* spawnFx(U.clock, 1);
				const runtime = yield* readRuntimeFx();
				const advanced = yield* advanceItemSchedulesFx({
					stepStart: runtime,
					runtime,
				});
				expect(
					spy.mock.calls.map(
						([props]) =>
							`${props.subject?.id}:${props.subject?.item.interval?.find((timer) => timer === props.outcome)?.uid}`,
					),
				).toEqual([
					`${first.id}:${U.interval}`,
					`${first.id}:${U.phase}`,
					`${second.id}:${U.interval}`,
					`${second.id}:${U.phase}`,
				]);
				expect(reads[1].expected.items.map((item) => item.id)).toEqual([
					first.id,
					second.id,
				]);
				expect(reads[1].expected.items[0].schedule?.[U.phase].remainingMs).toBe(100);
				expect(reads[1].expected.items[1].schedule?.[U.phase].remainingMs).toBe(100);
				for (const read of reads) expect(read.actual).toEqual(read.expected);
				for (const item of advanced.runtime.items)
					expect(item.schedule?.[U.phase].remainingMs).toBe(100);
			}).pipe(
				useGameFx({
					config: createClockConfig({
						production: undefined,
						interval: [
							{
								uid: U.interval,
								intervalMs: 100,
								...{
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "space-reset",
															targetSpaceUid: U.remote,
															spaceUid: U.remote,
														},
													],
												},
											],
										},
									],
								},
							},
							{
								uid: U.phase,
								intervalMs: 100,
								...{
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "space-reset",
															targetSpaceUid: U.remote,
															spaceUid: U.remote,
														},
													],
												},
											],
										},
									],
								},
							},
						],
					}),
				}),
			),
		);
	} finally {
		spy.mockRestore();
	}
});
