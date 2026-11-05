import { timeConditions } from "~test/condition/support/timeConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { settleItemDeliveryFx } from "~test/support/settleItemDeliveryFx";
import { useGameFx } from "~test/support/useGameFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { wakeTickAfterFx } from "~test/game-tick/support/wakeTickAfterFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { existsWhen } from "~test/production-job/support/lineTestRuntime";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import {
	createClockConfig,
	spawnClockItemFx,
} from "~test/item-schedule/fx/clockSchedule.test/fixture";

const props = {
	ownerItemId: "runtime:forge",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:forge:run",
	}),
};

const createDisabledJobConfig = () => {
	const base = createJobTestConfig(2);
	const forge = base.items.forge;
	const localLogic = {
		conditions: [
			...timeConditions.conditions,
			{
				uid: "condition:fixture:enqueueLineFx:0:enable",
				title: "enable gate",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "ruleset:fixture:enqueueLineFx:0:enable",
					title: "enable gate",
					children: [
						{
							...existsWhen("permit"),
							not: false,
						},
					],
					not: false,
				},
			},
		],
	} satisfies Pick<ItemSchema.Type, "conditions">;

	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			permit: {
				...timeConditions,
				...base.items.tool,
				uid: "permit",

				...localLogic,
			},
			forge: {
				...timeConditions,
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						available: "condition:fixture:enqueueLineFx:0:enable",
					})),
				},

				...localLogic,
			},
		},
	});
};

const createTimedQueueJobConfig = () => {
	const base = createJobTestConfig(3);
	const forge = base.items.forge;
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...timeConditions,
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						line: {
							...production.line,
							input: [],
						},
					})),
				},
			},
		},
	});
};

describe("enqueueLineFx", () => {
	it("rejects a player enqueue of a Clock interval line without changing the queue", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnClockItemFx();
				const before = yield* readRuntimeFx();
				const attempt = yield* Effect.result(
					enqueueLineFx({
						ownerItemId: owner.id,
						executionUid: readItemLineUseUidFn({
							type: "interval",
							uid: "a",
						}),
					}),
				);
				return {
					attempt,
					before,
					after: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createClockConfig(),
				}),
			),
		);
		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt))
			expect(result.attempt.failure._tag).toBe("LineRunUnavailableError");
		expect(result.after).toEqual(result.before);
	});

	it("appends an idle ready line without starting it", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const request = yield* enqueueLineFx(props);
				return {
					request,
					runtime: yield* readRuntimeFx(),
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2),
				}),
			),
		);

		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.jobQueue).toEqual([
			result.request,
		]);
		expect(result.runtime.items.filter((item) => item.location.scope === "input")).toHaveLength(
			4,
		);
		expect(result.transition.events).toContainEqual({
			type: "job:queued",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			requestId: result.request.id,
			itemUid: "forge",
			ownerItemId: props.ownerItemId,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
		});
	});

	it("preserves interleaved cross-owner acceptance order in the canonical queue", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				for (const [id, x] of [
					[
						"runtime:forge:a",
						0,
					],
					[
						"runtime:forge:b",
						1,
					],
				] as const) {
					yield* spawnItemFx({
						id,
						itemUid: "forge",
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x,
								y: 0,
							},
						},
					});
				}

				const first = yield* enqueueLineFx({
					ownerItemId: "runtime:forge:a",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:forge:run",
					}),
				});
				const second = yield* enqueueLineFx({
					ownerItemId: "runtime:forge:b",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:forge:run",
					}),
				});
				const third = yield* enqueueLineFx({
					ownerItemId: "runtime:forge:a",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:forge:run",
					}),
				});

				return {
					requests: [
						first,
						second,
						third,
					],
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(3),
				}),
			),
		);

		expect(new Set(result.requests.map(({ id }) => id))).toHaveProperty("size", 3);
		expect(result.runtime.jobQueue).toEqual(result.requests);
	});

	it("starts the exact queued head only after concrete Autofill deliveries settle", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: props.ownerItemId,
					itemUid: "forge",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				});
				const request = yield* enqueueLineFx(props);
				for (let index = 0; index < 3; index += 1)
					yield* spawnItemFx({
						id: `runtime:water:${index}`,
						itemUid: "water",
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: index + 1,
								y: 0,
							},
						},
					});
				yield* spawnItemFx({
					id: "runtime:tool",
					itemUid: "tool",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 1,
							y: 1,
						},
					},
				});

				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const delivering = yield* readRuntimeFx();
				for (const item of delivering.items) {
					if (item.location.scope === "delivery")
						yield* settleItemDeliveryFx({
							itemId: item.id,
							generation: item.location.generation,
						});
				}

				const settled = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				return {
					delivering,
					request,
					runtime: yield* readRuntimeFx(),
					settled,
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2),
				}),
			),
		);

		expect(result.delivering.jobs).toEqual([]);
		expect(result.delivering.jobQueue).toEqual([
			{
				...result.request,
				materialSelected: true,
			},
		]);
		expect(result.settled.jobs).toEqual([]);
		expect(result.settled.jobQueue).toEqual([
			{
				...result.request,
				materialSelected: true,
			},
		]);
		expect(result.runtime.jobQueue).toEqual([]);
		expect(result.runtime.jobs).toEqual([
			expect.objectContaining({
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				ownerItemId: props.ownerItemId,
				remainingMs: 1_000,
			}),
		]);
		expect(result.runtime.jobs[0]?.id).not.toBe(result.request.id);
	});

	it("rejects a hard-disabled line instead of recording a waiting intent", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const attempt = yield* Effect.result(enqueueLineFx(props));
				return {
					attempt,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createDisabledJobConfig(),
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt)) {
			expect(result.attempt.failure).toMatchObject({
				_tag: "LineRunUnavailableError",
				ownerItemId: props.ownerItemId,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
		}
		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.jobQueue).toEqual([]);
	});

	it("preserves authoritative queue capacity", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* enqueueLineFx(props);
				const second = yield* Effect.result(enqueueLineFx(props));
				return {
					second,
					runtime: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createJobTestConfig(1),
				}),
			),
		);

		expect(Result.isFailure(result.second)).toBe(true);
		if (Result.isFailure(result.second)) {
			expect(result.second.failure).toMatchObject({
				_tag: "JobQueueFullError",
				ownerItemId: props.ownerItemId,
			});
		}
		expect(result.runtime.jobs).toEqual([]);
		expect(result.runtime.jobQueue).toHaveLength(1);
	});

	it("keeps Speed-up queue playback bounded to the fixed-step lifecycle", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: props.ownerItemId,
					itemUid: "forge",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				});
				yield* setSpeedUpGameplayFx({
					enabled: true,
				});
				yield* setCheatEnabledFx({
					enabled: true,
				});
				yield* enqueueLineFx(props);
				yield* enqueueLineFx(props);
				yield* enqueueLineFx(props);
				for (let step = 0; step < 10; step++) {
					yield* wakeTickAfterFx({
						elapsedMs: 10,
					});
				}
				const afterFirstStep = yield* readRuntimeFx();
				for (let step = 0; step < 10; step++) {
					yield* wakeTickAfterFx({
						elapsedMs: 10,
					});
				}
				const afterSecondStep = yield* readRuntimeFx();
				for (let step = 0; step < 10; step++) {
					yield* wakeTickAfterFx({
						elapsedMs: 10,
					});
				}
				const afterThirdStep = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 10,
				});
				return {
					afterFirstStep,
					afterSecondStep,
					afterThirdStep,
					completed: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: createTimedQueueJobConfig(),
					speedUpMultiplier: 10,
				}),
			),
		);

		expect(result.afterFirstStep.jobQueue).toHaveLength(2);
		expect(result.afterFirstStep.jobs).toEqual([
			expect.objectContaining({
				remainingMs: 100,
			}),
		]);
		expect(result.afterSecondStep.jobQueue).toHaveLength(1);
		expect(result.afterSecondStep.jobs).toEqual([
			expect.objectContaining({
				remainingMs: 100,
			}),
		]);
		expect(result.afterThirdStep.jobQueue).toEqual([]);
		expect(result.afterThirdStep.jobs).toEqual([
			expect.objectContaining({
				remainingMs: 100,
			}),
		]);
		expect(result.completed.jobQueue).toEqual([]);
		expect(result.completed.jobs).toEqual([]);
	});
});
