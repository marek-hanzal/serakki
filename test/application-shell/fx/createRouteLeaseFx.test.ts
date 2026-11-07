import { Cause, Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createRouteLeaseFx } from "~/application-shell/fx/createRouteLeaseFx";

it("joins explicit-first and parent-first retirement with the same exact resource settlement", async () => {
	for (const [parentFirst, fails] of [
		[
			false,
			false,
		],
		[
			false,
			true,
		],
		[
			true,
			false,
		],
		[
			true,
			true,
		],
	]) {
		const parent = Scope.makeUnsafe();
		const started = Deferred.makeUnsafe<void>();
		const gate = Deferred.makeUnsafe<void>();
		const releasedFn = vi.fn();
		const defect = new Error("Route release failed");
		const cause = Cause.combine(Cause.interrupt(123), Cause.die(defect));
		const lease = await Effect.runPromise(
			createRouteLeaseFx(
				Effect.gen(function* () {
					yield* Effect.addFinalizer(() =>
						Deferred.succeed(started, undefined).pipe(
							Effect.andThen(Deferred.await(gate)),
							Effect.andThen(Effect.sync(releasedFn)),
							Effect.andThen(fails ? Effect.failCause(cause) : Effect.void),
						),
					);
					return "prepared";
				}),
			).pipe(Scope.provide(parent)),
		);
		const documentFx = Scope.close(parent, Exit.void);
		const first = Effect.runFork(parentFirst ? documentFx : lease.closeFx);
		await Effect.runPromise(Deferred.await(started));
		const second = Effect.runFork(lease.closeFx);
		const third = Effect.runFork(parentFirst ? lease.closeFx : documentFx);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
		expect(first.pollUnsafe()).toBeUndefined();
		expect(second.pollUnsafe()).toBeUndefined();
		expect(third.pollUnsafe()).toBeUndefined();
		expect(releasedFn).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(gate, undefined));
		for (const exit of [
			await Effect.runPromise(Fiber.await(first)),
			await Effect.runPromise(Fiber.await(second)),
			await Effect.runPromise(Fiber.await(third)),
			await Effect.runPromiseExit(lease.closeFx),
		]) {
			if (fails) {
				expect(Exit.isFailure(exit)).toBe(true);
				if (Exit.isFailure(exit)) {
					expect(exit.cause.reasons).toHaveLength(2);
					expect(
						exit.cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect),
					).toEqual([
						defect,
					]);
					expect(
						exit.cause.reasons
							.filter(Cause.isInterruptReason)
							.map((reason) => reason.fiberId),
					).toEqual([
						123,
					]);
				}
			} else expect(Exit.isSuccess(exit)).toBe(true);
		}
		expect(releasedFn).toHaveBeenCalledOnce();
	}
});

it("releases abandoned preparation on abort, but retains a mounted lease through its development remount", async () => {
	const parent = Scope.makeUnsafe();
	const releasedFn = vi.fn();
	const prepareFx = Effect.gen(function* () {
		yield* Effect.addFinalizer(() => Effect.sync(releasedFn));
		return "letter";
	});
	const abandoned = new AbortController();
	await Effect.runPromise(
		createRouteLeaseFx(prepareFx, abandoned.signal).pipe(Scope.provide(parent)),
	);
	abandoned.abort();
	await vi.waitFor(() => expect(releasedFn).toHaveBeenCalledOnce());
	const mounted = new AbortController();
	const lease = await Effect.runPromise(
		createRouteLeaseFx(prepareFx, mounted.signal).pipe(Scope.provide(parent)),
	);
	const releaseFirst = Effect.runSync(lease.retainFx);
	const releaseFiber = Effect.runFork(releaseFirst);
	const releaseSecond = Effect.runSync(lease.retainFx);
	mounted.abort();
	await Effect.runPromise(Fiber.join(releaseFiber));
	expect(releasedFn).toHaveBeenCalledOnce();
	await Effect.runPromise(releaseSecond);
	expect(releasedFn).toHaveBeenCalledTimes(2);
	await Effect.runPromise(Scope.close(parent, Exit.void));
});

it("closes provisional resources on preparation interruption and preserves both preparation and cleanup failures", async () => {
	const parent = Scope.makeUnsafe();
	const parentReleasedFn = vi.fn();
	Effect.runSync(Scope.addFinalizer(parent, Effect.sync(parentReleasedFn)));
	const started = Deferred.makeUnsafe<void>();
	const releasedFn = vi.fn();
	const fiber = Effect.runFork(
		createRouteLeaseFx(
			Effect.gen(function* () {
				yield* Effect.addFinalizer(() => Effect.sync(releasedFn));
				yield* Deferred.succeed(started, undefined);
				return yield* Effect.never;
			}),
		).pipe(Scope.provide(parent)),
	);
	await Effect.runPromise(Deferred.await(started));
	await Effect.runPromise(Fiber.interrupt(fiber));
	expect(releasedFn).toHaveBeenCalledOnce();
	expect(parentReleasedFn).not.toHaveBeenCalled();
	const preparation = new Error("Package failed");
	const cleanup = new Error("Package release failed");
	const exit = await Effect.runPromiseExit(
		createRouteLeaseFx(
			Effect.gen(function* () {
				yield* Effect.addFinalizer(() => Effect.die(cleanup));
				return yield* Effect.fail(preparation);
			}),
		).pipe(Scope.provide(parent)),
	);
	if (Exit.isSuccess(exit)) throw new Error("Expected preparation failure.");
	expect(Cause.hasFails(exit.cause)).toBe(false);
	const defects = exit.cause.reasons.filter(Cause.isDieReason);
	expect(defects).toHaveLength(2);
	expect(defects[0]?.defect).toBe(preparation);
	expect(defects[1]?.defect).toBe(cleanup);
	await Effect.runPromise(Scope.close(parent, Exit.void));
	expect(parentReleasedFn).toHaveBeenCalledOnce();
});
