import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createAnimationDriverFx } from "~/tile-rendering/fx/createAnimationDriverFx";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

const motionState = vi.hoisted(() => ({
	springs: Array<{
		readonly destroy: ReturnType<typeof vi.fn>;
	}>(),
	targets: Array<unknown>(),
	tweens: Array<{
		readonly onComplete: () => void;
		readonly stop: ReturnType<typeof vi.fn>;
	}>(),
}));

vi.mock("motion", () => {
	const createValue = (initialValue: number) => {
		let currentValue = initialValue;
		return {
			destroy: vi.fn(),
			get: () => currentValue,
			jump: vi.fn((value: number) => {
				currentValue = value;
			}),
			on: vi.fn(() => vi.fn()),
			set: vi.fn((value: number) => {
				currentValue = value;
			}),
		};
	};
	return {
		animate: (
			_from: number,
			_to: number,
			options: {
				readonly onComplete: () => void;
			},
		) => {
			const tween = {
				onComplete: options.onComplete,
				stop: vi.fn(),
			};
			motionState.tweens.push(tween);
			return {
				stop: tween.stop,
			};
		},
		motionValue: (initialValue: number) => {
			const value = createValue(initialValue);
			motionState.targets.push(value);
			return value;
		},
		springValue: (target: ReturnType<typeof createValue>) => {
			const value = createValue(target.get());
			motionState.springs.push(value);
			return value;
		},
	};
});

afterEach(() => {
	vi.unstubAllGlobals();
});

it("cancels completion while its final frame is pending, closes every resource and creates nothing after close", () => {
	const frameCallbacks = new Map<number, FrameRequestCallback>();
	let nextFrameId = 0;
	vi.stubGlobal("requestAnimationFrame", (callbackFn: FrameRequestCallback) => {
		nextFrameId += 1;
		frameCallbacks.set(nextFrameId, callbackFn);
		return nextFrameId;
	});
	vi.stubGlobal("cancelAnimationFrame", (frameId: number) => {
		frameCallbacks.delete(frameId);
	});
	const driver = Effect.runSync(
		createAnimationDriverFx().pipe(
			Effect.provideService(DemandFrameLoop, {
				prepareFx: Effect.void,
				flushFx: Effect.void,
				invalidateFx: Effect.void,
				reportCriticalFailureFn: vi.fn(),
				addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
				scheduleFx: () => Effect.succeed(() => {}),
				scheduleAfterRenderFx: () => Effect.succeed(() => {}),
				closeFx: Effect.void,
			} satisfies DemandFrameLoop),
		),
	);
	const startTweenFx = (onCompleteFn?: () => void) =>
		driver.startTweenFx({
			durationMs: 300,
			from: 0,
			onCompleteFn,
			onUpdateFn: vi.fn(),
			to: 1,
		});
	const createSpringFx = driver.createSpringFx({
		initialValue: 0,
		onUpdateFn: vi.fn(),
		options: {
			damping: 30,
			mass: 1,
			restDelta: 0.1,
			restSpeed: 0.1,
			stiffness: 300,
		},
	});

	// A stop in the completing state retires the pending final frame and its completion.
	const onComplete = vi.fn();
	const completing = Effect.runSync(startTweenFx(onComplete));
	motionState.tweens[0]?.onComplete();
	expect(frameCallbacks.size).toBe(1);
	Effect.runSync(completing.stopFx);
	expect(frameCallbacks.size).toBe(0);
	expect(onComplete).not.toHaveBeenCalled();
	expect(motionState.tweens[0]?.stop).not.toHaveBeenCalled();

	Effect.runSync(startTweenFx());
	Effect.runSync(createSpringFx);
	Effect.runSync(driver.closeFx);
	expect(motionState.tweens[1]?.stop).toHaveBeenCalledOnce();
	expect(motionState.springs[0]?.destroy).toHaveBeenCalledOnce();
	const resourceCounts = {
		springs: motionState.springs.length,
		targets: motionState.targets.length,
		tweens: motionState.tweens.length,
	};
	Effect.runSync(startTweenFx());
	Effect.runSync(createSpringFx);
	expect({
		springs: motionState.springs.length,
		targets: motionState.targets.length,
		tweens: motionState.tweens.length,
	}).toEqual(resourceCounts);
});
