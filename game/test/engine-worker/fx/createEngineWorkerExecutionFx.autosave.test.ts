import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createSessionConfigFn,
	createSessionFixtureFx,
	createSessionOpenFn,
} from "~test/game-session/fx/createGameSession.test/fixture";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

describe("C++ autosave cadence", () => {
	beforeEach(() =>
		vi.useFakeTimers({
			toFake: [
				"setTimeout",
				"clearTimeout",
				"Date",
				"performance",
			],
		}),
	);
	afterEach(() => vi.useRealTimers());
	it("waits five minutes during continuous gameplay and saves the latest complete checkpoint", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, startFx, checkpointFx, writes } =
						yield* createSessionFixtureFx({
							open: createSessionOpenFn(createSessionConfigFn(600_000)),
							persist: true,
							intervalMs: 300_000,
						});
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(299_000));
					expect((yield* checkpointFx).state.jobs[0]?.remainingMs).toBe(301_000);
					expect(writes).toHaveLength(0);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1_000));
					expect((yield* checkpointFx).state.jobs[0]?.remainingMs).toBe(300_000);
					expect(writes).toHaveLength(1);
					expect(writes[0]?.checkpoint.state.jobs[0]?.remainingMs).toBeLessThanOrEqual(
						300_100,
					);
					yield* execution.closeFx("discard");
				}),
			),
		);
	});
	it("coalesces ongoing ticks behind a slow host write and then persists the dirty endpoint", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const entered = yield* Deferred.make<void>(),
						release = yield* Deferred.make<void>();
					const saves: GameWorkerProtocolSchema.HostSave[] = [];
					const { execution, startFx, checkpointFx } = yield* createSessionFixtureFx({
						open: createSessionOpenFn(createSessionConfigFn(60_000)),
						persist: true,
						intervalMs: 250,
						writeSaveFx: (save) =>
							Effect.gen(function* () {
								saves.push(save);
								if (saves.length === 1) {
									yield* Deferred.succeed(entered, undefined);
									yield* Deferred.await(release);
								}
								return {
									status: "written" as const,
									slot: save.slot,
									coveredSequence: save.capturedAtSequence,
									writeId: "saved:" + saves.length,
									savedAtUnixMs: Date.now(),
								};
							}),
					});
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(250));
					yield* Deferred.await(entered);
					try {
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1_000));
						yield* execution.setPlaybackFx(true);
						expect((yield* checkpointFx).state.jobs[0]?.remainingMs).toBe(58_800);
						expect(saves).toHaveLength(1);
						yield* Deferred.succeed(release, undefined);
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(500));
						expect(
							saves.map((save) => save.checkpoint.state.jobs[0]?.remainingMs),
						).toEqual([
							59_800,
							58_800,
						]);
						yield* execution.closeFx("discard");
					} finally {
						yield* Deferred.succeed(release, undefined);
					}
				}),
			),
		);
	});
});
