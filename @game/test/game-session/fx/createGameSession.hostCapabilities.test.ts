import { Deferred, Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionFixtureFx, createSessionOpenFn } from "./createGameSession.test/fixture";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

describe("C++ session host capabilities", () => {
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
	it("keeps restored numeric identities and RNG under C++ ownership", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const first = yield* createSessionFixtureFx();
					const saved = yield* first.checkpointFx;
					yield* first.execution.closeFx("discard");
					const restored = yield* createSessionFixtureFx({
						open: {
							...createSessionOpenFn(),
							initial: {
								kind: "restore",
								checkpoint: saved,
							},
						},
					});
					yield* restored.commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					});
					const after = yield* restored.checkpointFx;
					expect(after.identityCursor).toBe(saved.identityCursor + 2);
					expect(after.state.items.at(-1)?.id).toBe(saved.identityCursor + 1);
					expect(after.random).toEqual(saved.random);
				}),
			),
		);
	});
	it("drives Tick and autosave with host time and stops both at disposal", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, checkpointFx, startFx, writes } =
						yield* createSessionFixtureFx({
							persist: true,
						});
					yield* startFx;
					yield* execution.setPlaybackFx(false);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(300));
					expect((yield* checkpointFx).state.jobs).toHaveLength(0);
					expect(
						writes.some((save) =>
							save.checkpoint.state.items.some((item) => item.itemUid === 2),
						),
					).toBe(true);
					yield* execution.closeFx("discard");
					const sequence = execution.readSnapshotFn().sequence,
						writeCount = writes.length;
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1000));
					expect(execution.readSnapshotFn().sequence).toBe(sequence);
					expect(writes).toHaveLength(writeCount);
				}),
			),
		);
	});
	it("coalesces changes behind one outstanding autosave ACK and persists the dirty endpoint once", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const entered = yield* Deferred.make<void>(),
						release = yield* Deferred.make<void>();
					const writes: GameWorkerProtocolSchema.HostSave[] = [];
					const { execution, commandFx } = yield* createSessionFixtureFx({
						persist: true,
						writeSaveFx: (save) =>
							Effect.gen(function* () {
								writes.push(save);
								if (writes.length === 1) {
									yield* Deferred.succeed(entered, undefined);
									yield* Deferred.await(release);
								}
								return {
									status: "written" as const,
									slot: save.slot,
									coveredSequence: save.capturedAtSequence,
									writeId: "ack:" + writes.length,
									savedAtUnixMs: 0,
								};
							}),
					});
					yield* execution.setPlaybackFx(true);
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					yield* Deferred.await(entered);
					try {
						yield* commandFx({
							op: "cheat.spawnItem",
							payload: {
								itemUid: 2,
							},
						});
						yield* commandFx({
							op: "cheat.spawnItem",
							payload: {
								itemUid: 2,
							},
						});
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1000));
						expect(writes).toHaveLength(1);
						yield* Deferred.succeed(release, undefined);
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
						expect(writes).toHaveLength(2);
						expect(writes[1]?.checkpoint.state.items).toHaveLength(3);
						expect(writes[1]?.capturedAtSequence).toBe(
							execution.readSnapshotFn().sequence,
						);
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(1000));
						expect(writes).toHaveLength(2);
					} finally {
						yield* Deferred.succeed(release, undefined);
					}
				}),
			),
		);
	});
});
