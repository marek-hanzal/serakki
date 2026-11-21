// long-file: 386 lines; one finalization regression group: restore, release, reset and close all prove the singleton owner's exact finalization settlement.
import { describe, expect, it, vi } from "vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Option, Result, Scope } from "effect";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { createSessionFixtureFx } from "~test/game-session/fx/createGameSession.test/fixture";

import { createHarness, makeResource, runtimes } from "./GameEngineResourceFx.test/fixture";

describe("GameEngineResourceFx / finalization", () => {
	it("validates restore before disposal and only promotes the accepted pinned save", async () => {
		const calls: string[] = [];
		let selected: string | null = null;
		const discardStarted = Effect.runSync(Deferred.make<void>());
		const discardGate = Effect.runSync(Deferred.make<void>());
		const resource = makeResource({
			packageId: "restore",
			disposeFx: Effect.sync(() => {
				calls.push("save");
			}),
			disposeWithoutSaveFx: Effect.sync(() => {
				calls.push("discard");
			}).pipe(
				Effect.andThen(Deferred.succeed(discardStarted, undefined)),
				Effect.andThen(Deferred.await(discardGate)),
			),
			prepareRestoreFx: (slot) =>
				Effect.suspend(() => {
					const pinned = selected;
					if (pinned === null) return Effect.fail(new Error("invalid save"));
					calls.push(`pin:${slot}:${pinned}`);
					return Effect.succeed(
						Effect.sync(() => {
							calls.push(`promote:${slot}:${pinned}`);
						}),
					);
				}),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const owner = harness.startLease("restore");
		await harness.adopt(await owner.promise);
		const restoreFx = (slot: GameSaveSlotSchema.Type) =>
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					service.restoreFx({
						resource,
						slot,
					}),
				),
			);
		await expect(harness.runtime.runPromise(restoreFx("manual"))).rejects.toThrow(
			"invalid save",
		);
		expect(await harness.current()).toBe(resource);
		expect(calls).toEqual([]);

		selected = "original";
		const accepted = harness.runtime.runPromiseExit(restoreFx("manual"));
		try {
			await Effect.runPromise(Deferred.await(discardStarted));
			selected = "newer";
			for (const slot of [
				"30-min",
				"manual",
			] as const) {
				const conflict = await harness.runtime.runPromise(
					restoreFx(slot).pipe(Effect.flip, Effect.timeout("1 second")),
				);
				expect(conflict).toMatchObject({
					message: "A save restore is already in progress.",
				});
			}

			const close = harness.close(resource);
			Effect.runSync(Deferred.succeed(discardGate, undefined));
			expect(Exit.isSuccess(await accepted)).toBe(true);
			await expect(close).resolves.toEqual({
				type: "saved",
			});
			expect(calls).toEqual([
				"pin:manual:original",
				"discard",
				"pin:30-min:newer",
				"pin:manual:newer",
				"promote:manual:original",
			]);
			expect(await harness.current()).toBeNull();
		} finally {
			Effect.runSync(Deferred.succeed(discardGate, undefined));
			await accepted;
			await owner.close();
		}
	});

	it("settles an accepted restore after its caller departs and keeps a later adoption current", async () => {
		const discardStarted = Effect.runSync(Deferred.make<void>());
		const discardGate = Effect.runSync(Deferred.make<void>());
		const promoted = vi.fn();
		const resource = makeResource({
			packageId: "restore-departure",
			disposeWithoutSaveFx: Deferred.succeed(discardStarted, undefined).pipe(
				Effect.andThen(Deferred.await(discardGate)),
			),
			prepareRestoreFx: () => Effect.succeed(Effect.sync(promoted)),
		});
		const successor = makeResource({
			packageId: "restore-departure",
		});
		const resources = [
			resource,
			successor,
		];
		const harness = createHarness(() => Effect.sync(() => resources.shift() ?? successor));
		const owner = harness.startLease("restore-departure");
		await harness.adopt(await owner.promise);
		const caller = harness.runtime.runFork(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					service.restoreFx({
						resource,
						slot: "manual",
					}),
				),
			),
		);
		try {
			await Effect.runPromise(Deferred.await(discardStarted));
			// Route departure interrupts only the caller; the accepted finalization keeps its owner.
			await Effect.runPromise(Fiber.interrupt(caller));
			const departed = await Effect.runPromise(Fiber.await(caller));
			expect(Exit.isFailure(departed) && Cause.hasInterruptsOnly(departed.cause)).toBe(true);
			expect(promoted).not.toHaveBeenCalled();
			Effect.runSync(Deferred.succeed(discardGate, undefined));
			await vi.waitFor(async () => {
				expect(promoted).toHaveBeenCalledOnce();
				expect(await harness.current()).toBeNull();
			});
			const next = harness.startLease("restore-departure");
			try {
				await harness.adopt(await next.promise);
				expect(await harness.current()).toBe(successor);
				expect(promoted).toHaveBeenCalledOnce();
			} finally {
				await next.close();
			}
		} finally {
			Effect.runSync(Deferred.succeed(discardGate, undefined));
			await owner.close();
		}
	});

	it("joins one exact finalization result without retrying success or failure", async () => {
		const releaseGate = Effect.runSync(Deferred.make<void>());
		const dispose = vi.fn();
		const resource = makeResource({
			packageId: "package:first",
			disposeFx: Effect.sync(dispose).pipe(Effect.andThen(Deferred.await(releaseGate))),
		});
		const clearSave = vi.fn();
		const harness = createHarness(
			() => Effect.succeed(resource),
			() => Effect.sync(clearSave),
		);
		const leaseOwner = harness.startLease("package:first");
		const lease = await leaseOwner.promise;
		await harness.adopt(lease);

		const first = harness.release(resource);
		const second = harness.release(resource);
		await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce());
		await expect(harness.reset(resource)).rejects.toThrow(
			"cannot remove a different or missing singleton resource",
		);
		expect(clearSave).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(releaseGate, undefined));
		await expect(
			Promise.all([
				first,
				second,
			]),
		).resolves.toEqual([
			undefined,
			undefined,
		]);
		expect(dispose).toHaveBeenCalledOnce();
		expect(await harness.current()).toBeNull();
		await leaseOwner.close();

		const failedDispose = vi.fn();
		const failedReleaseGate = Effect.runSync(Deferred.make<void>());
		const releaseFailure = new Error("disk full");
		const failedResource = makeResource({
			packageId: "package:failed",
			disposeFx: Effect.sync(failedDispose).pipe(
				Effect.andThen(Deferred.await(failedReleaseGate)),
				Effect.andThen(Effect.fail(releaseFailure)),
			),
		});
		const createFailedResourceFx = vi.fn(() => Effect.succeed(failedResource));
		const failedHarness = createHarness(createFailedResourceFx);
		const failedOwner = failedHarness.startLease("package:failed");
		await failedHarness.adopt(await failedOwner.promise);
		const failedFirst = failedHarness.release(failedResource);
		const failedClose = failedHarness.close(failedResource);
		await vi.waitFor(() => expect(failedDispose).toHaveBeenCalledOnce());
		Effect.runSync(Deferred.succeed(failedReleaseGate, undefined));
		const firstFailure = await failedFirst.then(
			() => undefined,
			(cause: unknown) => cause,
		);
		const closeResult = await failedClose;
		expect(firstFailure).toBeInstanceOf(CriticalGameLifecycleError);
		expect(closeResult).toEqual({
			type: "finalization-failed",
			cause: firstFailure,
		});
		expect(firstFailure).toMatchObject({
			operation: "game-leave",
			cause: releaseFailure,
		});
		expect(failedDispose).toHaveBeenCalledOnce();
		await expect(failedHarness.current()).rejects.toBe(firstFailure);
		expect(() => failedResource.assertUsableFn()).toThrow(firstFailure);
		await expect(failedHarness.claimForClose()).resolves.toBe(failedResource);
		await expect(failedHarness.release(failedResource)).rejects.toBe(firstFailure);
		await expect(failedHarness.reset(failedResource)).rejects.toBe(firstFailure);
		const failedSamePackage = failedHarness.startLease("package:failed");
		const failedOtherPackage = failedHarness.startLease("package:next");
		await expect(failedSamePackage.promise).rejects.toBe(firstFailure);
		await expect(failedOtherPackage.promise).rejects.toBe(firstFailure);
		await expect(failedHarness.close(failedResource)).resolves.toEqual({
			type: "finalization-failed",
			cause: firstFailure,
		});
		expect(failedDispose).toHaveBeenCalledOnce();
		expect(createFailedResourceFx).toHaveBeenCalledOnce();
		await failedSamePackage.close();
		await failedOtherPackage.close();
		await failedOwner.close();
	});
	it("preserves a real session's mixed final-save Cause inside one canonical fail-stop error", async () => {
		const finalSaveFailure = new Error("final save failed");
		const finalSaveDefect = new Error("final save defect");
		const finalSaveCause = Cause.combine(
			Cause.fail(finalSaveFailure),
			Cause.die(finalSaveDefect),
		);
		const scope = Effect.runSync(Scope.make());
		const { execution } = await Effect.runPromise(
			createSessionFixtureFx({
				persist: true,
				writeSaveFx: () => Effect.failCause(finalSaveCause),
			}).pipe(Scope.provide(scope)),
		);
		const resource = makeResource({
			packageId: "package:mixed-finalization",
			disposeFx: execution.closeFx("flush"),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const owner = harness.startLease("package:mixed-finalization");
		try {
			await harness.adopt(await owner.promise);

			const releaseFailure = await harness.release(resource).then(
				() => undefined,
				(cause: unknown) => cause,
			);
			expect(releaseFailure).toBeInstanceOf(CriticalGameLifecycleError);
			if (!(releaseFailure instanceof CriticalGameLifecycleError))
				throw new Error("Expected critical lifecycle failure.");
			expect(releaseFailure.operation).toBe("game-leave");
			const preservedCause = releaseFailure.cause;
			expect(Cause.isCause(preservedCause)).toBe(true);
			if (Cause.isCause(preservedCause)) {
				expect(preservedCause.reasons).toHaveLength(2);
				const failure = Cause.findErrorOption(preservedCause);
				const defect = Cause.findDefect(preservedCause);
				expect(Option.isSome(failure)).toBe(true);
				if (Option.isSome(failure)) expect(failure.value).toBe(finalSaveFailure);
				expect(Result.isSuccess(defect)).toBe(true);
				if (Result.isSuccess(defect)) expect(defect.success).toBe(finalSaveDefect);
			}
			expect(() => resource.assertUsableFn()).toThrow(releaseFailure);
			await expect(harness.close(resource)).resolves.toEqual({
				type: "finalization-failed",
				cause: releaseFailure,
			});
		} finally {
			await owner.close();
			await Effect.runPromise(execution.closeFx("discard"));
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});
	it("lets native close join an in-flight reset without running final save", async () => {
		const discardStarted = vi.fn();
		const discardGate = Effect.runSync(Deferred.make<void>());
		const discard = vi.fn();
		const finalSave = vi.fn();
		const clearSave = vi.fn();
		const resource = makeResource({
			packageId: "package:reset-close",
			disposeFx: Effect.sync(finalSave),
			disposeWithoutSaveFx: Effect.sync(discardStarted).pipe(
				Effect.andThen(Deferred.await(discardGate)),
				Effect.andThen(Effect.sync(discard)),
			),
		});
		const harness = createHarness(
			() => Effect.succeed(resource),
			() => Effect.sync(clearSave),
		);
		const owner = harness.startLease("package:reset-close");
		await harness.adopt(await owner.promise);

		const reset = harness.reset(resource);
		await vi.waitFor(() => expect(discardStarted).toHaveBeenCalledOnce());
		const close = harness.close(resource);
		Effect.runSync(Deferred.succeed(discardGate, undefined));

		await expect(reset).resolves.toBeUndefined();
		await expect(close).resolves.toEqual({
			type: "saved",
		});
		expect(discard).toHaveBeenCalledOnce();
		expect(clearSave).toHaveBeenCalledOnce();
		expect(finalSave).not.toHaveBeenCalled();
		expect(await harness.current()).toBeNull();
		await owner.close();
	});
	it("closes one exact resource idempotently after its successful final save", async () => {
		const dispose = vi.fn();
		const resource = makeResource({
			packageId: "package:close",
			disposeFx: Effect.sync(dispose),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const owner = harness.startLease("package:close");
		await harness.adopt(await owner.promise);

		await expect(harness.close(resource)).resolves.toEqual({
			type: "saved",
		});
		await expect(harness.close(resource)).resolves.toEqual({
			type: "saved",
		});
		expect(dispose).toHaveBeenCalledOnce();
		expect(await harness.current()).toBeNull();
		await owner.close();
	});
	it("settles a close defect and keeps runtime shutdown best-effort", async () => {
		const disposeDefect = new Error("dispose getter defect");
		const resource = makeResource({
			packageId: "package:close-defect",
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const owner = harness.startLease("package:close-defect");
		await harness.adopt(await owner.promise);
		Object.defineProperty(resource.game, "disposeFx", {
			configurable: true,
			get: () => {
				throw disposeDefect;
			},
		});

		const closeResult = await harness.close(resource);
		expect(closeResult.type).toBe("finalization-failed");
		if (closeResult.type === "finalization-failed") {
			expect(closeResult.cause).toBeInstanceOf(CriticalGameLifecycleError);
			expect(closeResult.cause).toMatchObject({
				operation: "game-leave",
			});
			if (!(closeResult.cause instanceof CriticalGameLifecycleError))
				throw new Error("Expected critical lifecycle failure.");
			const criticalCause = closeResult.cause.cause;
			expect(Cause.isCause(criticalCause)).toBe(true);
			if (Cause.isCause(criticalCause)) {
				expect(Cause.squash(criticalCause)).toBe(disposeDefect);
			}
			expect(() => resource.assertUsableFn()).toThrow(closeResult.cause);
		}
		await expect(harness.runtime.dispose()).resolves.toBeUndefined();
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
		await owner.close();
	});
});
