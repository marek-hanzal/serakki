import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { createSessionFixtureFx } from "~test/engine-worker/support/createSessionFixtureFx";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

describe("C++ execution final save lifecycle", () => {
	it.effect("preserves mixed final-save failures and their original payload identities", () =>
		Effect.gen(function* () {
			const failure = new Error("final save failed"),
				defect = new Error("final save defect");
			const cause = Cause.combine(Cause.fail(failure), Cause.die(defect));
			const { execution, commandFx } = yield* createSessionFixtureFx({
				persist: true,
				writeSaveFx: () => Effect.failCause(cause),
			});
			const exit = yield* Effect.exit(execution.closeFx("flush"));
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(exit.cause).toBe(cause);
				expect(exit.cause.reasons).toEqual(cause.reasons);
			}
			expect(
				Exit.isFailure(
					yield* Effect.exit(
						commandFx({
							op: "session.preferences",
							payload: {
								simpleMode: true,
							},
						}),
					),
				),
			).toBe(true);
			// Explicit discard stays idempotent after a failed final save.
			yield* execution.closeFx("discard");
			yield* execution.closeFx("discard");
		}),
	);
	it.effect("joins an admitted host save before an interrupted flush returns", () =>
		Effect.gen(function* () {
			const entered = yield* Deferred.make<void>(),
				release = yield* Deferred.make<void>();
			let writes = 0;
			const { execution } = yield* createSessionFixtureFx({
				persist: true,
				writeSaveFx: (save) =>
					Deferred.succeed(entered, undefined).pipe(
						Effect.andThen(Deferred.await(release)),
						Effect.andThen(
							Effect.sync(() => {
								writes++;
								return {
									status: "written" as const,
									slot: save.slot,
									coveredSequence: save.capturedAtSequence,
									writeId: "joined",
									savedAtUnixMs: 0,
								};
							}),
						),
					),
			});
			const flushing = yield* execution.flushSaveFx.pipe(
				Effect.forkChild({
					startImmediately: true,
				}),
			);
			yield* Deferred.await(entered);
			const cancelling = yield* Fiber.interrupt(flushing).pipe(
				Effect.forkChild({
					startImmediately: true,
				}),
			);
			try {
				expect(flushing.pollUnsafe()).toBeUndefined();
				expect(cancelling.pollUnsafe()).toBeUndefined();
				expect(writes).toBe(0);
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(cancelling);
				const exit = yield* Fiber.await(flushing);
				expect(Exit.isFailure(exit)).toBe(true);
				if (Exit.isFailure(exit)) expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
				yield* execution.flushSaveFx;
				expect(writes).toBe(1);
			} finally {
				yield* Deferred.succeed(release, undefined);
			}
		}),
	);
	it.effect(
		"keeps a failed final save retryable with the same checkpoint and rejects later gameplay",
		() =>
			Effect.gen(function* () {
				const saves: GameWorkerProtocolSchema.HostSave[] = [];
				const { execution, commandFx, startFx } = yield* createSessionFixtureFx({
					persist: true,
					writeSaveFx: (save) =>
						Effect.suspend(() => {
							saves.push(save);
							return saves.length === 1
								? Effect.fail(new Error("unavailable"))
								: Effect.succeed({
										status: "written" as const,
										slot: save.slot,
										coveredSequence: save.capturedAtSequence,
										writeId: "retry",
										savedAtUnixMs: 0,
									});
						}),
				});
				yield* startFx;
				expect(Exit.isFailure(yield* Effect.exit(execution.closeFx("flush")))).toBe(true);
				expect(
					Exit.isFailure(
						yield* Effect.exit(
							commandFx({
								op: "simulation.advance",
								payload: {
									steps: 1,
								},
							}),
						),
					),
				).toBe(true);
				yield* execution.closeFx("flush");
				expect(saves).toHaveLength(2);
				expect(saves[1]).toEqual(saves[0]);
				expect(saves[0]?.checkpoint.state.jobs).toHaveLength(1);
			}),
	);
	it.effect(
		"cancels before the exact commit gate and excludes the write from the final persisted checkpoint",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx, saveFx, writes } =
					yield* createSessionFixtureFx({
						persist: true,
					});
				const before = yield* saveFx;
				let admissions = 0;
				const cancelled = yield* Effect.exit(
					commandFx(
						{
							op: "item.spawn",
							payload: {
								itemUid: 2,
							},
						},
						() => {
							admissions++;
							return false;
						},
					),
				);
				expect(Exit.isFailure(cancelled)).toBe(true);
				expect(admissions).toBe(1);
				// No identity or RNG was consumed.
				expect(yield* saveFx).toEqual(before);
				yield* execution.closeFx("flush");
				expect(
					writes
						.filter(({ slot }) => slot === "current")
						.map(({ checkpoint }) => checkpoint),
				).toEqual([
					before,
				]);
				expect(execution.readSnapshotFn().fatal).toBeNull();
			}),
	);
});
