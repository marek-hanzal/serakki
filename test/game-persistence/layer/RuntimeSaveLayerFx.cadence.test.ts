import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Deferred, Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { RuntimeSaveLayerFx } from "~/game-persistence/layer/RuntimeSaveLayerFx";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { GameSessionLayerFx } from "~/game-session/layer/GameSessionLayerFx";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/line-execution/support/jobTestConfig";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";

it.effect(
	"waits five minutes before autosaving ongoing gameplay and saves the latest snapshot",
	() => {
		const saves: StateSchema.Type[] = [];
		const core = GameSessionLayerFx({
			config: prepareGameConfigFn(createJobTestConfig(2, 600_000)),
		});
		const save = RuntimeSaveLayerFx({
			saveFx: (state) =>
				Effect.sync(() => {
					saves.push(state);
				}),
		}).pipe(Layer.provide(core));
		return Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			yield* TestClock.adjust(299_000);
			expect((yield* readRuntimeFx()).jobs[0]?.remainingMs).toBe(301_000);
			expect(saves).toEqual([]);
			yield* TestClock.adjust(1_000);
			expect((yield* readRuntimeFx()).jobs[0]?.remainingMs).toBe(300_000);
			const writesWhileRunning = saves.length;
			yield* (yield* RuntimeSaveFx).discard;
			expect(writesWhileRunning).toBe(1);
			expect(saves.at(-1)?.jobs[0]?.remainingMs).toBeLessThanOrEqual(300_100);
		}).pipe(Effect.provide(Layer.merge(core, save)));
	},
);

it.effect(
	"coalesces Tick changes during a slow autosave and then saves the latest snapshot",
	() => {
		const savedRemainingMs: number[] = [];
		const core = GameSessionLayerFx({
			config: prepareGameConfigFn(createJobTestConfig(2, 60_000)),
		});
		return Effect.gen(function* () {
			const releaseFirstWrite = yield* Deferred.make<void>();
			let writes = 0;
			const save = RuntimeSaveLayerFx({
				intervalMs: 250,
				saveFx: (state) =>
					Effect.gen(function* () {
						writes += 1;
						if (writes === 1) yield* Deferred.await(releaseFirstWrite);
						savedRemainingMs.push(state.jobs[0]?.remainingMs ?? -1);
					}),
			}).pipe(Layer.provide(core));
			yield* Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				yield* startLineFx({
					ownerItemId: owner.id,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:forge:run",
					}),
				});
				yield* TestClock.adjust(250);
				expect(writes).toBe(1);
				yield* TestClock.adjust(1_000);
				yield* (yield* GameLoopFx).pause;
				expect((yield* readRuntimeFx()).jobs[0]?.remainingMs).toBe(58_800);
				expect(writes).toBe(1);
				yield* Deferred.succeed(releaseFirstWrite, undefined);
				yield* TestClock.adjust(500);
				expect(savedRemainingMs).toEqual([
					59_800,
					58_800,
				]);
				yield* (yield* RuntimeSaveFx).discard;
			}).pipe(
				Effect.ensuring(Deferred.succeed(releaseFirstWrite, undefined)),
				Effect.provide(Layer.merge(core, save)),
			);
		});
	},
);
