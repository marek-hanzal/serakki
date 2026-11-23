import { Clock, Effect } from "effect";
import { afterEach, vi } from "vitest";

import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { createBoardCameraFx } from "~/game-scene/fx/createBoardCameraFx";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import { readCanvasPointFx } from "~/tile-rendering/fx/readCanvasPointFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";

const cleanup: Array<() => void> = [];
afterEach(() => {
	for (const closeFn of cleanup.splice(0)) closeFn();
});

export const keyFn = (type: "keydown" | "keyup", key: string, options: KeyboardEventInit = {}) => {
	const event = new KeyboardEvent(type, {
		key,
		bubbles: true,
		cancelable: true,
		...options,
	});
	window.dispatchEvent(event);
	return event;
};

export const mountFn = (
	surfaces: readonly [
		SurfaceLayout,
		...SurfaceLayout[],
	],
) => {
	const canvas = document.createElement("canvas");
	const host = document.createElement("div");
	host.dataset.ui = "BoardSurface";
	host.append(canvas);
	document.body.append(host);
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
	let captured: number | null = null;
	canvas.setPointerCapture = (id) => {
		captured = id;
	};
	canvas.hasPointerCapture = (id) => captured === id;
	canvas.releasePointerCapture = () => {
		captured = null;
	};
	vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 40, 1000, 800));
	const stage = {
		x: 0,
		y: 0,
		scale: 1,
	};
	const unprojectFn = ({ x, y }: { x: number; y: number }) => ({
		x: (x - stage.x) / stage.scale,
		y: (y - stage.y) / stage.scale,
	});
	const cancelFn = vi.fn();
	const refreshPointerFn = vi.fn();
	const screen = {
		width: 1000,
		height: 800,
	};
	let resizeFn = () => {};
	const frameTime = 0;
	const scheduledFrames = new Set<() => void>();
	const camera = Effect.runSync(
		createBoardCameraFx({
			dragThreshold: 5,
			application: {
				canvas,
				screen,
				view: stage,
				updateViewFx: Effect.void,
				projectFn: ({ x, y }: { x: number; y: number }) => ({
					x: stage.x + x * stage.scale,
					y: stage.y + y * stage.scale,
				}),
				readProjectedBoundsFn: (bounds: SurfaceLayout) => bounds,
				readCanvasPointFn: (clientX: number, clientY: number) =>
					Effect.runSync(
						readCanvasPointFx({
							canvas,
							width: screen.width,
							height: screen.height,
							clientX,
							clientY,
						}),
					),
				frames: {
					invalidateFx: Effect.void,
					scheduleFx: (workFn: () => void) =>
						Effect.sync(() => {
							scheduledFrames.add(workFn);
							return () => {
								scheduledFrames.delete(workFn);
							};
						}),
				},
				addResizeListenerFx: (listenerFn: () => void) =>
					Effect.sync(() => {
						resizeFn = listenerFn;
						return () => {
							resizeFn = () => {};
						};
					}),
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: Camera exercises canvas geometry and frame scheduling only; native GPU composition is validated separately.
			} as unknown as SceneApplication,
			drag: {
				cancelInteractionFx: Effect.sync(cancelFn),
				refreshHoverAtFx: () => Effect.void,
				refreshPointerFx: (pointer) => Effect.sync(() => refreshPointerFn(pointer)),
				setInteractionBlockedFx: () => Effect.void,
			},
			surfaces,
		}).pipe(
			Effect.provideService(Clock.Clock, {
				currentTimeMillisUnsafe: () => frameTime,
				currentTimeMillis: Effect.sync(() => frameTime),
				currentTimeNanosUnsafe: () => BigInt(frameTime) * 1_000_000n,
				currentTimeNanos: Effect.sync(() => BigInt(frameTime) * 1_000_000n),
				monotonicTimeNanosUnsafe: () => BigInt(frameTime) * 1_000_000n,
				monotonicTimeNanos: Effect.sync(() => BigInt(frameTime) * 1_000_000n),
				sleep: Effect.runSync(Clock.Clock).sleep,
			}),
			Effect.provideService(AnimationDriver, {
				createSpringFx: () =>
					Effect.succeed({
						closeFx: Effect.void,
						setTargetFx: () => Effect.void,
					}),
				startTweenFx: () =>
					Effect.succeed({
						stopFx: Effect.void,
					}),
				closeFx: Effect.void,
			} satisfies AnimationDriver),
		),
	);
	cleanup.push(() => {
		Effect.runSync(camera.closeFx);
		host.remove();
	});
	const pointerFn = (type: string, x: number, y: number, button = 2, buttons = 0) => {
		const event = new MouseEvent(type, {
			bubbles: true,
			cancelable: true,
			clientX: x,
			clientY: y,
			button,
			buttons,
		});
		Object.defineProperties(event, {
			pointerId: {
				value: 1,
			},
			isPrimary: {
				value: true,
			},
		});
		canvas.dispatchEvent(event);
	};
	return {
		unprojectFn,
		inputFn: (detail: unknown) =>
			canvas.dispatchEvent(
				new CustomEvent<unknown>(CameraEvent, {
					detail,
				}),
			),
		scheduledFrames,
		stage,
		screen,
		cancelFn,
		refreshPointerFn,
		pointerFn,
		resizeFn: () => resizeFn(),
	};
};
