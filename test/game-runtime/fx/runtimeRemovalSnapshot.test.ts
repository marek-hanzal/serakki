import { ClockTestUids as U } from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import {
	createClockConfig,
	spawnClockItemFx,
} from "~test/item-schedule/fx/clockSchedule.test/fixture";
import { useGameFx } from "~test/support/useGameFx";

const configFn = () =>
	createClockConfig(
		{
			interval: [
				{
					uid: U.phase,
					intervalMs: 100,
					type: "sequence",
					outcome: [],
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

describe("committed runtime removal snapshots", () => {
	it("publishes the complete removed Item, including changes made inside the removal transaction", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const initial = yield* spawnClockItemFx();
				const terminal = yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const item = yield* reviseRuntimeItemFx({
							item: {
								...initial,

								counters: {
									[U.hits]: {
										min: 0,
										max: 10,
										value: 7,
									},
								},
								schedule: {
									[U.phase]: {
										remainingMs: 100,
									},
								},
							},
						});
						const removal = yield* forceRemoveRuntimeItemFx({
							item,
							origin: item.location,
							runtime: {
								...runtime,
								items: [
									item,
								],
							},
						});
						return [
							item,
							removal.runtime,
							removal.facts,
						] as const;
					}),
				);
				const transitions = yield* CommittedTransitionsFx;
				return {
					initial,
					terminal,
					transition: yield* transitions.read,
				};
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);

		expect(result.transition.previousRuntime?.items[0]).toBe(result.initial);
		expect(result.transition.runtime.items).toEqual([]);
		expect(result.transition.events).toEqual([
			{
				type: "item:removed",
				snapshot: result.terminal,
			},
		]);
		const event = result.transition.events.find(
			(candidate) => candidate.type === "item:removed",
		);
		expect(event?.snapshot).toBe(result.terminal);
		expect(event?.snapshot.revision).not.toBe(result.initial.revision);
		expect(event?.snapshot).toMatchObject({
			item: result.initial.item,
			location: result.initial.location,

			counters: {
				[U.hits]: {
					min: 0,
					max: 10,
					value: 7,
				},
			},
			schedule: {
				[U.phase]: {
					remainingMs: 100,
				},
			},
		});
	});

	it.each([
		false,
		true,
	])(
		"keeps only the last capture and excludes restored identities (restored: %s)",
		(restored) => {
			const result = Effect.runSync(
				Effect.gen(function* () {
					const initial = yield* spawnClockItemFx();
					const terminal = yield* modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							const first = yield* forceRemoveRuntimeItemFx({
								item: initial,
								origin: initial.location,
								runtime,
							});
							const item = yield* reviseRuntimeItemFx({
								item: {
									...initial,
									counters: {
										[U.hits]: {
											min: 0,
											max: 10,
											value: 7,
										},
									},
								},
							});
							const second = yield* forceRemoveRuntimeItemFx({
								item,
								origin: item.location,
								runtime: {
									...first.runtime,
									items: [
										item,
									],
								},
							});
							return [
								item,
								restored
									? {
											...second.runtime,
											items: [
												item,
											],
										}
									: second.runtime,
								[
									...first.facts,
									...second.facts,
								],
							] as const;
						}),
					);
					const transitions = yield* CommittedTransitionsFx;
					return {
						terminal,
						transition: yield* transitions.read,
					};
				}).pipe(
					useGameFx({
						config: configFn(),
					}),
				),
			);

			expect(result.transition.events).toEqual(
				restored
					? []
					: [
							{
								type: "item:removed",
								snapshot: result.terminal,
							},
						],
			);
			expect(result.transition.runtime.items).toEqual(
				restored
					? [
							result.terminal,
						]
					: [],
			);
		},
	);

	it("does not publish a removed snapshot when the enclosing transaction fails", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const item = yield* spawnClockItemFx();
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				const attempt = yield* Effect.result(
					modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							yield* forceRemoveRuntimeItemFx({
								item,
								origin: item.location,
								runtime,
							});
							return yield* Effect.fail("rejected-after-removal");
						}),
					),
				);
				return {
					before,
					attempt,
					after: yield* transitions.read,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		expect(result.after).toBe(result.before);
		expect(result.runtime).toBe(result.before.runtime);
		expect(result.after.events.some((event) => event.type === "item:removed")).toBe(false);
	});
});
