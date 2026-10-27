// @vitest-environment jsdom
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";

afterEach(() => vi.restoreAllMocks());

it.each([
	"visible",
	"hidden",
] as const)("settles a fast %s action without a presentation hold", async (visibility) => {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
	const timeout = vi.spyOn(window, "setTimeout");
	expect(await Effect.runPromise(runActionRouteFx(Effect.succeed("ready")))).toBe("ready");
	expect(timeout).not.toHaveBeenCalled();
});

it("retains the source operation until its actual work settles", async () => {
	const gate = Deferred.makeUnsafe<string>();
	const fiber = Effect.runFork(runActionRouteFx(Deferred.await(gate)));
	await Promise.resolve();
	expect(fiber.pollUnsafe()).toBeUndefined();
	Effect.runSync(Deferred.succeed(gate, "saved"));
	expect(await Effect.runPromise(Fiber.join(fiber))).toBe("saved");
});

it("preserves the exact action failure and interrupts pending work on route cancellation", async () => {
	const failure = new Error("Action failed.");
	const exit = await Effect.runPromiseExit(runActionRouteFx(Effect.fail(failure)));
	if (!Exit.isFailure(exit)) throw new Error("Action unexpectedly succeeded.");
	expect(Cause.squash(exit.cause)).toBe(failure);
	const started = Deferred.makeUnsafe<void>();
	const interruptedFn = vi.fn();
	const fiber = Effect.runFork(
		runActionRouteFx(
			Deferred.succeed(started, undefined).pipe(
				Effect.andThen(Effect.never),
				Effect.onInterrupt(() => Effect.sync(interruptedFn)),
			),
		),
	);
	await Effect.runPromise(Deferred.await(started));
	await Effect.runPromise(Fiber.interrupt(fiber));
	expect(Exit.hasInterrupts(await Effect.runPromise(Fiber.await(fiber)))).toBe(true);
	expect(interruptedFn).toHaveBeenCalledOnce();
});
