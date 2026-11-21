import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import {
	createSessionConfigFn,
	createSessionFixtureFx,
	createSessionOpenFn,
} from "~test/engine-worker/support/createSessionFixtureFx";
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
	it.live(
		"waits five minutes during continuous gameplay and saves the latest complete checkpoint",
		() =>
			Effect.gen(function* () {
				const { execution, startFx, inspectFx, writes } = yield* createSessionFixtureFx({
					open: createSessionOpenFn(createSessionConfigFn(600_000)),
					persist: true,
					intervalMs: 300_000,
				});
				yield* startFx;
				yield* execution.setPlaybackFx(false);
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(299_000));
				expect((yield* inspectFx).state.jobs[0]?.remainingMs).toBe(301_000);
				expect(writes).toHaveLength(0);
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1_000));
				expect((yield* inspectFx).state.jobs[0]?.remainingMs).toBe(300_000);
				expect(writes).toHaveLength(1);
				expect(writes[0]?.checkpoint.state.jobs[0]?.remainingMs).toBeLessThanOrEqual(
					300_100,
				);
				yield* execution.closeFx("discard");
				// Disposal stops both Tick and autosave.
				const sequence = execution.readSnapshotFn().sequence;
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(600_000));
				expect(execution.readSnapshotFn().sequence).toBe(sequence);
				expect(writes).toHaveLength(1);
			}),
	);
	it.live(
		"coalesces ongoing ticks behind a slow host write and then persists the dirty endpoint",
		() =>
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>(),
					release = yield* Deferred.make<void>();
				const saves: GameWorkerProtocolSchema.HostSave[] = [];
				const { execution, startFx, inspectFx } = yield* createSessionFixtureFx({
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
					expect((yield* inspectFx).state.jobs[0]?.remainingMs).toBe(58_800);
					expect(saves).toHaveLength(1);
					yield* Deferred.succeed(release, undefined);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(500));
					expect(saves.map((save) => save.checkpoint.state.jobs[0]?.remainingMs)).toEqual(
						[
							59_800,
							58_800,
						],
					);
					yield* execution.closeFx("discard");
				} finally {
					yield* Deferred.succeed(release, undefined);
				}
			}),
	);
	it.live(
		"does not let readonly traffic postpone a dirty checkpoint or request another autosave",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx, writes, inspectFx } =
					yield* createSessionFixtureFx({
						persist: true,
						intervalMs: 40,
					});
				yield* execution.setPlaybackFx(true);
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(40));
				expect(writes).toHaveLength(1);
				yield* commandFx({
					op: "cheat.spawnItem",
					payload: {
						itemUid: 2,
					},
				});
				const stable = yield* inspectFx;
				for (const delay of [
					15,
					15,
					9,
				]) {
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(delay));
					yield* commandFx({
						op: "studio.instances",
						payload: {},
					});
				}
				expect(writes).toHaveLength(1);
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1));
				expect(writes).toHaveLength(2);
				expect({
					sequence: writes[1]?.checkpoint.sequence,
					state: writes[1]?.checkpoint.state,
				}).toEqual(stable);
				yield* commandFx({
					op: "studio.instances",
					payload: {},
				});
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(80));
				expect(writes).toHaveLength(2);
				yield* execution.closeFx("discard");
			}),
	);
});
