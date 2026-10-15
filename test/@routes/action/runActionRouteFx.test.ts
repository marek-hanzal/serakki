// @vitest-environment jsdom

import { Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runActionRouteFx } from "~/@routes/desktop/action/-runActionRouteFx";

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

it("preserves the readable visible action hold after work completes", async () => {
	const { actionFn, waiting, completedFn } = startActionFn();
	await vi.advanceTimersByTimeAsync(2499);
	expect(actionFn).toHaveBeenCalledOnce();
	expect(completedFn()).toBe(false);
	await vi.advanceTimersByTimeAsync(1);
	await waiting;
	expect(completedFn()).toBe(true);
});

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
