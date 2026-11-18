import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionFixtureFx } from "~test/game-session/fx/createGameSession.test/fixture";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

const receiptFn = (save: GameWorkerProtocolSchema.HostSave) => ({
	status: "written" as const,
	slot: save.slot,
	coveredSequence: save.capturedAtSequence,
	writeId: "persisted",
	savedAtUnixMs: Date.now(),
});
describe("C++ persistence settlement", () => {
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
	it("preserves the complete mixed autosave Cause and freezes once", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const failure = new Error("save typed failure"),
						defect = new Error("save defect");
					const cause = Cause.combine(Cause.fail(failure), Cause.die(defect));
					const { execution } = yield* createSessionFixtureFx({
						persist: true,
						writeSaveFx: () => Effect.failCause(cause),
					});
					let notifications = 0;
					const unsubscribe = execution.subscribeFn(() => {
						if (execution.readSnapshotFn().fatal !== null) notifications++;
					});
					try {
						yield* execution.setPlaybackFx(true);
						yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
						expect(execution.readSnapshotFn().fatal?.source).toBe("autosave");
						const observed = execution.readSnapshotFn().fatal?.cause;
						expect(Cause.isCause(observed)).toBe(true);
						if (!Cause.isCause(observed))
							throw new Error("Expected the complete autosave Cause.");
						expect(observed.reasons.map((reason) => reason._tag)).toEqual([
							"Fail",
							"Die",
						]);
						const [typed, fatal] = observed.reasons;
						if (typed?._tag !== "Fail" || fatal?._tag !== "Die")
							throw new Error("Lost autosave failure reasons.");
						expect(typed.error).toBe(failure);
						expect(fatal.defect).toBe(defect);
						expect(notifications).toBe(1);
						yield* execution.closeFx("discard");
					} finally {
						unsubscribe();
					}
				}),
			),
		);
	});
	it("does not acknowledge or deduplicate a checkpoint skipped while saving is disabled", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					let enabled = false;
					const { execution, commandFx, writes } = yield* createSessionFixtureFx({
						persist: true,
						isSavingEnabledFn: () => enabled,
					});
					yield* commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					});
					yield* execution.flushSaveFx;
					expect(writes).toHaveLength(0);
					enabled = true;
					yield* execution.flushSaveFx;
					expect(writes).toHaveLength(1);
					expect(writes[0]?.checkpoint.state.items).toHaveLength(2);
					yield* execution.flushSaveFx;
					expect(writes).toHaveLength(1);
				}),
			),
		);
	});
	it("coalesces committed checkpoints and leaves a rejected operation outside persistence", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx, checkpointFx, writes } =
						yield* createSessionFixtureFx({
							persist: true,
						});
					yield* execution.setPlaybackFx(true);
					for (let n = 0; n < 2; n++)
						yield* commandFx({
							op: "cheat.spawnItem",
							payload: {
								itemUid: 2,
							},
						});
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
					expect(writes).toHaveLength(1);
					const before = yield* checkpointFx;
					expect(writes[0]?.checkpoint).toEqual(before);
					const rejected = yield* Effect.exit(
						commandFx({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: 999,
								productionUid: 30,
							},
						}),
					);
					expect(Exit.isFailure(rejected)).toBe(true);
					expect(yield* checkpointFx).toEqual(before);
					yield* execution.flushSaveFx;
					expect(writes).toHaveLength(1);
				}),
			),
		);
	});
	it("serializes manual snapshots with the current slot and writes unchanged manual snapshots", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const entered = yield* Deferred.make<void>(),
						release = yield* Deferred.make<void>();
					const writes: string[] = [];
					const { execution } = yield* createSessionFixtureFx({
						persist: true,
						writeSaveFx: (save) =>
							Effect.gen(function* () {
								writes.push(save.slot + ":start");
								if (writes.length === 1) {
									yield* Deferred.succeed(entered, undefined);
									yield* Deferred.await(release);
								}
								writes.push(save.slot + ":end");
								return receiptFn(save);
							}),
					});
					const manual = yield* execution.saveManualFx.pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Deferred.await(entered);
					const auto = yield* execution.flushSaveFx.pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					try {
						expect(writes).toEqual([
							"manual:start",
						]);
						yield* Deferred.succeed(release, undefined);
						yield* Fiber.join(manual);
						yield* Fiber.join(auto);
						yield* execution.saveManualFx;
						expect(writes).toEqual([
							"manual:start",
							"manual:end",
							"current:start",
							"current:end",
							"manual:start",
							"manual:end",
						]);
					} finally {
						yield* Deferred.succeed(release, undefined);
					}
				}),
			),
		);
	});
	it("joins concurrent close callers after one final host write and rejects later commands", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const entered = yield* Deferred.make<void>(),
						release = yield* Deferred.make<void>();
					let writes = 0;
					const { execution, commandFx } = yield* createSessionFixtureFx({
						persist: true,
						writeSaveFx: (save) =>
							Effect.gen(function* () {
								writes++;
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(release);
								return receiptFn(save);
							}),
					});
					const first = yield* execution.closeFx("flush").pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					yield* Deferred.await(entered);
					const second = yield* execution.closeFx("flush").pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					try {
						expect(writes).toBe(1);
						expect(first.pollUnsafe()).toBeUndefined();
						expect(second.pollUnsafe()).toBeUndefined();
						expect(
							Exit.isFailure(
								yield* Effect.exit(
									commandFx({
										op: "game.acknowledgeEntry",
										payload: {},
									}),
								),
							),
						).toBe(true);
						yield* Deferred.succeed(release, undefined);
						yield* Fiber.join(first);
						yield* Fiber.join(second);
						expect(writes).toBe(1);
					} finally {
						yield* Deferred.succeed(release, undefined);
					}
				}),
			),
		);
	});
});

it("does not let readonly traffic postpone a dirty checkpoint or request another autosave", async () => {
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
			"Date",
			"performance",
		],
	});
	try {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx, writes, checkpointFx } =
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
					const stable = yield* checkpointFx;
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
					expect(writes[1]?.checkpoint).toEqual(stable);
					yield* commandFx({
						op: "studio.instances",
						payload: {},
					});
					yield* Effect.promise(() => vi.advanceTimersByTimeAsync(80));
					expect(writes).toHaveLength(2);
					yield* execution.closeFx("discard");
				}),
			),
		);
	} finally {
		vi.useRealTimers();
	}
});
