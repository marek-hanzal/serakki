import { Cause, Deferred, Effect, Exit, Fiber, Option, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createRouteLeaseFx } from "~/application-shell/fx/createRouteLeaseFx";

it("joins explicit route closure, repeated closure and document retirement before releasing its exact resources", async () => {
	const parent = Scope.makeUnsafe();
	const started = Deferred.makeUnsafe<void>();
	const gate = Deferred.makeUnsafe<void>();
	const releasedFn = vi.fn();
	const lease = await Effect.runPromise(
		createRouteLeaseFx(
			Effect.gen(function* () {
				yield* Effect.addFinalizer(() =>
					Deferred.succeed(started, undefined).pipe(
						Effect.andThen(Deferred.await(gate)),
						Effect.andThen(Effect.sync(releasedFn)),
					),
				);
				return "prepared";
			}),
		).pipe(Scope.provide(parent)),
	);
	const first = Effect.runFork(lease.closeFx);
	await Effect.runPromise(Deferred.await(started));
	const second = Effect.runFork(lease.closeFx);
	const document = Effect.runFork(Scope.close(parent, Exit.void));
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
	expect(second.pollUnsafe()).toBeUndefined();
	expect(document.pollUnsafe()).toBeUndefined();
	Effect.runSync(Deferred.succeed(gate, undefined));
	const firstExit = await Effect.runPromise(Fiber.await(first));
	const secondExit = await Effect.runPromise(Fiber.await(second));
	for (const exit of [
		firstExit,
		secondExit,
	])
		if (Exit.isFailure(exit)) expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
	await Effect.runPromise(Fiber.join(document));
	expect(releasedFn).toHaveBeenCalledOnce();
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
	expect(Cause.findErrorOption(exit.cause)).toEqual(Option.some(preparation));
	expect(exit.cause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect)).toContain(
		cleanup,
	);
	await Effect.runPromise(Scope.close(parent, Exit.void));
	expect(parentReleasedFn).toHaveBeenCalledOnce();
});
