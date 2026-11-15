import { timeConditions } from "~test/condition/support/timeConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { startFx } from "~/game-start/fx/startFx";

import { Clock, Deferred, Effect, Fiber } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { wakeTickAfterFx } from "~test/game-tick/support/wakeTickAfterFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { TickFx } from "~/game-tick/service/TickFx";
import {
	JobTestUids as U,
	createJobTestConfig,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";
import { existsWhen } from "~test/production-job/support/lineTestRuntime";
import {
	createFixedStepTestConfig,
	prepareFixedStepRuntimeFx,
	summarizeFixedStepRuntimeFn,
} from "~test/game-tick/support/fixedStepTestRuntime";

const L = {
	permit: 201,
	enabled: 5105,
} as const;
const localLogicFn = (firstUid: number) =>
	({
		conditions: [
			...timeConditions({
				daytime: firstUid,
				daytimeRuleSet: firstUid + 1,
				nighttime: firstUid + 2,
				nighttimeRuleSet: firstUid + 3,
			}).conditions,
			{
				uid: firstUid + 4,
				title: "enable gate",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: firstUid + 5,
					title: "enable gate",
					children: [
						{
							...existsWhen(L.permit),
							not: false,
						},
					],
					not: false,
				},
			},
		],
	}) satisfies Pick<ItemSchema.Type, "conditions">;
const createLiveRuleConfig = () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[L.permit]: {
				...base.items[U.tool],
				...localLogicFn(5201),
				uid: L.permit,
				title: "Permit",
				description: "Keeps the forge enabled.",
			},
			[U.forge]: {
				...forge,
				...localLogicFn(5101),
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						runWhile: L.enabled,
					})),
				},
			},
		},
	});
};

describe("TickFx automatic pacing", () => {
	it("advances one step after a missing host interval without retaining fractional debt", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 6 * 60 * 60 * 1000 + 99,
				});
				const afterGap = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 0,
				});
				const afterRepeatedWake = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 99,
				});
				const beforeNextStep = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 1,
				});
				return {
					afterGap,
					afterRepeatedWake,
					beforeNextStep,
					afterNextStep: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(60 * 60 * 1000),
				}),
			),
		);
		expect(result.afterGap.jobs[0]?.remainingMs).toBe(60 * 60 * 1000 - 100);
		expect(result.afterRepeatedWake).toBe(result.afterGap);
		expect(result.beforeNextStep).toBe(result.afterGap);
		expect(result.afterNextStep.jobs[0]?.remainingMs).toBe(60 * 60 * 1000 - 200);
	});
	it("accumulates wall time until the exact fixed-step boundary", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 99,
				});
				const beforeBoundary = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 1,
				});
				return {
					atBoundary: yield* readRuntimeFx(),
					beforeBoundary,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.beforeBoundary.jobs[0]?.remainingMs).toBe(1_000);
		expect(result.atBoundary.jobs[0]?.remainingMs).toBe(900);
	});
	it("paces from the local monotonic clock even when the wall clock moves backwards", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				const clock = yield* Clock.Clock;
				return yield* Effect.gen(function* () {
					yield* wakeTickAfterFx({
						elapsedMs: 99,
					});
					const before = yield* readRuntimeFx();
					yield* wakeTickAfterFx({
						elapsedMs: 1,
					});
					return {
						before,
						after: yield* readRuntimeFx(),
					};
				}).pipe(
					Effect.provideService(Clock.Clock, {
						...clock,
						currentTimeMillis: Effect.succeed(-1_000_000),
						currentTimeMillisUnsafe: () => -1_000_000,
					}),
				);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);
		expect(result.before.jobs[0]?.remainingMs).toBe(1_000);
		expect(result.after.jobs[0]?.remainingMs).toBe(900);
	});

	it("publishes world time in an idle Runtime and keeps advancing after an external command", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				const beforeIdle = yield* (yield* CommittedTransitionsFx).read;
				yield* wakeTickAfterFx({
					elapsedMs: 200,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 2_000,
				});
				const afterIdle = yield* (yield* CommittedTransitionsFx).read;

				const owner = yield* prepareJobLineFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				const afterCommand = yield* (yield* CommittedTransitionsFx).read;
				yield* wakeTickAfterFx({
					elapsedMs: 200,
				});
				const afterRearmedTick = yield* (yield* CommittedTransitionsFx).read;

				return {
					afterCommand,
					afterIdle,
					afterRearmedTick,
					beforeIdle,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);

		expect(result.afterIdle.runtime.time).toBe(result.beforeIdle.runtime.time + 0.075);
		expect(result.afterIdle.runtime.items).toBe(result.beforeIdle.runtime.items);
		expect(result.afterIdle.sequence).toBe(result.beforeIdle.sequence + 2);
		expect(result.afterRearmedTick.sequence).toBe(result.afterCommand.sequence + 1);
		expect(result.afterRearmedTick.runtime.jobs[0]?.remainingMs).toBe(900);
	});

	it("serializes concurrent wakes without admitting the same cadence slot twice", async () => {
		const result = await Effect.runPromise(
			Effect.gen(function* () {
				const firstObserved = yield* Deferred.make<void>();
				const releaseFirst = yield* Deferred.make<void>();
				let nowMs = 0;
				const clockFx = Effect.suspend(() => {
					const observed = nowMs;
					return observed === 200
						? Deferred.succeed(firstObserved, undefined).pipe(
								Effect.andThen(Deferred.await(releaseFirst)),
								Effect.as(observed),
							)
						: Effect.succeed(observed);
				});
				return yield* Effect.gen(function* () {
					const owner = yield* prepareJobLineFx();
					yield* startLineFx({
						ownerItemId: owner.id,
						productionUid: U.line,
					});
					const tick = yield* TickFx;
					nowMs = 200;
					const first = yield* tick.advanceRuntime.pipe(Effect.forkChild);
					yield* Deferred.await(firstObserved);
					const second = yield* tick.advanceRuntime.pipe(Effect.forkChild);
					yield* Effect.yieldNow;
					yield* Deferred.succeed(releaseFirst, undefined);
					yield* Fiber.join(first);
					yield* Fiber.join(second);
					const concurrent = yield* readRuntimeFx();
					nowMs = 500;
					yield* tick.advanceRuntime;
					const later = yield* readRuntimeFx();
					yield* tick.advanceRuntime;
					return {
						concurrent,
						later,
						repeated: yield* readRuntimeFx(),
					};
				}).pipe(
					useGameFx({
						config: createJobTestConfig(),
					}),
					Effect.provideService(TickClockFx, clockFx),
				);
			}),
		);

		expect(result.concurrent.jobs[0]?.remainingMs).toBe(900);
		expect(result.later.jobs[0]?.remainingMs).toBe(800);
		expect(result.repeated).toBe(result.later);
	});
});

describe("explicit runtime advancement", () => {
	it("retains a ten-minute manual simulation budget in one atomic commit", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 600_000,
				});
				return {
					before,
					after: yield* transitions.read,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(60 * 60 * 1000),
				}),
			),
		);
		expect(result.after.sequence).toBe(result.before.sequence + 1);
		expect(result.after.simulationElapsedMs).toBe(600_000);
		expect(result.after.runtime.jobs[0]?.remainingMs).toBe(50 * 60 * 1000);
		expect(result.after.runtime.time).toBe(result.before.runtime.time + 225);
	});

	it("keeps remaining time unchanged while a live rule pauses the job", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const permit = yield* spawnItemFx({
					itemUid: L.permit,
					spaceUid: U.home,
					position: {
						x: 4,
						y: 0,
					},
				});
				const owner = yield* prepareJobLineFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				yield* removeRuntimeItemForTestFx({
					itemId: permit.id,
					revision: permit.revision,
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 500,
				});
				const paused = yield* readRuntimeFx();
				yield* spawnItemFx({
					itemUid: L.permit,
					spaceUid: U.home,
					position: {
						x: 4,
						y: 0,
					},
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 500,
				});
				const resumed = yield* readRuntimeFx();
				return {
					paused,
					resumed,
				};
			}).pipe(
				useGameFx({
					config: createLiveRuleConfig(),
				}),
			),
		);

		expect(result.paused.jobs[0]).toMatchObject({
			remainingMs: 1_000,
		});
		expect(result.resumed.jobs[0]).toMatchObject({
			remainingMs: 500,
		});
	});
});

describe("fixed Tick steps", () => {
	it("uses one step-start live-rule snapshot regardless of runtime job-array order", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const runtime = yield* prepareFixedStepRuntimeFx();
				const forward = yield* advanceRuntimeStepFx(runtime);
				const reversed = yield* advanceRuntimeStepFx({
					...runtime,
					jobs: [
						...runtime.jobs,
					].reverse(),
				});
				const next = yield* advanceRuntimeStepFx(forward.runtime);
				const third = yield* advanceRuntimeStepFx(next.runtime);
				return {
					forward: summarizeFixedStepRuntimeFn(forward.runtime),
					next: summarizeFixedStepRuntimeFn(next.runtime),
					reversed: summarizeFixedStepRuntimeFn(reversed.runtime),
					third: summarizeFixedStepRuntimeFn(third.runtime),
				};
			}).pipe(
				useGameFx({
					config: createFixedStepTestConfig(),
				}),
			),
		);

		expect(result.forward).toEqual({
			dependentRemainingMs: 400,
			enablerActive: true,
			permitQuantity: 0,
		});
		expect(result.reversed).toEqual(result.forward);
		expect(result.next).toEqual({
			dependentRemainingMs: 400,
			enablerActive: false,
			permitQuantity: 1,
		});
		expect(result.third).toEqual({
			dependentRemainingMs: 300,
			enablerActive: false,
			permitQuantity: 1,
		});
	});
});
