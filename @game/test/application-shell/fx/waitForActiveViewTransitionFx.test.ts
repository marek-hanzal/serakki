// @vitest-environment jsdom

import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";

const originalActiveViewTransition = Object.getOwnPropertyDescriptor(
	document,
	"activeViewTransition",
);
const originalRequestAnimationFrame = window.requestAnimationFrame;
const originalStartViewTransition = document.startViewTransition;

beforeEach(() => {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});

afterEach(() => {
	if (originalActiveViewTransition === undefined) {
		Reflect.deleteProperty(document, "activeViewTransition");
	} else {
		Object.defineProperty(document, "activeViewTransition", originalActiveViewTransition);
	}
	window.requestAnimationFrame = originalRequestAnimationFrame;
	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		writable: true,
		value: originalStartViewTransition,
	});
	vi.restoreAllMocks();
});

describe("waitForActiveViewTransition", () => {
	const enableViewTransitions = () => {
		Object.defineProperty(document, "startViewTransition", {
			configurable: true,
			value: vi.fn(),
		});
	};

	it("skips native transition discovery when the route is already hidden", async () => {
		enableViewTransitions();
		Object.defineProperty(document, "activeViewTransition", {
			configurable: true,
			value: null,
		});
		vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
		const requestFrameFn = vi.spyOn(window, "requestAnimationFrame");
		let completed = false;
		const waiting = Effect.runPromise(waitForActiveViewTransitionFx()).then(() => {
			completed = true;
		});
		await vi.waitFor(() => expect(completed).toBe(true));
		expect(requestFrameFn).not.toHaveBeenCalled();
		await waiting;
	});

	it.each([
		false,
		true,
	])(
		"releases hidden route work during discovery or an unfinished transition (%s)",
		async (transitionFound) => {
			enableViewTransitions();
			let finishFn!: () => void;
			const finished = new Promise<void>((resolveFn) => {
				finishFn = resolveFn;
			});
			Object.defineProperty(document, "activeViewTransition", {
				configurable: true,
				value: {
					finished,
				},
			});
			const callbacks: FrameRequestCallback[] = [];
			window.requestAnimationFrame = vi.fn((callback) => {
				callbacks.push(callback);
				return 1;
			});
			const cancelFrameFn = vi.spyOn(window, "cancelAnimationFrame");
			const removeListenerFn = vi.spyOn(document, "removeEventListener");
			let completed = false;
			const waiting = Effect.runPromise(waitForActiveViewTransitionFx()).then(() => {
				completed = true;
			});
			expect(callbacks).toHaveLength(1);
			if (transitionFound) callbacks.shift()?.(0);
			await Promise.resolve();
			expect(completed).toBe(false);
			vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
			document.dispatchEvent(new Event("visibilitychange"));
			await vi.waitFor(() => expect(completed).toBe(true));
			await waiting;
			expect(cancelFrameFn).toHaveBeenCalledTimes(transitionFound ? 0 : 1);
			expect(removeListenerFn).toHaveBeenCalledTimes(1);
			finishFn();
			await Promise.resolve();
			expect(removeListenerFn).toHaveBeenCalledTimes(1);
		},
	);

	it("waits for the native route transition before releasing heavy action work", async () => {
		enableViewTransitions();
		const frameCallbacks: FrameRequestCallback[] = [];
		window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
			frameCallbacks.push(callback);
			return frameCallbacks.length;
		});
		let finishTransition!: () => void;
		const finished = new Promise<void>((resolve) => {
			finishTransition = resolve;
		});
		Object.defineProperty(document, "activeViewTransition", {
			configurable: true,
			value: {
				finished,
			},
		});

		let completed = false;
		const waiting = Effect.runPromise(waitForActiveViewTransitionFx()).then(() => {
			completed = true;
		});
		expect(frameCallbacks).toHaveLength(1);
		frameCallbacks.shift()?.(0);
		await Promise.resolve();
		expect(completed).toBe(false);

		finishTransition();
		await waiting;
		expect(completed).toBe(true);
	});

	it("stops looking after a few frames when no transition is active", async () => {
		enableViewTransitions();
		const frameCallbacks: FrameRequestCallback[] = [];
		window.requestAnimationFrame = vi.fn((callback: FrameRequestCallback) => {
			frameCallbacks.push(callback);
			return frameCallbacks.length;
		});
		Object.defineProperty(document, "activeViewTransition", {
			configurable: true,
			value: null,
		});

		let completed = false;
		const waiting = Effect.runPromise(waitForActiveViewTransitionFx()).then(() => {
			completed = true;
		});
		for (let frame = 0; frame < 3; frame += 1) {
			frameCallbacks.shift()?.(frame);
			await Promise.resolve();
		}
		await waiting;
		expect(completed).toBe(true);
		expect(window.requestAnimationFrame).toHaveBeenCalledTimes(3);
	});
});
