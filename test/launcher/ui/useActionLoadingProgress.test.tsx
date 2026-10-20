// @vitest-environment jsdom

import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useActionLoadingProgress } from "~/launcher/ui/useActionLoadingProgress";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
beforeEach(() => vi.useFakeTimers());
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.useRealTimers();
});

const mountProgress = async (props: useActionLoadingProgress.Props) => {
	const root = createRoot(document.createElement("div"));
	let value = 0;
	const commits: number[] = [];
	const Probe = (input: useActionLoadingProgress.Props) => {
		const progress = useActionLoadingProgress(input);
		value = progress;
		useLayoutEffect(() => {
			commits.push(progress);
		});
		return null;
	};
	const renderFn = (next = props) => act(async () => root.render(<Probe {...next} />));
	cleanups.push(() => act(async () => root.unmount()));
	await renderFn();
	return {
		commits,
		readFn: () => value,
		renderFn,
		unmountFn: () => act(async () => root.render(null)),
	};
};
const advanceFn = (milliseconds: number) =>
	act(async () => vi.advanceTimersByTimeAsync(milliseconds));

it("commits authoritative completion immediately and never lets visual timers finish the operation", async () => {
	const progress = await mountProgress({
		durationMs: 1_000,
	});
	await advanceFn(400);
	expect(progress.readFn()).toBeGreaterThan(0);
	expect(progress.readFn()).toBeLessThan(100);
	const previousCommits = progress.commits.length;
	await progress.renderFn({
		completed: true,
		durationMs: 1_000,
	});
	expect(progress.commits.slice(previousCommits).every((value) => value === 100)).toBe(true);
	expect(progress.readFn()).toBe(100);
	expect(vi.getTimerCount()).toBe(0);
	await advanceFn(5_000);
	expect(progress.readFn()).toBe(100);

	await progress.renderFn({
		completed: false,
		durationMs: 1_000,
	});
	await advanceFn(5_000);
	expect(progress.readFn()).toBeLessThan(100);
});

it("retires the old curve on duration change and releases timers on unmount before a fresh presentation", async () => {
	const props = {
		durationMs: 1_000,
	};
	const progress = await mountProgress(props);
	const initial = progress.readFn();
	await advanceFn(500);
	expect(progress.readFn()).toBeGreaterThan(initial);
	await progress.renderFn({
		durationMs: 2_000,
	});
	expect(progress.readFn()).toBe(initial);
	// An old-curve stage would run here; the replacement's first stage is not due yet.
	await advanceFn(100);
	expect(progress.readFn()).toBe(initial);
	await advanceFn(70);
	expect(progress.readFn()).toBeGreaterThan(initial);
	await progress.unmountFn();
	expect(vi.getTimerCount()).toBe(0);
	await advanceFn(5_000);
	await progress.renderFn(props);
	expect(progress.readFn()).toBe(initial);
});
