// @vitest-environment jsdom

import { Effect, Random } from "effect";
import { act, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useAboutJumpscareMotion } from "~/launcher/ui/useAboutJumpscareMotion";
import { useFallingPortraitMotion } from "~/launcher/ui/useFallingPortraitMotion";

const motion = vi.hoisted(() => ({
	mounted: false,
	opacity: 0,
	startFn: vi.fn<() => Promise<void>>(),
	stopFn: vi.fn(),
}));
vi.mock("motion/react", async () => {
	const { useLayoutEffect } = await import("react");
	const controls = {
		set: (target: { opacity?: number }) => {
			if (!motion.mounted) throw new Error("Motion controls are unmounted");
			if (target.opacity !== undefined) motion.opacity = target.opacity;
		},
		start: () => {
			motion.opacity = 0.9;
			return motion.startFn();
		},
		stop: motion.stopFn,
	};
	return {
		useAnimationControls: () => {
			useLayoutEffect(() => {
				motion.mounted = true;
				return () => {
					motion.mounted = false;
				};
			}, []);
			return controls;
		},
	};
});
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runFork: <A, E>(fx: Effect.Effect<A, E>) =>
			Effect.runFork(
				fx.pipe(
					Effect.provideService(Random.Random, {
						nextDoubleUnsafe: () => 0,
						nextIntUnsafe: () => 0,
					}),
				),
			),
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(Math, "random").mockReturnValue(0);
	motion.startFn.mockReset().mockImplementation(() => new Promise(() => undefined));
	motion.stopFn.mockClear();
	motion.opacity = 0;
});
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const mountFn = async <Input, Output>(useValueFn: (props: Input) => Output, props: Input) => {
	const root = createRoot(document.createElement("div"));
	let value: Output;
	const Probe = (input: { props: Input }) => {
		value = useValueFn(input.props);
		return null;
	};
	const renderFn = (input = props) => act(async () => root.render(<Probe props={input} />));
	cleanups.push(() => act(async () => root.unmount()));
	await renderFn();
	return {
		renderFn,
		readFn: () => value,
		unmountFn: () => act(async () => root.render(null)),
	};
};
const advanceFn = (milliseconds: number) =>
	act(async () => vi.advanceTimersByTimeAsync(milliseconds));
const containerRef: RefObject<HTMLDivElement | null> = {
	current: document.createElement("div"),
};
const firstUrls = [
	"first.avif",
	"second.avif",
];
const nextUrls = [
	"replacement.avif",
];
const fallingProps = {
	active: true,
	containerRef,
	initialDelayMs: 1_000,
	portraitUrls: firstUrls,
};

it("retires falling Motion settlement without scheduling another gap or touching its successor", async () => {
	const oldMotion = Promise.withResolvers<void>();
	motion.startFn.mockReturnValueOnce(oldMotion.promise);
	const f = await mountFn(useFallingPortraitMotion, fallingProps);
	await advanceFn(1_000);
	expect(motion.opacity).toBeGreaterThan(0);
	await f.renderFn({
		...fallingProps,
		portraitUrls: nextUrls,
	});
	expect(motion.opacity).toBe(0);
	expect(f.readFn().appearance.portraitUrl).toBe("replacement.avif");
	const pending = vi.getTimerCount();
	await act(async () => oldMotion.resolve());
	expect(vi.getTimerCount()).toBe(pending);
	await advanceFn(1_000);
	expect(f.readFn().appearance.portraitUrl).toBe("replacement.avif");
	expect(motion.startFn).toHaveBeenCalledTimes(2);
	await f.unmountFn();
	expect(vi.getTimerCount()).toBe(0);
});

it("hides a replaced jumpscare immediately and rejects its late completion before a fresh cycle", async () => {
	const oldMotion = Promise.withResolvers<void>();
	motion.startFn.mockReturnValueOnce(oldMotion.promise);
	const props = {
		active: true,
		containerRef,
		portraitUrls: firstUrls,
	};
	const f = await mountFn(useAboutJumpscareMotion, props);
	await advanceFn(30_000);
	expect(motion.opacity).toBeGreaterThan(0);
	await f.renderFn({
		...props,
		portraitUrls: nextUrls,
	});
	expect(motion.opacity).toBe(0);
	expect(f.readFn().portraitUrl).toBe("replacement.avif");
	const pending = vi.getTimerCount();
	await act(async () => oldMotion.resolve());
	expect(vi.getTimerCount()).toBe(pending);
	await advanceFn(30_000);
	expect(f.readFn().portraitUrl).toBe("replacement.avif");
	await f.renderFn({
		...props,
		active: false,
		portraitUrls: nextUrls,
	});
	expect(motion.opacity).toBe(0);
	expect(vi.getTimerCount()).toBe(0);
});
