import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";

describe("createGameSessionFx / final save lifecycle", () => {
	it("preserves mixed final-save failures and their original payload identities", async () => {
		const failure = new Error("final save failed");
		const defect = new Error("final save defect");
		const cause = Cause.combine(Cause.fail(failure), Cause.die(defect));
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
			save: {
				intervalMs: 60_000,
				writeFx: () => Effect.failCause(cause),
			},
		});

		try {
			const exit = await Effect.runPromiseExit(session.disposeFx);

			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(exit.cause).toBe(cause);
				expect(exit.cause.reasons).toHaveLength(2);
				expect(exit.cause.reasons[0]).toMatchObject({
					_tag: "Fail",
					error: failure,
				});
				expect(exit.cause.reasons[1]).toMatchObject({
					_tag: "Die",
					defect,
				});
				expect(exit.cause.reasons[0]).toBe(cause.reasons[0]);
				expect(exit.cause.reasons[1]).toBe(cause.reasons[1]);
			}
			await expect(Effect.runPromise(session.runFx(Effect.void))).rejects.toMatchObject({
				_tag: "GameSessionNotRunningError",
				state: "frozen",
			});
		} finally {
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	});
	it("joins an admitted save before interrupted flush returns", async () => {
		const entered = Effect.runSync(Deferred.make<void>());
		const release = Effect.runSync(Deferred.make<void>());
		let writes = 0;
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
			save: {
				intervalMs: 60_000,
				writeFx: () =>
					Deferred.succeed(entered, undefined).pipe(
						Effect.andThen(Deferred.await(release)),
						Effect.andThen(
							Effect.sync(() => {
								writes += 1;
							}),
						),
					),
			},
		});
		const flushing = Effect.runFork(session.flushSaveFx);
		await Effect.runPromise(Deferred.await(entered));
		const cancelling = Effect.runFork(Fiber.interrupt(flushing));

		try {
			expect(flushing.pollUnsafe()).toBeUndefined();
			expect(cancelling.pollUnsafe()).toBeUndefined();
			expect(writes).toBe(0);
			Effect.runSync(Deferred.succeed(release, undefined));
			await Effect.runPromise(Fiber.join(cancelling));
			const exit = await Effect.runPromise(Fiber.await(flushing));

			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			expect(writes).toBe(1);
			await Effect.runPromise(session.flushSaveFx);
			expect(writes).toBe(1);
		} finally {
			Effect.runSync(Deferred.succeed(release, undefined));
			await Effect.runPromise(Fiber.join(cancelling));
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	});
	it("keeps a failed final save retryable until the same runtime is persisted", async () => {
		const failure = new Error("save target unavailable");
		let writes = 0;
		const savedItemIds: string[][] = [];
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
			save: {
				intervalMs: 60_000,
				writeFx: (state) =>
					Effect.suspend(() => {
						writes += 1;
						savedItemIds.push(state.items.map(({ id }) => id));
						return writes === 1 ? Effect.fail(failure) : Effect.void;
					}),
			},
		});
		await Effect.runPromise(
			session.runFx(
				spawnItemFx({
					id: "runtime:retry-final-save",
					itemUid: "water",
					location: {
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
			),
		);

		await expect(Effect.runPromise(session.disposeFx)).rejects.toThrow(
			"save target unavailable",
		);
		await expect(
			Effect.runPromise(
				session.runFx(
					spawnItemFx({
						id: "runtime:must-not-change-after-shutdown",
						itemUid: "water",
						location: {
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 1,
								y: 0,
							},
						},
					}),
				),
			),
		).rejects.toThrow("Game session is shutting down.");
		await expect(Effect.runPromise(session.disposeFx)).resolves.toBeUndefined();
		expect(writes).toBe(2);
		expect(savedItemIds).toEqual([
			[
				"runtime:retry-final-save",
			],
			[
				"runtime:retry-final-save",
			],
		]);
	});
	it("permits explicit discard cleanup after a failed final save", async () => {
		const failure = new Error("save target unavailable");
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
			save: {
				intervalMs: 60_000,
				writeFx: () => Effect.fail(failure),
			},
		});

		await expect(Effect.runPromise(session.disposeFx)).rejects.toThrow(
			"save target unavailable",
		);
		await expect(Effect.runPromise(session.disposeWithoutSaveFx)).resolves.toBeUndefined();
		await expect(Effect.runPromise(session.disposeWithoutSaveFx)).resolves.toBeUndefined();
	});
});
