import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { setSpeedUpGameplayFx } from "~/game-cheat/fx/setSpeedUpGameplayFx";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import { wakeTickAfterFx } from "~test/game-tick/support/wakeTickAfterFx";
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
const boardFn = (x: number, y = 0) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});

describe("enqueueLineFx", () => {
	it("rejects a player enqueue of a Clock interval line without changing the queue", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnClockItemFx();
				const before = yield* readRuntimeFx();
				const attempt = yield* Effect.result(
					enqueueLineFx({
						ownerItemId: owner.id,
						executionUid: readItemLineUseUidFn({
							type: "interval",
							uid: "interval",
							lineUid: "a",
						}),
					}),
				);
				expect(Result.isFailure(attempt)).toBe(true);
				if (Result.isFailure(attempt))
					expect(attempt.failure._tag).toBe("LineRunUnavailableError");
				expect(yield* readRuntimeFx()).toEqual(before);
			}).pipe(
				useGameFx({
					config: createClockConfig(),
				}),
			),
		);
	});

	it("appends ready intent without starting work, consuming or claiming Board stock", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const before = yield* readRuntimeFx();
				const request = yield* enqueueLineFx(props);
				const runtime = yield* readRuntimeFx();
				expect(runtime.jobs).toEqual([]);
				expect(runtime.jobQueue).toEqual([
					request,
				]);
				expect(runtime.items).toEqual(before.items);
				expect((yield* (yield* CommittedTransitionsFx).read).events).toContainEqual({
					type: "job:queued",
					space: boardFn(0).space,
					requestId: request.id,
					itemUid: "forge",
					...props,
				});
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2),
				}),
			),
		);
	});

	it("preserves interleaved cross-owner acceptance order in the canonical queue", () => {
		Effect.runSync(
			Effect.gen(function* () {
				for (const [id, x] of [
					[
						"a",
						0,
					],
					[
						"b",
						1,
					],
				] as const)
					yield* spawnItemFx({
						id,
						itemUid: "forge",
						location: boardFn(x),
					});
				yield* spawnItemFx({
					id: "tool",
					itemUid: "tool",
					location: boardFn(2),
				});
				const requests = [];
				for (const ownerItemId of [
					"a",
					"b",
					"a",
				])
					requests.push(
						yield* enqueueLineFx({
							...props,
							ownerItemId,
						}),
					);
				expect(new Set(requests.map(({ id }) => id)).size).toBe(3);
				expect((yield* readRuntimeFx()).jobQueue).toEqual(requests);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(3),
				}),
			),
		);
	});

	it("starts the exact queued head when a complete Board recipe exists without retroactive time", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: props.ownerItemId,
					itemUid: "forge",
					location: boardFn(0),
				});
				yield* spawnItemFx({
					id: "tool",
					itemUid: "tool",
					location: boardFn(1, 1),
				});
				const request = yield* enqueueLineFx(props);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const waiting = yield* readRuntimeFx();
				expect(waiting.jobs).toEqual([]);
				expect(waiting.jobQueue).toEqual([
					request,
				]);
				for (let index = 0; index < 3; index++)
					yield* spawnItemFx({
						id: `water:${index}`,
						itemUid: "water",
						location: boardFn(index + 1),
					});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const started = yield* readRuntimeFx();
				expect(started.jobQueue).toEqual([]);
				expect(started.jobs).toMatchObject([
					{
						...props,
						remainingMs: 1000,
					},
				]);
				expect(started.jobs[0].id).not.toBe(request.id);
				expect(started.items.some(({ item }) => item.uid === "water")).toBe(false);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(2),
				}),
			),
		);
	});

	it("rejects a hard-disabled line instead of recording waiting intent", () => {
		const base = createJobTestConfig();
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				forge: {
					...base.items.forge,
					production: {
						...base.items.forge.production!,
						lines: base.items.forge.production!.lines.map((line) => ({
							...line,
							available: "condition:nighttime",
						})),
					},
				},
			},
		});
		Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const attempt = yield* Effect.result(enqueueLineFx(props));
				expect(attempt).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "LineRunUnavailableError",
						...props,
					},
				});
				expect((yield* readRuntimeFx()).jobQueue).toEqual([]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("preserves authoritative queue capacity", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				yield* enqueueLineFx(props);
				expect(yield* Effect.result(enqueueLineFx(props))).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "JobQueueFullError",
						ownerItemId: props.ownerItemId,
					},
				});
				expect((yield* readRuntimeFx()).jobs).toEqual([]);
				expect((yield* readRuntimeFx()).jobQueue).toHaveLength(1);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(1),
				}),
			),
		);
	});

	it("keeps Speed-up queue playback bounded to the fixed-step lifecycle", () => {
		const base = createJobTestConfig(3);
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				forge: {
					...base.items.forge,
					production: {
						...base.items.forge.production!,
						lines: base.items.forge.production!.lines.map((line) => ({
							...line,
							input: [],
							available: undefined,
						})),
					},
				},
			},
		});
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: props.ownerItemId,
					itemUid: "forge",
					location: boardFn(0),
				});
				yield* setSpeedUpGameplayFx({
					enabled: true,
				});
				yield* setCheatEnabledFx({
					enabled: true,
				});
				for (let index = 0; index < 3; index++) yield* enqueueLineFx(props);
				for (let phase = 0; phase < 3; phase++) {
					for (let step = 0; step < 10; step++)
						yield* wakeTickAfterFx({
							elapsedMs: 10,
						});
					const runtime = yield* readRuntimeFx();
					expect(runtime.jobQueue).toHaveLength(2 - phase);
					expect(runtime.jobs).toMatchObject([
						{
							remainingMs: 100,
						},
					]);
				}
				yield* wakeTickAfterFx({
					elapsedMs: 10,
				});
				expect((yield* readRuntimeFx()).jobs).toEqual([]);
			}).pipe(
				useGameFx({
					config,
					speedUpMultiplier: 10,
				}),
			),
		);
	});
});
