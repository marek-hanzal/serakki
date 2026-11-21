import { describe, expect, it, vi } from "vitest";
import { Cause, Deferred, Effect, Exit, Fiber, Option, Result, Scope } from "effect";
import type { GameSaveSlotSchema } from "~/game-persistence/schema/GameSaveSlotSchema";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { createSessionFixtureFx } from "~test/engine-worker/support/createSessionFixtureFx";

import { createHarness, makeResource, runtimes } from "./GameEngineResourceFx.test/fixture";

describe("GameEngineResourceFx / finalization", () => {
	it("validates restore before disposal and only promotes the accepted pinned save", async () => {
		const calls: string[] = [];
		let selected: string | null = null;
		const resource = makeResource({
			packageId: "restore",
			disposeFx: Effect.sync(() => {
				calls.push("save");
			}),
			disposeWithoutSaveFx: Effect.sync(() => {
				calls.push("discard");
			}),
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
		await harness.open("restore");
		const restore = (slot: GameSaveSlotSchema.Type) =>
			harness.runtime.runPromise(
				harness.service.restoreFx({
					resource,
					slot,
				}),
			);
		await expect(restore("manual")).rejects.toThrow("invalid save");
		expect(harness.current()).toEqual({
			_tag: "Active",
			resource,
		});
		expect(calls).toEqual([]);

		selected = "original";
		const accepted = restore("manual");
		const stale = restore("30-min");
		await expect(accepted).resolves.toBeUndefined();
		await expect(stale).rejects.toThrow("exact active Game");
		await expect(harness.close()).resolves.toEqual({
			type: "none",
		});
		expect(calls).toEqual([
			"pin:manual:original",
			"discard",
			"promote:manual:original",
		]);
		expect(harness.current()._tag).toBe("Closed");
	});

	it("settles an accepted restore after its caller departs and opens the restored successor", async () => {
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
		await harness.open("restore-departure");
		const caller = harness.runtime.runFork(
			harness.service.restoreFx({
				resource,
				slot: "manual",
			}),
		);
		await Effect.runPromise(Deferred.await(discardStarted));
		// Route departure interrupts only the caller; the admitted restore keeps its owner.
		await Effect.runPromise(Fiber.interrupt(caller));
		const departed = await Effect.runPromise(Fiber.await(caller));
		expect(Exit.isFailure(departed) && Cause.hasInterruptsOnly(departed.cause)).toBe(true);
		const next = harness.open("restore-departure");
		expect(promoted).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(discardGate, undefined));
		await expect(next).resolves.toBe(successor);
		expect(promoted).toHaveBeenCalledOnce();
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
		try {
			await harness.open("package:mixed-finalization");
			const releaseFailure = await harness.release(resource).catch((cause: unknown) => cause);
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
				expect(Option.isSome(failure) && failure.value).toBe(finalSaveFailure);
				expect(Result.isSuccess(defect) && defect.success).toBe(finalSaveDefect);
			}
			expect(() => resource.assertUsableFn()).toThrow(releaseFailure);
			expect(harness.current()).toMatchObject({
				_tag: "Broken",
				error: releaseFailure,
				frozen: resource,
			});
			await expect(harness.close()).resolves.toEqual({
				type: "finalization-failed",
				cause: releaseFailure,
			});
		} finally {
			await Effect.runPromise(execution.closeFx("discard"));
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	});

	it("closes after an in-flight reset without running final save", async () => {
		const discardStarted = vi.fn();
		const discardGate = Effect.runSync(Deferred.make<void>());
		const finalSave = vi.fn();
		const clearSave = vi.fn();
		const resource = makeResource({
			packageId: "package:reset-close",
			disposeFx: Effect.sync(finalSave),
			disposeWithoutSaveFx: Effect.sync(discardStarted).pipe(
				Effect.andThen(Deferred.await(discardGate)),
			),
		});
		const harness = createHarness(
			() => Effect.succeed(resource),
			() => Effect.sync(clearSave),
		);
		await harness.open("package:reset-close");

		const reset = harness.reset(resource);
		await vi.waitFor(() => expect(discardStarted).toHaveBeenCalledOnce());
		const close = harness.close();
		Effect.runSync(Deferred.succeed(discardGate, undefined));

		await expect(reset).resolves.toBeUndefined();
		// The admitted reset ended the Game; native close still presents its exit frame.
		await expect(close).resolves.toEqual({
			type: "ended",
		});
		expect(clearSave).toHaveBeenCalledOnce();
		expect(finalSave).not.toHaveBeenCalled();
		expect(harness.current()._tag).toBe("Closed");
	});

	it("closes idempotently after its successful final save", async () => {
		const dispose = vi.fn();
		const resource = makeResource({
			packageId: "package:close",
			disposeFx: Effect.sync(dispose),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		await harness.open("package:close");

		const first = harness.close();
		const second = harness.close();
		await expect(first).resolves.toEqual({
			type: "saved",
		});
		expect(await second).toBe(await first);
		await expect(harness.close()).resolves.toBe(await first);
		expect(dispose).toHaveBeenCalledOnce();
		expect(harness.current()._tag).toBe("Closed");
	});

	it("settles a close defect and keeps runtime shutdown best-effort", async () => {
		const disposeDefect = new Error("dispose getter defect");
		const resource = makeResource({
			packageId: "package:close-defect",
		});
		const harness = createHarness(() => Effect.succeed(resource));
		await harness.open("package:close-defect");
		Object.defineProperty(resource.game, "disposeFx", {
			configurable: true,
			get: () => {
				throw disposeDefect;
			},
		});

		const closeResult = await harness.close();
		expect(closeResult.type).toBe("finalization-failed");
		if (closeResult.type !== "finalization-failed") throw new Error("Expected failure.");
		expect(closeResult.cause).toBeInstanceOf(CriticalGameLifecycleError);
		expect(closeResult.cause).toMatchObject({
			operation: "game-leave",
		});
		if (!(closeResult.cause instanceof CriticalGameLifecycleError))
			throw new Error("Expected critical lifecycle failure.");
		const criticalCause = closeResult.cause.cause;
		expect(Cause.isCause(criticalCause) && Cause.squash(criticalCause)).toBe(disposeDefect);
		expect(() => resource.assertUsableFn()).toThrow(closeResult.cause);
		await expect(harness.runtime.dispose()).resolves.toBeUndefined();
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
	});
});
