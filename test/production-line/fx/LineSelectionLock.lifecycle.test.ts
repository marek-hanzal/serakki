import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { replaceOutcomeSelfFx } from "~/outcome/fx/replaceOutcomeSelfFx";
import { checkLineSelectionStatesFn } from "~/production-line/fn/checkLineSelectionStatesFn";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	lineFn,
	locationFn,
	lockFn,
	poolFn,
	spawnOwnerFx,
} from "./LineSelectionLock.test/fixture";

describe("Line selection lock lifecycle", () => {
	it("keeps simultaneous intervals independent and preserves saved locks without expiring them", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const runtime = yield* readRuntimeFx();
				expect(runtime.items[0].counters?.count.value).toBe(2);
				expect(Object.keys(runtime.items[0].lineSelectionLocks ?? {})).toHaveLength(2);
				const state = fromRuntimeFn({
					runtime,
				});
				state.items[0].lineSelectionLocks![
					readLineSelectionPoolUidFn({
						type: "interval",
						uid: "interval",
					})
				].unlockConditionUid = "condition:daytime";
				const hydrated = yield* fromStateFx({
					state,
				});
				expect(hydrated.items[0].lineSelectionLocks).toEqual(
					state.items[0].lineSelectionLocks,
				);
				expect(hydrated.items[0].revision).not.toBe(runtime.items[0].revision);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				expect((yield* readRuntimeFx()).items[0].counters?.count.value).toBe(4);
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		));

	it("rejects saved pool, membership and Condition references without evaluating them", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const runtime = yield* applyLockOutcomeFx({
					runtime: yield* readRuntimeFx(),
					outcome: {
						type: "lock",
						pool: poolFn(),
						lineUid: "a",
						unlockConditionUid: "permit",
					},
				});
				for (const [poolUid, lineUid, unlockConditionUid, reason] of [
					[
						'["interval","missing"]',
						"a",
						"permit",
						"missing-pool",
					],
					[
						'["interval","phase"]',
						"b",
						"permit",
						"missing-line",
					],
					[
						'["interval","interval"]',
						"a",
						"missing",
						"missing-condition",
					],
				]) {
					const broken = {
						...runtime,
						items: [
							{
								...runtime.items[0],
								lineSelectionLocks: {
									[poolUid]: {
										lineUid,
										unlockConditionUid,
									},
								},
							},
						],
					};
					expect(
						checkLineSelectionStatesFn({
							runtime: broken,
							config: prepareGameConfigFn(configFn()),
						}),
					).toEqual([
						{
							type: "line:selection-lock",
							owner: {
								type: "item",
								itemId: "owner",
							},
							poolUid,
							lineUid,
							unlockConditionUid,
							reason,
						},
					]);
					const result = yield* fromStateFx({
						state: fromRuntimeFn({
							runtime: broken,
						}),
					}).pipe(Effect.result);
					expect(result._tag).toBe("Failure");
				}
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		));

	it("replacing Self with the same definition retires its locks and rejects a late old-owner write", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const outcome = {
					type: "lock" as const,
					pool: poolFn(),
					lineUid: "a",
					unlockConditionUid: "permit",
				};
				const locked = yield* applyLockOutcomeFx({
					runtime: yield* readRuntimeFx(),
					outcome,
				});
				const replaced = yield* replaceOutcomeSelfFx({
					runtime: locked,
					ownerItemId: "owner",
					itemUid: "source",
				});
				expect(replaced.runtime.items[0].id).not.toBe("owner");
				expect(replaced.runtime.items[0].lineSelectionLocks).toBeUndefined();
				expect(
					yield* applyLockOutcomeFx({
						runtime: replaced.runtime,
						outcome,
					}),
				).toBe(replaced.runtime);
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		));

	it("keeps Space pools per generation, saves them and discards them on reset", () => {
		const config = configFn();
		const home = config.spaces.find(({ uid }) => uid === "home")!;
		home.conditions = config.items.target.conditions;
		home.interval = [
			{
				uid: "interval",
				intervalMs: 100,
				lines: [
					{
						...lineFn("space:lock", [
							lockFn("condition:nighttime"),
						]),
						weight: 1,
					},
				],
			},
		];
		home.interval = [
			...(home.interval ?? []).filter((timer) => timer.uid !== "phase"),
			{
				uid: "phase",
				intervalMs: 100,
				lines: [
					{
						...lineFn("space:lock:lifetime:2", [
							lockFn("condition:nighttime"),
						]),
						weight: 1,
					},
				],
			},
		];
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const runtime = yield* readRuntimeFx();
				const space = locationFn().space;
				const state = runtime.spaceExecutionByInstance![space];
				expect(Object.keys(state.lineSelectionLocks ?? {})).toHaveLength(2);
				const hydrated = yield* fromStateFx({
					state: fromRuntimeFn({
						runtime,
					}),
				});
				expect(hydrated.spaceExecutionByInstance![space].lineSelectionLocks).toEqual(
					state.lineSelectionLocks,
				);
				const reset = yield* resetSpaceRuntimeFx({
					runtime,
					space,
					spaceUid: "home",
				});
				expect(reset.runtime.spaceExecutionByInstance![space].generation).not.toBe(
					state.generation,
				);
				expect(
					reset.runtime.spaceExecutionByInstance![space].lineSelectionLocks,
				).toBeUndefined();
				expect(
					yield* applyLockOutcomeFx({
						runtime: reset.runtime,
						outcome: {
							type: "lock",
							pool: {
								owner: {
									type: "space",
									execution: {
										space,
										generation: state.generation,
									},
									spaceUid: "home",
								},
								source: {
									type: "interval",
									uid: "interval",
								},
							},
							lineUid: "space:lock",
							unlockConditionUid: "condition:nighttime",
						},
					}),
				).toBe(reset.runtime);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});
});
