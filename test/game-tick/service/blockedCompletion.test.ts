import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { TickTestClockLayer } from "~test/game-tick/support/wakeTickAfterFx";
import { TickLayerFx } from "~/game-tick/layer/TickLayerFx";
import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Layer, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { markCheatsEnabledFx } from "~/game-cheat/fx/markCheatsEnabledFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { removeRuntimeItemForTestFx } from "~test/item-interaction/support/removeRuntimeItemForTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { wakeTickAfterFx } from "~test/game-tick/support/wakeTickAfterFx";
import {
	BlockedCompletionTestUids as B,
	createBlockedCompletionTestConfig,
	prepareBlockedCompletionRuntimeFx,
} from "~test/game-tick/support/blockedCompletionTestRuntime";
import {
	TickFailureTestUids as T,
	createTickFailureTestConfig,
} from "~test/game-tick/support/createTickFailureTestConfig";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";

describe("blocked job completion", () => {
	it("keeps paid work until both placement and availability permit completion", () => {
		let cheatsEnabled = false;

		const result = Effect.runSync(
			Effect.gen(function* () {
				const transitions = yield* CommittedTransitionsFx;
				const owners = yield* prepareBlockedCompletionRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1_000,
				});
				const blocked = yield* readRuntimeFx();
				const store = yield* RuntimeStoreFx;
				const saved = CheckpointSchema.parse(
					JSON.parse(JSON.stringify(yield* store.readCheckpoint)),
				);
				const hydrated = yield* fromStateFx({
					state: saved.state,
				});
				expect({
					...saved,
					state: fromRuntimeFn({
						runtime: hydrated,
					}),
				}).toEqual(saved);
				expect(yield* store.readCheckpoint).toEqual(saved);
				expect(hydrated.jobs).toEqual(blocked.jobs);
				expect(hydrated.items.some((item) => item.item.uid === U.water)).toBe(false);
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						hydrated,
					] as const),
				);
				yield* Effect.sync(() => {
					cheatsEnabled = true;
				}).pipe(Effect.andThen(markCheatsEnabledFx()));
				yield* setGameTimeFx(0);
				const blockers = hydrated.items
					.filter((item) => item.item.uid === B.blocker)
					.slice(0, 2);
				for (const blocker of blockers) {
					yield* removeRuntimeItemForTestFx({
						itemId: blocker.id,
						revision: blocker.revision,
					});
				}

				const cleared = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const paused = yield* transitions.read;
				yield* setGameTimeFx(720);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const recovered = yield* transitions.read;
				return {
					blocked,
					owners,
					cleared,
					paused,
					recovered,
				};
			}).pipe(
				useGameFx({
					cheatsEnabledFx: Effect.sync(() => cheatsEnabled),
					config: createBlockedCompletionTestConfig(),
				}),
			),
		);

		expect(result.blocked.jobs).toEqual([
			expect.objectContaining({
				ownerItemId: result.owners.blockedOwner.id,
				remainingMs: 0,
			}),
		]);
		expect(
			result.blocked.jobs.some((job) => job.ownerItemId === result.owners.freeOwner.id),
		).toBe(false);
		expect(
			result.blocked.items.find((item) => item.id === result.owners.tool.id),
		).toBeDefined();
		expect(result.blocked.items.some((item) => item.item.uid === U.water)).toBe(false);
		expect(result.blocked.items.filter((item) => item.item.uid === B.ingot)).toEqual([]);

		expect(result.paused.runtime.jobs).toEqual(result.blocked.jobs);
		expect(result.paused.runtime.items).toEqual(result.cleared.items);
		expect(
			result.paused.events.some(
				(event) => event.type === GameEventEnumSchema.enum.JobCompleted,
			),
		).toBe(false);
		expect(
			result.recovered.events.filter(
				(event) => event.type === GameEventEnumSchema.enum.JobCompleted,
			),
		).toEqual([
			expect.objectContaining({
				jobId: result.blocked.jobs[0]?.id,
			}),
		]);
		expect(result.recovered.runtime.jobs).toEqual([]);
		expect(result.recovered.runtime.items.some((item) => item.item.uid === U.water)).toBe(
			false,
		);
		expect(result.recovered.events.some((event) => event.type === "item:consumed")).toBe(false);
		expect(
			result.recovered.runtime.items.filter((item) => item.item.uid === U.tool).length,
		).toBe(1);
		expect(
			result.recovered.runtime.items.filter((item) => item.item.uid === B.ingot).length,
		).toBe(1);
	});
	it("consumes the attempted budget when outcome completion fatally fails", () => {
		const prepared = prepareGameConfigFn(createTickFailureTestConfig());
		// Test-owned mutable backing intentionally injects a fatal completion failure.
		const catalog = new Map(prepared.itemById);
		const config = {
			...prepared,
			itemById: catalog,
		};
		const core = Layer.merge(
			GameRuntimeLayerFx({
				config,
			}),
			TickTestClockLayer,
		);
		const tick = TickLayerFx({}).pipe(Layer.provide(core));
		const result = Effect.runSync(
			Effect.gen(function* () {
				const outcome = catalog.get(T.completionOutput);
				if (outcome === undefined) throw new Error("Expected failure outcome fixture.");
				const owner = yield* spawnItemFx({
					itemUid: U.forge,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				yield* startLineFx({
					ownerItemId: owner.id,
					productionUid: U.line,
				});
				yield* wakeTickAfterFx({
					elapsedMs: 100,
				});
				catalog.delete(T.completionOutput);
				const before = yield* readRuntimeFx();
				const attempt = yield* Effect.result(
					wakeTickAfterFx({
						elapsedMs: 200,
					}),
				);
				const afterFailure = yield* readRuntimeFx();
				catalog.set(T.completionOutput, outcome);
				yield* wakeTickAfterFx({
					elapsedMs: 0,
				});
				const afterNoRetry = yield* readRuntimeFx();
				yield* wakeTickAfterFx({
					elapsedMs: 100,
				});
				return {
					afterFailure,
					afterNoRetry,
					attempt,
					before,
					recovered: yield* readRuntimeFx(),
				};
			}).pipe(Effect.provide(Layer.merge(core, tick))),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isSuccess(result.attempt)) throw new Error("Expected Tick failure.");
		expect(result.attempt.failure).toMatchObject({
			_tag: "ItemNotFoundError",
			itemUid: T.completionOutput,
		});
		expect(result.afterFailure).toEqual(result.before);
		expect(result.afterNoRetry).toEqual(result.before);
		expect(result.recovered.jobs).toEqual([]);
		expect(result.recovered.items.some((item) => item.item.uid === T.completionOutput)).toBe(
			true,
		);
	});
});
