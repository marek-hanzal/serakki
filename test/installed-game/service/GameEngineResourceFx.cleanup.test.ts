import { describe, expect, it, vi } from "vitest";
import { Cause, Deferred, Effect, Exit, Option } from "effect";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";

import { createHarness, makeResource, runtimes } from "./GameEngineResourceFx.test/fixture";

describe("GameEngineResourceFx / provisional cleanup", () => {
	it("keeps failed bootstrap cleanup critical when its last lease cancels acquisition", async () => {
		const cleanupFailure = new Error("interrupted bootstrap cleanup failed");
		const resource = makeResource({
			packageId: "package:cancelled",
			disposeWithoutSaveFx: Effect.fail(cleanupFailure),
		});
		const adoptionStarted = Effect.runSync(Deferred.make<void>());
		const createResourceFx = vi.fn(
			(
				packageId: string,
				recordCleanupExitFx: acquireGameEngineResourceFx.RecordCleanupExitFx,
			) =>
				acquireGameEngineResourceFx({
					packageId,
					recordCleanupExitFx,
					createGameFx: () => Effect.succeed(resource.game),
					rememberPackageFx: () =>
						Deferred.succeed(adoptionStarted, undefined).pipe(
							Effect.andThen(Effect.never),
						),
				}),
		);
		const harness = createHarness(createResourceFx);
		const first = harness.startLease("package:cancelled");
		void first.promise.catch(() => undefined);
		await Effect.runPromise(Deferred.await(adoptionStarted));
		await first.close();

		const failure = await harness.current().then(
			() => undefined,
			(cause: unknown) => cause,
		);
		expect(failure).toBeInstanceOf(CriticalGameLifecycleError);
		const successor = harness.startLease("package:next");
		await expect(successor.promise).rejects.toBe(failure);
		expect(createResourceFx).toHaveBeenCalledOnce();
		await successor.close();
		await expect(harness.runtime.dispose()).rejects.toBe(cleanupFailure);
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
	});
	it("canonicalizes a provisional cleanup defect and blocks every successor", async () => {
		const cleanupDefect = new Error("provisional cleanup defect");
		const firstResource = makeResource({
			packageId: "package:first",
			disposeWithoutSaveFx: Effect.die(cleanupDefect),
		});
		const createResourceFx = vi.fn(() => Effect.succeed(firstResource));
		const harness = createHarness(createResourceFx);
		const first = harness.startLease("package:first");
		await first.promise;

		await first.close();
		const second = harness.startLease("package:second");
		const successorFailure = await second.promise.then(
			() => undefined,
			(cause: unknown) => cause,
		);
		const currentFailure = await harness.current().then(
			() => undefined,
			(cause: unknown) => cause,
		);
		expect(successorFailure).toBeInstanceOf(CriticalGameLifecycleError);
		if (!(successorFailure instanceof CriticalGameLifecycleError))
			throw new Error("Expected critical lifecycle failure.");
		expect(currentFailure).toBe(successorFailure);
		expect(successorFailure).toMatchObject({
			operation: "engine-ownership",
		});
		expect(() => firstResource.assertUsableFn()).toThrow(successorFailure);
		expect(createResourceFx).toHaveBeenCalledOnce();
		await expect(harness.runtime.dispose()).rejects.toBe(cleanupDefect);
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
	});
	it("preserves a mixed provisional cleanup Cause inside the sticky critical failure", async () => {
		const cleanupFailure = new Error("provisional cleanup failure");
		const cleanupDefect = new Error("provisional cleanup defect");
		const cleanupCause = Cause.combine(Cause.fail(cleanupFailure), Cause.die(cleanupDefect));
		const resource = makeResource({
			packageId: "package:mixed-cleanup",
			disposeWithoutSaveFx: Effect.failCause(cleanupCause),
		});
		const harness = createHarness(() => Effect.succeed(resource));
		const owner = harness.startLease("package:mixed-cleanup");
		await owner.promise;

		await owner.close();
		const successor = harness.startLease("package:successor");
		const successorFailure = await successor.promise.then(
			() => undefined,
			(cause: unknown) => cause,
		);
		expect(successorFailure).toBeInstanceOf(CriticalGameLifecycleError);
		if (!(successorFailure instanceof CriticalGameLifecycleError))
			throw new Error("Expected critical lifecycle failure.");
		expect(successorFailure.operation).toBe("engine-ownership");
		const preservedCause = successorFailure.cause;
		expect(Cause.isCause(preservedCause)).toBe(true);
		if (Cause.isCause(preservedCause)) {
			expect(Cause.hasDies(preservedCause)).toBe(true);
			expect(Cause.findErrorOption(preservedCause)).toEqual(Option.some(cleanupFailure));
		}
		expect(() => resource.assertUsableFn()).toThrow(successorFailure);
		const closed = await Effect.runPromiseExit(harness.runtime.disposeEffect);
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
		expect(Exit.isFailure(closed)).toBe(true);
		if (Exit.isFailure(closed)) {
			const cleanup = Cause.squash(closed.cause);
			expect(Cause.isCause(cleanup)).toBe(true);
			if (Cause.isCause(cleanup)) {
				expect(cleanup.reasons.filter(Cause.isFailReason)[0]?.error).toBe(cleanupFailure);
				expect(cleanup.reasons.filter(Cause.isDieReason)[0]?.defect).toBe(cleanupDefect);
			}
		}
	});
	it("preserves a mismatched resource's mixed cleanup Cause as the ownership failure", async () => {
		const cleanupFailure = new Error("mismatch cleanup failure");
		const cleanupDefect = new Error("mismatch cleanup defect");
		const cleanupCause = Cause.combine(Cause.fail(cleanupFailure), Cause.die(cleanupDefect));
		const wrongResource = makeResource({
			packageId: "package:wrong",
			disposeWithoutSaveFx: Effect.failCause(cleanupCause),
		});
		const createResourceFx = vi.fn(() => Effect.succeed(wrongResource));
		const harness = createHarness(createResourceFx);
		const mismatch = harness.startLease("package:expected");
		const mismatchFailure = await mismatch.promise.then(
			() => undefined,
			(cause: unknown) => cause,
		);

		expect(mismatchFailure).toBeInstanceOf(CriticalGameLifecycleError);
		if (!(mismatchFailure instanceof CriticalGameLifecycleError))
			throw new Error("Expected critical lifecycle failure.");
		expect(mismatchFailure.operation).toBe("engine-ownership");
		const preservedCause = mismatchFailure.cause;
		expect(Cause.isCause(preservedCause)).toBe(true);
		if (Cause.isCause(preservedCause)) {
			expect(Cause.hasDies(preservedCause)).toBe(true);
			expect(Cause.findErrorOption(preservedCause)).toEqual(Option.some(cleanupFailure));
		}
		const blocked = harness.startLease("package:next");
		await expect(blocked.promise).rejects.toBe(mismatchFailure);
		expect(createResourceFx).toHaveBeenCalledOnce();
		await mismatch.close();
		await blocked.close();
		const closed = await Effect.runPromiseExit(harness.runtime.disposeEffect);
		runtimes.splice(runtimes.indexOf(harness.runtime), 1);
		expect(Exit.isFailure(closed)).toBe(true);
	});
});
