// @vitest-environment jsdom

import { Cause, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { ActionLoadingMinimumDurationMs } from "~/launcher/constant/ActionLoadingMinimumDurationMs";

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const startActionFn = () => {
	const actionFn = vi.fn();
	let completed = false;
	const waiting = Effect.runPromise(runActionRouteFx(Effect.sync(actionFn))).then(() => {
		completed = true;
	});
	return {
		actionFn,
		waiting,
		completedFn: () => completed,
	};
};

it("runs hidden action work without a throttled presentation timer", async () => {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
	const { actionFn, waiting, completedFn } = startActionFn();
	await vi.advanceTimersByTimeAsync(0);
	expect(completedFn()).toBe(true);
	expect(actionFn).toHaveBeenCalledOnce();
	expect(vi.getTimerCount()).toBe(0);
	await waiting;
});

it("cancels the pending action hold when the window becomes hidden", async () => {
	const { actionFn, waiting, completedFn } = startActionFn();
	await vi.advanceTimersByTimeAsync(0);
	expect(actionFn).toHaveBeenCalledOnce();
	expect(completedFn()).toBe(false);
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
	document.dispatchEvent(new Event("visibilitychange"));
	await vi.advanceTimersByTimeAsync(0);
	expect(completedFn()).toBe(true);
	expect(vi.getTimerCount()).toBe(0);
	await waiting;
});

it("keeps a fast action visible for the minimum duration without extending it on visible events", async () => {
	const added = vi.spyOn(document, "addEventListener");
	const removed = vi.spyOn(document, "removeEventListener");
	const { waiting, completedFn } = startActionFn();
	await vi.advanceTimersByTimeAsync(ActionLoadingMinimumDurationMs - 1);
	expect(completedFn()).toBe(false);
	document.dispatchEvent(new Event("visibilitychange"));
	expect(completedFn()).toBe(false);
	await vi.advanceTimersByTimeAsync(1);
	await waiting;
	expect(completedFn()).toBe(true);
	expect(vi.getTimerCount()).toBe(0);
	const listener = added.mock.calls.find(([type]) => type === "visibilitychange")?.[1];
	expect(listener).toBeDefined();
	expect(
		removed.mock.calls.some(
			([type, callback]) => type === "visibilitychange" && callback === listener,
		),
	).toBe(true);
});

it("a brief hidden interval releases the hold even if the document becomes visible in the same turn", async () => {
	const visibility = vi.spyOn(document, "visibilityState", "get");
	const { waiting, completedFn } = startActionFn();
	await vi.advanceTimersByTimeAsync(0);
	visibility.mockReturnValue("hidden");
	document.dispatchEvent(new Event("visibilitychange"));
	visibility.mockReturnValue("visible");
	document.dispatchEvent(new Event("visibilitychange"));
	await vi.advanceTimersByTimeAsync(0);
	expect(completedFn()).toBe(true);
	expect(vi.getTimerCount()).toBe(0);
	await waiting;
});

it("finishing or hiding the presentation hold never completes the still-pending action", async () => {
	let finishFn: (value: string) => void = () => {
		throw new Error("Action not started.");
	};
	let completed = false;
	const waiting = Effect.runPromise(
		runActionRouteFx(
			Effect.promise(
				() =>
					new Promise<string>((resolveFn) => {
						finishFn = resolveFn;
					}),
			),
		),
	).then((result) => {
		completed = true;
		return result;
	});
	await vi.advanceTimersByTimeAsync(ActionLoadingMinimumDurationMs);
	expect(completed).toBe(false);
	expect(vi.getTimerCount()).toBe(0);
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
	document.dispatchEvent(new Event("visibilitychange"));
	await vi.advanceTimersByTimeAsync(0);
	expect(completed).toBe(false);
	finishFn("action result");
	expect(await waiting).toBe("action result");
});

it("action failure retains its exact error and retires the presentation timer and listener", async () => {
	const failure = new Error("Action failed.");
	const removed = vi.spyOn(document, "removeEventListener");
	let rejectFn: (error: Error) => void = () => {
		throw new Error("Action not started.");
	};
	const waiting = Effect.runPromiseExit(
		runActionRouteFx(
			Effect.tryPromise({
				try: () =>
					new Promise<never>((_resolveFn, failFn) => {
						rejectFn = failFn;
					}),
				catch: (error) => error,
			}),
		),
	);
	await vi.advanceTimersByTimeAsync(0);
	rejectFn(failure);
	const exit = await waiting;
	if (!Exit.isFailure(exit)) throw new Error("Action unexpectedly succeeded.");
	expect(Cause.squash(exit.cause)).toBe(failure);
	expect(vi.getTimerCount()).toBe(0);
	expect(removed.mock.calls.some(([type]) => type === "visibilitychange")).toBe(true);
});

it("interrupting the route retires both action work and the presentation hold", async () => {
	const interruptedFn = vi.fn();
	const removed = vi.spyOn(document, "removeEventListener");
	const fiber = Effect.runFork(
		runActionRouteFx(Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interruptedFn)))),
	);
	await vi.advanceTimersByTimeAsync(0);
	fiber.interruptUnsafe();
	const exit = await Effect.runPromise(Fiber.await(fiber));
	expect(Exit.hasInterrupts(exit)).toBe(true);
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(vi.getTimerCount()).toBe(0);
	expect(removed.mock.calls.some(([type]) => type === "visibilitychange")).toBe(true);
	document.dispatchEvent(new Event("visibilitychange"));
	await vi.advanceTimersByTimeAsync(ActionLoadingMinimumDurationMs);
	expect(interruptedFn).toHaveBeenCalledOnce();
});
