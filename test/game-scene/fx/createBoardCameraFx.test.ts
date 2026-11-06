import { BoardPanEvent } from "~/game-scene/constant/BoardPanEvent";
import { BoardEdgePanEvent } from "~/game-scene/constant/BoardEdgePanEvent";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
// @vitest-environment jsdom

import { Cause, Clock, Effect, Exit } from "effect";

import { afterEach, describe, expect, it, vi } from "vitest";

import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import { createBoardCameraFx } from "~/game-scene/fx/createBoardCameraFx";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import { readCanvasPointFx } from "~/tile-rendering/fx/readCanvasPointFx";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";

import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";

const cleanup: Array<() => void> = [];
afterEach(() => {
	for (const closeFn of cleanup.splice(0)) closeFn();
});

const keyFn = (type: "keydown" | "keyup", key: string, options: KeyboardEventInit = {}) => {
	const event = new KeyboardEvent(type, {
		key,
		bubbles: true,
		cancelable: true,
		...options,
	});
	window.dispatchEvent(event);
	return event;
};

const mountFn = (
	surfaces: readonly [
		SurfaceLayout,
		...SurfaceLayout[],
	],
	readPointFn?: SceneApplication["readCanvasPointFn"],
	cancelInteractionFx?: Effect.Effect<void>,
	edgePan?: boolean,
) => {
	const canvas = document.createElement("canvas");
	const host = document.createElement("div");
	host.dataset.ui = "BoardSurface";
	host.append(canvas);
	document.body.append(host);
	const focusFn = vi.spyOn(document, "hasFocus").mockReturnValue(true);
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
	const projectFn = ({ x, y }: { x: number; y: number }) => ({
		x: stage.x + x * stage.scale,
		y: stage.y + y * stage.scale,
	});
	const unprojectFn = ({ x, y }: { x: number; y: number }) => ({
		x: (x - stage.x) / stage.scale,
		y: (y - stage.y) / stage.scale,
	});
	const cancelFn = vi.fn();
	const refreshHoverAtFn = vi.fn();
	const refreshPointerFn = vi.fn();
	const updateViewFn = vi.fn();
	const blockFn = vi.fn();
	const screen = {
		width: 1000,
		height: 800,
	};
	let resizeFn = () => {};
	let frameTime = 0;
	const edgeFrames = new Set<() => void>();
	const tweens: Array<Parameters<AnimationDriver["startTweenFx"]>[0]> = [];
	const stopTweenFn = vi.fn();
	const camera = Effect.runSync(
		createBoardCameraFx({
			dragThreshold: 5,
			edgePan,
			application: {
				canvas,
				screen,
				view: stage,
				updateViewFx: Effect.sync(updateViewFn),
				projectFn,
				readProjectedBoundsFn: (bounds: SurfaceLayout) => bounds,
				readCanvasPointFn:
					readPointFn ??
					((clientX: number, clientY: number) =>
						Effect.runSync(
							readCanvasPointFx({
								canvas,
								width: screen.width,
								height: screen.height,
								clientX,
								clientY,
							}),
						)),
				frames: {
					invalidateFx: Effect.void,
					scheduleFx: (workFn: () => void) =>
						Effect.sync(() => {
							edgeFrames.add(workFn);
							return () => {
								edgeFrames.delete(workFn);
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
				cancelInteractionFx: cancelInteractionFx ?? Effect.sync(cancelFn),
				refreshHoverAtFx: (pointer) => Effect.sync(() => refreshHoverAtFn(pointer)),
				refreshPointerFx: (pointer) => Effect.sync(() => refreshPointerFn(pointer)),
				setInteractionBlockedFx: (blocked: boolean) => Effect.sync(() => blockFn(blocked)),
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
				startTweenFx: (props) =>
					Effect.sync(() => {
						tweens.push(props);
						return {
							stopFx: Effect.sync(stopTweenFn),
						};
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
	const wheelFn = (clientX = 320, clientY = 240, deltaY = -200) =>
		canvas.dispatchEvent(
			new WheelEvent("wheel", {
				clientX,
				clientY,
				deltaY,
				cancelable: true,
			}),
		);
	return {
		projectFn,
		unprojectFn,
		focusFn,
		inputFn: (detail: unknown) =>
			canvas.dispatchEvent(
				new CustomEvent<unknown>(CameraEvent, {
					detail,
				}),
			),
		tweens,
		stopTweenFn,
		camera,
		edgeFrames,
		frameFn: (deltaMs = 16) => {
			frameTime += deltaMs;
			const callbacks = [
				...edgeFrames,
			];
			edgeFrames.clear();
			for (const callbackFn of callbacks) callbackFn();
		},
		stage,
		screen,
		canvas,
		blockFn,
		cancelFn,
		refreshHoverAtFn,
		refreshPointerFn,
		updateViewFn,
		pointerFn,
		wheelFn,
		resizeFn: () => resizeFn(),
	};
};

const mainLayout = readMainLayoutFn({
	boardHeight: 3,
	boardWidth: 4,
});
const cases: Array<{
	name: string;
	surfaces: readonly [
		SurfaceLayout,
		...SurfaceLayout[],
	];
}> = [
	{
		name: "Board",
		surfaces: [
			mainLayout,
		],
	},
];
describe.each(cases)("$name camera", ({ surfaces }) => {
	it("resets the shared game/studio camera with 0 while respecting text fields and overlays", () => {
		const mounted = mountFn(surfaces);
		const initial = {
			x: mounted.stage.x,
			y: mounted.stage.y,
			scale: mounted.stage.scale,
		};
		mounted.wheelFn();
		mounted.frameFn(16);
		mounted.pointerFn("pointerdown", 100, 100);
		mounted.pointerFn("pointermove", 200, 200);
		const from = {
			...mounted.stage,
		};
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "0",
				cancelable: true,
			}),
		);
		expect(mounted.stage).toEqual(from);
		expect(mounted.edgeFrames.size).toBe(0);
		const fit = mounted.tweens.at(-1)!;
		expect(fit.durationMs).toBe(650);
		fit.onUpdateFn(0.5);
		expect(mounted.stage.x).toBeCloseTo((from.x + initial.x) / 2);
		expect(mounted.stage.y).toBeCloseTo((from.y + initial.y) / 2);
		expect(mounted.stage.scale).toBeCloseTo((from.scale + initial.scale) / 2);
		fit.onUpdateFn(1);
		fit.onCompleteFn?.();
		expect({
			x: mounted.stage.x,
			y: mounted.stage.y,
			scale: mounted.stage.scale,
		}).toEqual(initial);
		mounted.pointerFn("pointermove", 300, 300);
		expect(mounted.stage.x).toBe(initial.x);
		mounted.wheelFn();
		mounted.frameFn(16);
		const zoom = mounted.stage.scale;
		const input = document.createElement("input");
		mounted.canvas.parentElement?.append(input);
		input.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "0",
				bubbles: true,
			}),
		);
		input.remove();
		expect(mounted.stage.scale).toBe(zoom);
		Effect.runSync(mounted.camera.setInteractionBlockedFx(true));
		expect(mounted.edgeFrames.size).toBe(0);
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "0",
			}),
		);
		expect(mounted.stage.scale).toBe(zoom);
	});

	it("leaves a short right click inert and claims a right drag for camera pan", () => {
		const mounted = mountFn(surfaces);
		const panStates: unknown[] = [];
		mounted.canvas.addEventListener(BoardPanEvent, (event) => {
			if (event instanceof CustomEvent) panStates.push(event.detail);
		});
		const tileDownFn = vi.fn();
		const tileUpFn = vi.fn();
		mounted.canvas.addEventListener("pointerdown", tileDownFn);
		mounted.canvas.addEventListener("pointerup", tileUpFn);
		const x = mounted.stage.x;
		mounted.pointerFn("pointerdown", 100, 100, 2);
		mounted.pointerFn("pointermove", 102, 100, 2);
		mounted.pointerFn("pointerup", 102, 100, 2);
		expect(tileDownFn).toHaveBeenCalledOnce();
		expect(tileUpFn).toHaveBeenCalledOnce();
		expect(mounted.refreshHoverAtFn).not.toHaveBeenCalled();
		expect(mounted.stage.x).toBe(x);
		expect(panStates).toEqual([]);
		mounted.pointerFn("pointerdown", 100, 100, 2);
		mounted.pointerFn("pointermove", 150, 120, 2);
		expect(mounted.blockFn).toHaveBeenLastCalledWith(true);
		expect(panStates).toEqual([
			true,
		]);
		mounted.pointerFn("pointerup", 170, 120, 2);
		expect(mounted.stage.x).toBe(x + 70);
		expect(tileUpFn).toHaveBeenCalledOnce();
		expect(mounted.blockFn).toHaveBeenLastCalledWith(false);
		expect(mounted.refreshHoverAtFn).toHaveBeenCalledExactlyOnceWith({
			x: 150,
			y: 80,
		});
		expect(panStates).toEqual([
			true,
			false,
		]);
		mounted.pointerFn("pointerdown", 100, 100, 2);
		mounted.pointerFn("pointermove", 150, 120, 2);
		Effect.runSync(mounted.camera.setInteractionBlockedFx(true));
		expect(panStates).toEqual([
			true,
			false,
			true,
			false,
		]);
		Effect.runSync(mounted.camera.setInteractionBlockedFx(false));
		mounted.pointerFn("pointerdown", 100, 100, 2);
		mounted.pointerFn("pointermove", 150, 120, 2);
		Effect.runSync(mounted.camera.closeFx);
		expect(panStates).toEqual([
			true,
			false,
			true,
			false,
			true,
			false,
		]);
	});
});

it("shares edge limits with keyboard coasting and right drag, discarding rejected travel before reversing", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	mounted.inputFn({
		kind: "pose",
		x: 0.5,
		y: 0.5,
		zoom: 1,
	});
	keyFn("keydown", "d");
	keyFn("keydown", "ArrowDown");
	for (let frame = 0; frame < 200; frame += 1) mounted.frameFn(50);
	expect(mounted.stage.x).toBe(500 - mainLayout.width);
	expect(mounted.stage.y).toBe(400 - mainLayout.height);
	expect(mounted.edgeFrames.size).toBe(0);
	keyFn("keyup", "d");
	keyFn("keyup", "ArrowDown");
	keyFn("keydown", "a");
	keyFn("keydown", "ArrowUp");
	mounted.frameFn(16);
	expect(mounted.stage.x).toBeGreaterThan(500 - mainLayout.width);
	expect(mounted.stage.y).toBeGreaterThan(400 - mainLayout.height);
	keyFn("keydown", "0");

	// A reverse intent already held before manual contact must survive stale outward momentum.
	keyFn("keydown", "d");
	mounted.frameFn(50);
	keyFn("keyup", "d");
	keyFn("keydown", "a");
	mounted.pointerFn("pointerdown", 500, 400, 2, 2);
	mounted.pointerFn("pointermove", -100_000, 400, 2, 2);
	mounted.pointerFn("pointerup", -100_000, 400, 2);
	const reverseContact = mounted.stage.x;
	expect(reverseContact).toBe(500 - mainLayout.width * mounted.stage.scale);
	mounted.frameFn(16);
	expect(mounted.stage.x).toBeGreaterThan(reverseContact);
	keyFn("keydown", "0");

	// A manual contact while a key has velocity must settle even when its next preview cannot move.
	keyFn("keydown", "d");
	mounted.frameFn(50);
	mounted.pointerFn("pointerdown", 500, 400, 2, 2);
	mounted.pointerFn("pointermove", -100_000, 400, 2, 2);
	mounted.pointerFn("pointerup", -100_000, 400, 2);
	expect(mounted.stage.x).toBe(500 - mainLayout.width * mounted.stage.scale);
	keyFn("keyup", "d");
	const edgeContact = mounted.stage.x;
	mounted.pointerFn("pointermove", 30, 440, 0);
	mounted.frameFn(16);
	expect(mounted.stage.x).toBeGreaterThan(edgeContact);
	mounted.pointerFn("pointermove", 520, 440, 0);
	keyFn("keydown", "a");
	const contact = mounted.stage.x;
	mounted.frameFn(16);
	expect(mounted.stage.x).toBeGreaterThan(contact);
	keyFn("keydown", "0");
	mounted.inputFn({
		kind: "pose",
		x: 0.5,
		y: 0.5,
		zoom: 1,
	});

	mounted.pointerFn("pointerdown", 500, 400, 2, 2);
	mounted.pointerFn("pointermove", 100_000, 100_000, 2, 2);
	expect(mounted.stage.x).toBe(500);
	expect(mounted.stage.y).toBe(400);
	mounted.pointerFn("pointermove", 200_000, 200_000, 2, 2);
	mounted.pointerFn("pointermove", 199_990, 199_990, 2, 2);
	expect(mounted.stage.x).toBe(490);
	expect(mounted.stage.y).toBe(390);
	mounted.pointerFn("pointerup", 199_990, 199_990, 2);
});

it("bounds a small offset Board by half its longer dimension through zoom, resize and animated replacement", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	const small = {
		...readMainLayoutFn({
			boardWidth: 8,
			boardHeight: 1,
		}),
		x: -256,
		y: 512,
	};
	Effect.runSync(
		mounted.camera.setSurfacesFx(
			[
				small,
			],
			{
				animate: false,
			},
		),
	);
	mounted.inputFn({
		kind: "pose",
		x: 0.5,
		y: 0.5,
		zoom: 0.08,
	});
	mounted.pointerFn("pointerdown", 500, 400, 2, 2);
	mounted.pointerFn("pointermove", 100_000, 100_000, 2, 2);
	mounted.pointerFn("pointerup", 100_000, 100_000, 2);
	const boardCenter = mounted.projectFn({
		x: small.x + small.width / 2,
		y: small.y + small.height / 2,
	});
	const travel = (small.width * 0.08) / 2;
	expect(boardCenter.x).toBeCloseTo(500 + travel);
	expect(boardCenter.y).toBeCloseTo(400 + travel);
	expect(mounted.edgeFrames.size).toBe(0);

	// Pinch/wheel must keep a long thin Board visible even from the far corner.
	mounted.canvas.dispatchEvent(
		new WheelEvent("wheel", {
			clientX: 20,
			clientY: 40,
			deltaY: -1000,
			ctrlKey: true,
			cancelable: true,
		}),
	);
	for (let frame = 0; frame < 10; frame += 1) mounted.frameFn(50);
	expect(mounted.stage.scale).toBeCloseTo(1.65);
	expect(mounted.stage.x + small.x * 1.65).toBeCloseTo(500);
	expect(mounted.stage.y + small.y * 1.65).toBeCloseTo(400);
	mounted.screen.width = 1800;
	mounted.screen.height = 1200;
	mounted.resizeFn();
	const resized = mounted.projectFn({
		x: small.x + small.width / 2,
		y: small.y + small.height / 2,
	});
	expect(resized.x).toBeGreaterThanOrEqual(0);
	expect(resized.y).toBeGreaterThanOrEqual(0);
	expect(resized.x).toBeLessThanOrEqual(1800 + (small.width * 1.65) / 2);
	expect(resized.y).toBeLessThanOrEqual(1200);

	const replacement = {
		...readMainLayoutFn({
			boardWidth: 1,
			boardHeight: 1,
		}),
		x: 10_000,
		y: -10_000,
	};
	Effect.runSync(
		mounted.camera.setSurfacesFx(
			[
				replacement,
			],
			{
				animate: true,
			},
		),
	);
	const start = mounted.projectFn({
		x: replacement.x + replacement.width / 2,
		y: replacement.y + replacement.height / 2,
	});
	expect(start.x).toBeGreaterThanOrEqual(0);
	expect(start.y).toBeGreaterThanOrEqual(0);
	expect(start.x).toBeLessThanOrEqual(1800);
	expect(start.y).toBeLessThanOrEqual(1200);
	mounted.tweens.at(-1)!.onUpdateFn(1);
	const fitted = mounted.projectFn({
		x: replacement.x + replacement.width / 2,
		y: replacement.y + replacement.height / 2,
	});
	expect(fitted.x).toBeCloseTo(900);
	expect(fitted.y).toBeCloseTo(600);
	expect(mounted.edgeFrames.size).toBe(0);

	Effect.runSync(
		mounted.camera.setSurfacesFx(
			[
				readMainLayoutFn({
					boardWidth: 64,
					boardHeight: 64,
				}),
			],
			{
				animate: false,
			},
		),
	);
	const largeBoardFit = mounted.stage.scale;
	expect(largeBoardFit).toBeLessThan(0.08);
	mounted.wheelFn(520, 440, -1000);
	mounted.frameFn(16);
	expect(mounted.stage.scale).toBeGreaterThan(largeBoardFit);
	expect(mounted.stage.scale).toBeLessThan(0.08);
	for (let frame = 0; frame < 10; frame += 1) mounted.frameFn(50);
	expect(mounted.stage.scale).toBeCloseTo(largeBoardFit * Math.exp(2));
	expect(mounted.edgeFrames.size).toBe(0);
});

describe("Board edge navigation", () => {
	it("keeps embedded cameras still at edges while retaining keyboard navigation and pointer refresh", () => {
		const mounted = mountFn(
			[
				mainLayout,
			],
			undefined,
			undefined,
			false,
		);
		const directionFn = vi.fn();
		mounted.canvas.addEventListener(BoardEdgePanEvent, directionFn);
		mounted.stage.scale = 1;
		Object.assign(mounted.stage, {
			x: 0,
			y: 0,
		});
		mounted.pointerFn("pointermove", 1010, 440, 0);
		mounted.frameFn();
		expect(mounted.stage.x).toBe(0);
		expect(mounted.edgeFrames.size).toBe(0);
		expect(directionFn).not.toHaveBeenCalled();

		keyFn("keydown", "d");
		mounted.frameFn(10);
		expect(mounted.stage.x).toBeLessThan(0);
		expect(mounted.stage.x).toBeGreaterThan(-12);
		expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
			pointerId: 1,
			x: 990,
			y: 400,
		});
		keyFn("keyup", "d");
		for (let frame = 0; frame < 30; frame += 1) mounted.frameFn(50);
		expect(mounted.edgeFrames.size).toBe(0);
		expect(directionFn).not.toHaveBeenCalled();
	});

	it("continues without pointer movement and stops on overlays, pointer exit, blur and teardown", () => {
		const mounted = mountFn([
			mainLayout,
		]);
		const directions: unknown[] = [];
		mounted.canvas.addEventListener(BoardEdgePanEvent, (event) => {
			if (event instanceof CustomEvent) directions.push(event.detail);
		});
		mounted.stage.scale = 1;
		Object.assign(mounted.stage, {
			x: 0,
			y: 0,
		});
		mounted.pointerFn("pointermove", 1010, 440, 0);
		expect(mounted.edgeFrames.size).toBe(1);
		expect(directions).toEqual([
			"right",
		]);
		mounted.frameFn();
		const first = mounted.stage.x;
		expect(first).toBeLessThan(0);
		mounted.frameFn();
		expect(mounted.stage.x).toBeLessThan(first);
		for (let frame = 0; frame < 200; frame += 1) mounted.frameFn(50);
		expect(mounted.stage.x).toBe(500 - mainLayout.width);
		expect(mounted.edgeFrames.size).toBe(0);
		expect(directions.at(-1)).toBe(null);
		mounted.stage.x = 0;
		mounted.pointerFn("pointermove", 1010, 440, 0);
		Effect.runSync(mounted.camera.setInteractionBlockedFx(true));
		expect(mounted.edgeFrames.size).toBe(0);
		expect(directions.at(-1)).toBe(null);
		Effect.runSync(mounted.camera.setInteractionBlockedFx(false));
		mounted.pointerFn("pointermove", 1010, 440, 0);
		mounted.canvas.dispatchEvent(new Event("pointerleave"));
		expect(mounted.edgeFrames.size).toBe(0);
		expect(directions.at(-1)).toBe(null);
		mounted.pointerFn("pointermove", 1010, 440, 0);
		window.dispatchEvent(new Event("blur"));
		expect(mounted.edgeFrames.size).toBe(0);
		expect(directions.at(-1)).toBe(null);
		mounted.pointerFn("pointermove", 1010, 440, 0);
		Effect.runSync(mounted.camera.closeFx);
		expect(mounted.edgeFrames.size).toBe(0);
		expect(directions.at(-1)).toBe(null);
	});

	it("keeps edge navigation active with a held item and refreshes its stationary pointer", () => {
		const mounted = mountFn([
			mainLayout,
		]);
		mounted.stage.scale = 1;
		Object.assign(mounted.stage, {
			x: 0,
			y: 0,
		});
		mounted.pointerFn("pointerdown", 1010, 440, 0, 1);
		mounted.pointerFn("pointermove", 1010, 440, 0, 1);
		expect(mounted.edgeFrames.size).toBe(1);
		mounted.frameFn();
		expect(mounted.stage.x).toBeLessThan(0);
		expect(mounted.updateViewFn.mock.invocationCallOrder.at(-1)).toBeLessThan(
			mounted.refreshPointerFn.mock.invocationCallOrder.at(-1) ?? 0,
		);
		expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
			pointerId: 1,
			x: 990,
			y: 400,
		});
		mounted.frameFn();
		expect(mounted.refreshPointerFn).toHaveBeenCalledTimes(2);
		mounted.pointerFn("pointerup", 1010, 440, 0);
		expect(mounted.edgeFrames.size).toBe(0);
	});
});

it("eases a held item's keyboard camera through zoom and mixed WASD/arrow input, then sleeps after release", () => {
	const mounted = mountFn([
		readMainLayoutFn({
			boardWidth: 8,
			boardHeight: 6,
		}),
	]);
	mounted.stage.scale = 1;
	Object.assign(mounted.stage, {
		x: 0,
		y: 0,
	});
	mounted.pointerFn("pointerdown", 520, 440, 0, 1);
	mounted.pointerFn("pointermove", 540, 440, 0, 1);
	expect(
		keyFn("keydown", "W", {
			shiftKey: true,
		}).defaultPrevented,
	).toBe(true);
	mounted.frameFn(10);
	const first = mounted.stage.y;
	expect(first).toBeGreaterThan(0);
	expect(first).toBeLessThan(12);
	expect(mounted.stage.x).toBe(0);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 520,
		y: 400,
	});
	keyFn("keydown", "W", {
		repeat: true,
	});
	mounted.frameFn(10);
	const straightDistance = mounted.stage.y;
	expect(straightDistance - first).toBeGreaterThan(first);
	keyFn("keyup", "w");
	mounted.frameFn(10);
	const firstBrake = mounted.stage.y - straightDistance;
	mounted.frameFn(10);
	expect(mounted.stage.y - straightDistance - firstBrake).toBeGreaterThan(0);
	expect(mounted.stage.y - straightDistance - firstBrake).toBeLessThan(firstBrake);
	for (let frame = 0; frame < 30; frame += 1) mounted.frameFn(50);
	expect(mounted.edgeFrames.size).toBe(0);
	const stopped = mounted.stage.y;
	mounted.frameFn();
	expect(mounted.stage.y).toBe(stopped);

	Object.assign(mounted.stage, {
		x: 0,
		y: 0,
	});
	expect(keyFn("keydown", "ArrowUp").defaultPrevented).toBe(true);
	keyFn("keydown", "ArrowRight");
	keyFn("keydown", "d");
	mounted.frameFn(20);
	expect(Math.hypot(mounted.stage.x, mounted.stage.y)).toBeCloseTo(straightDistance);
	expect(mounted.stage.x).toBeCloseTo(-mounted.stage.y);
	keyFn("keyup", "ArrowUp");
	keyFn("keyup", "ArrowRight");
	for (let frame = 0; frame < 30; frame += 1) mounted.frameFn(50);
	const beforeZoom = mounted.stage.x;
	mounted.frameFn(20);
	const unzoomedDistance = beforeZoom - mounted.stage.x;
	expect(unzoomedDistance).toBeGreaterThan(0);
	const anchor = mounted.unprojectFn({
		x: 600,
		y: 400,
	});
	mounted.wheelFn(620, 440);
	mounted.frameFn(20);
	expect(mounted.stage.scale).toBeGreaterThan(1);
	const zoomed = mounted.unprojectFn({
		x: 600,
		y: 400,
	});
	expect(zoomed.x - anchor.x).toBeCloseTo(unzoomedDistance);
	expect(zoomed.y).toBeCloseTo(anchor.y);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 600,
		y: 400,
	});
	keyFn("keydown", "ArrowLeft");
	for (let frame = 0; frame < 30; frame += 1) mounted.frameFn(50);
	expect(mounted.edgeFrames.size).toBe(0);
	keyFn("keyup", "d");
	const beforeLeft = mounted.stage.x;
	mounted.frameFn(10);
	expect(mounted.stage.x).toBeGreaterThan(beforeLeft);
	keyFn("keyup", "ArrowLeft");
	mounted.pointerFn("pointerup", 620, 440, 0);
	for (let frame = 0; frame < 30; frame += 1) mounted.frameFn(50);
	expect(mounted.edgeFrames.size).toBe(0);
	expect(mounted.cancelFn).not.toHaveBeenCalled();
	expect(mounted.blockFn).not.toHaveBeenCalledWith(true);
});

it("routes keyboard pan and fit to the exact focused or pointed tutorial Board", () => {
	const first = mountFn(
		[
			mainLayout,
		],
		undefined,
		undefined,
		false,
	);
	const second = mountFn(
		[
			mainLayout,
		],
		undefined,
		undefined,
		false,
	);
	const initial = {
		x: first.stage.x,
		y: first.stage.y,
		scale: first.stage.scale,
	};
	expect(keyFn("keydown", "d").defaultPrevented).toBe(false);
	second.canvas.tabIndex = -1;
	second.canvas.focus();
	expect(document.activeElement).toBe(second.canvas);
	expect(keyFn("keydown", "d").defaultPrevented).toBe(true);
	first.frameFn(30);
	second.frameFn(30);
	expect(first.stage.x).toBe(initial.x);
	expect(second.stage.x).toBeLessThan(initial.x);

	// Pointer ownership can move before the focused canvas changes; repeats cannot claim a successor.
	first.pointerFn("pointermove", 520, 440, 0);
	expect(second.edgeFrames.size).toBe(0);
	expect(
		keyFn("keydown", "d", {
			repeat: true,
		}).defaultPrevented,
	).toBe(false);
	expect(keyFn("keydown", "ArrowRight").defaultPrevented).toBe(true);
	first.frameFn(30);
	expect(first.stage.x).toBeLessThan(initial.x);
	expect(second.edgeFrames.size).toBe(0);
	keyFn("keyup", "ArrowRight");
	for (let index = 0; index < 30; index += 1) first.frameFn(50);
	expect(first.edgeFrames.size).toBe(0);

	first.wheelFn();
	second.wheelFn();
	first.frameFn(16);
	second.frameFn(16);
	const firstZoom = first.stage.scale;
	second.pointerFn("pointermove", 520, 440, 0);
	expect(keyFn("keydown", "0").defaultPrevented).toBe(true);
	second.tweens.at(-1)!.onUpdateFn(1);
	second.tweens.at(-1)!.onCompleteFn?.();
	expect(first.stage.scale).toBe(firstZoom);
	expect({
		x: second.stage.x,
		y: second.stage.y,
		scale: second.stage.scale,
	}).toEqual(initial);
	expect(keyFn("keydown", "ArrowDown").defaultPrevented).toBe(true);
	second.frameFn(30);
	// Key release is global even after focus leaves every Board.
	const button = document.createElement("button");
	document.body.append(button);
	button.focus();
	keyFn("keyup", "ArrowDown");
	for (let index = 0; index < 30; index += 1) second.frameFn(50);
	expect(second.edgeFrames.size).toBe(0);
	button.remove();
});

it("retires held camera keys on overlays, blur, text focus and close without repeat restarting them", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	keyFn("keydown", "ArrowDown");
	mounted.frameFn(30);
	expect(mounted.edgeFrames.size).toBe(1);
	Effect.runSync(mounted.camera.setInteractionBlockedFx(true));
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: 0,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	expect(keyFn("keydown", "d").defaultPrevented).toBe(false);
	Effect.runSync(mounted.camera.setInteractionBlockedFx(false));
	keyFn("keydown", "ArrowDown", {
		repeat: true,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	keyFn("keydown", "ArrowDown");
	mounted.frameFn(30);
	window.dispatchEvent(new Event("blur"));
	mounted.focusFn.mockReturnValue(false);
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: 0,
	});
	keyFn("keydown", "ArrowDown", {
		repeat: true,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	mounted.focusFn.mockReturnValue(true);
	keyFn("keydown", "ArrowDown");
	mounted.frameFn(30);
	const input = document.createElement("input");
	document.body.append(input);
	input.focus();
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: 0,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	const typing = new KeyboardEvent("keydown", {
		key: "d",
		bubbles: true,
		cancelable: true,
	});
	input.dispatchEvent(typing);
	expect(typing.defaultPrevented).toBe(false);
	expect(mounted.edgeFrames.size).toBe(0);
	input.remove();
	expect(
		keyFn("keydown", "d", {
			ctrlKey: true,
		}).defaultPrevented,
	).toBe(false);
	expect(mounted.edgeFrames.size).toBe(0);
	keyFn("keydown", "ArrowDown");
	mounted.frameFn(30);
	const pendingFrameFn = [
		...mounted.edgeFrames,
	][0]!;
	Effect.runSync(mounted.camera.closeFx);
	expect(mounted.edgeFrames.size).toBe(0);
	const position = {
		x: mounted.stage.x,
		y: mounted.stage.y,
	};
	pendingFrameFn();
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: 0,
	});
	keyFn("keydown", "ArrowDown");
	expect(mounted.edgeFrames.size).toBe(0);
	expect({
		x: mounted.stage.x,
		y: mounted.stage.y,
	}).toEqual(position);
});

it("preserves analog intensity and arbitrary direction while capping speed and refreshing a held item through zoom", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	mounted.stage.scale = 1;
	Object.assign(mounted.stage, {
		x: 0,
		y: 0,
	});
	mounted.pointerFn("pointerdown", 520, 440, 0, 1);
	mounted.pointerFn("pointermove", 540, 440, 0, 1);
	mounted.inputFn({
		kind: "move",
		x: 0.3,
		y: -0.4,
	});
	mounted.frameFn(10);
	expect(mounted.stage.x).toBeCloseTo(-3.6);
	expect(mounted.stage.y).toBeCloseTo(4.8);
	mounted.inputFn({
		kind: "move",
		x: 0.05,
		y: -0.2,
	});
	mounted.frameFn(20);
	expect(mounted.stage.x).toBeCloseTo(-4.8);
	expect(mounted.stage.y).toBeCloseTo(9.6);
	const beforeClamp = {
		x: mounted.stage.x,
		y: mounted.stage.y,
	};
	mounted.inputFn({
		kind: "move",
		x: 1,
		y: 1,
	});
	mounted.frameFn(10);
	expect(mounted.stage.x).toBeCloseTo(beforeClamp.x - 12 / Math.SQRT2);
	expect(mounted.stage.y).toBeCloseTo(beforeClamp.y - 12 / Math.SQRT2);
	mounted.inputFn({
		kind: "move",
		x: Number.MAX_VALUE,
		y: Number.MAX_VALUE,
	});
	mounted.frameFn(10);
	expect(mounted.stage.x).toBeCloseTo(beforeClamp.x - 24 / Math.SQRT2);
	expect(mounted.stage.y).toBeCloseTo(beforeClamp.y - 24 / Math.SQRT2);
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: -0.25,
	});
	const anchor = mounted.unprojectFn({
		x: 600,
		y: 400,
	});
	mounted.wheelFn(620, 440);
	mounted.frameFn(10);
	const zoomed = mounted.unprojectFn({
		x: 600,
		y: 400,
	});
	expect(zoomed.x - anchor.x).toBeCloseTo(6 / mounted.stage.scale);
	expect(zoomed.y - anchor.y).toBeCloseTo(-3 / mounted.stage.scale);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 600,
		y: 400,
	});
	mounted.inputFn(null);
	for (let frame = 0; frame < 10; frame += 1) mounted.frameFn(50);
	expect(mounted.edgeFrames.size).toBe(0);
	const origin = {
		x: 250,
		y: 600,
	};
	const worldAnchor = mounted.unprojectFn(origin);
	const beforeZoom = {
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	};
	mounted.inputFn({
		kind: "move",
		x: 0.2,
		zoom: -0.5,
		anchor: {
			x: 0.25,
			y: 0.75,
		},
	});
	mounted.frameFn(40);
	const ratio = 2 ** -0.02;
	expect(mounted.stage.scale).toBeCloseTo(beforeZoom.scale * ratio);
	expect(mounted.stage.x).toBeCloseTo(origin.x - (origin.x - beforeZoom.x) * ratio - 9.6);
	expect(mounted.stage.y).toBeCloseTo(origin.y - (origin.y - beforeZoom.y) * ratio);
	const anchored = mounted.unprojectFn({
		x: origin.x - 9.6,
		y: origin.y,
	});
	expect(anchored.x).toBeCloseTo(worldAnchor.x);
	expect(anchored.y).toBeCloseTo(worldAnchor.y);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 600,
		y: 400,
	});
	Object.assign(mounted.stage, {
		x: 0,
		y: 0,
	});
	mounted.inputFn({
		kind: "move",
		zoom: -1,
		anchor: {
			x: 0,
			y: 0,
		},
	});
	const scaleOnly = mounted.stage.scale;
	mounted.frameFn(40);
	expect(mounted.stage.x).toBe(0);
	expect(mounted.stage.y).toBe(0);
	expect(mounted.stage.scale).toBeCloseTo(scaleOnly * 2 ** -0.04);
	mounted.inputFn({
		kind: "move",
		x: 0,
		y: 0,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	expect(mounted.cancelFn).not.toHaveBeenCalled();
	expect(mounted.blockFn).not.toHaveBeenCalledWith(true);
});

it("arbitrates external, keyboard and edge input without stale motion or invalid samples claiming the camera", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	mounted.stage.scale = 1;
	Object.assign(mounted.stage, {
		x: 0,
		y: 0,
	});
	mounted.pointerFn("pointermove", 1010, 440, 0);
	expect(mounted.edgeFrames.size).toBe(1);
	mounted.wheelFn();
	mounted.inputFn({
		kind: "move",
		x: 0,
		y: 0,
	});
	mounted.pointerFn("pointermove", 1010, 440, 0);
	mounted.frameFn(10);
	expect(mounted.stage.x).toBe(0);
	expect(mounted.stage.scale).toBe(1);
	expect(mounted.edgeFrames.size).toBe(0);
	mounted.inputFn(null);
	mounted.frameFn(10);
	expect(mounted.stage.x).toBeLessThan(0);
	mounted.inputFn({
		kind: "move",
		x: 0.1,
		y: 0,
	});
	mounted.inputFn({
		kind: "move",
		x: Number.NaN,
		y: 0,
	});
	mounted.inputFn({
		kind: "move",
		x: 0,
		y: Number.POSITIVE_INFINITY,
	});
	mounted.inputFn({
		kind: "move",
		x: 0,
		y: 0,
		extra: true,
	});
	mounted.canvas.dispatchEvent(new Event(CameraEvent));
	const beforeInvalid = mounted.stage.x;
	mounted.frameFn(10);
	expect(mounted.stage.x).toBeCloseTo(beforeInvalid - 1.2);
	mounted.pointerFn("pointermove", 540, 440, 0);
	keyFn("keydown", "w");
	keyFn("keydown", "s");
	mounted.inputFn({
		kind: "move",
		x: 1,
		y: 0,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	keyFn("keyup", "w");
	const beforeKeyboard = {
		x: mounted.stage.x,
		y: mounted.stage.y,
	};
	mounted.frameFn(10);
	expect(mounted.stage.x).toBeCloseTo(beforeKeyboard.x);
	expect(mounted.stage.y).toBeLessThan(beforeKeyboard.y);
	expect(mounted.stage.y).toBeGreaterThan(beforeKeyboard.y - 12);
	keyFn("keyup", "s");
	expect(mounted.edgeFrames.size).toBe(1);
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: 0,
	});
	Effect.runSync(mounted.camera.setInteractionBlockedFx(true));
	mounted.inputFn({
		kind: "move",
		x: 1,
		y: 0,
	});
	Effect.runSync(mounted.camera.setInteractionBlockedFx(false));
	expect(mounted.edgeFrames.size).toBe(0);
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: 0,
	});
	window.dispatchEvent(new Event("blur"));
	expect(mounted.edgeFrames.size).toBe(0);
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		y: 0,
	});
	mounted.pointerFn("pointerdown", 100, 100, 2, 2);
	mounted.inputFn({
		kind: "move",
		x: 1,
		y: 0,
	});
	mounted.pointerFn("pointermove", 150, 120, 2, 2);
	mounted.pointerFn("pointerup", 150, 120, 2, 0);
	expect(mounted.edgeFrames.size).toBe(0);
	mounted.stage.scale = 1.65;
	mounted.inputFn({
		kind: "move",
		zoom: 1,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	mounted.wheelFn(520, 440, 200);
	expect(mounted.edgeFrames.size).toBe(1);
	mounted.frameFn(10);
	const insideLimit = mounted.stage.scale;
	expect(insideLimit).toBeLessThan(1.65);
	for (let frame = 0; frame < 30; frame += 1) mounted.frameFn(50);
	expect(mounted.stage.scale).toBe(1.65);
	expect(mounted.edgeFrames.size).toBe(0);
	mounted.stage.scale = 0.08;
	mounted.inputFn({
		kind: "move",
		zoom: -1,
	});
	expect(mounted.edgeFrames.size).toBe(0);
});

it("sets a Board-relative absolute view and fits while preserving the held Item and rejecting invalid framing atomically", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	const fitted = {
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	};
	mounted.pointerFn("pointerdown", 520, 440, 0, 1);
	mounted.pointerFn("pointermove", 540, 440, 0, 1);
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		zoom: 0.5,
	});
	mounted.inputFn({
		kind: "pose",
		x: 0.7,
		y: 0.3,
		zoom: 0.8,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	const center = mounted.unprojectFn({
		x: 500,
		y: 400,
	});
	expect(center.x).toBeCloseTo(mainLayout.x + mainLayout.width * 0.7);
	expect(center.y).toBeCloseTo(mainLayout.y + mainLayout.height * 0.3);
	expect(mounted.stage.scale).toBe(0.8);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 520,
		y: 400,
	});
	const posed = {
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	};
	mounted.inputFn({
		kind: "pose",
		x: 0.9,
		y: 0.9,
		zoom: 99,
	});
	expect({
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	}).toEqual(posed);
	keyFn("keydown", "w");
	mounted.inputFn({
		kind: "pose",
		x: 0.1,
		y: 0.1,
		zoom: 1,
	});
	mounted.inputFn({
		kind: "fit",
	});
	expect({
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	}).toEqual(posed);
	keyFn("keyup", "w");
	mounted.inputFn({
		kind: "fit",
	});
	expect({
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	}).toEqual(fitted);
	expect(mounted.edgeFrames.size).toBe(0);
	expect(mounted.cancelFn).not.toHaveBeenCalled();
	mounted.screen.width = 1200;
	mounted.screen.height = 900;
	mounted.resizeFn();
	mounted.inputFn({
		kind: "pose",
		x: 0.7,
		y: 0.3,
		zoom: 0.8,
	});
	const resizedCenter = mounted.unprojectFn({
		x: 600,
		y: 450,
	});
	expect(resizedCenter.x).toBeCloseTo(center.x);
	expect(resizedCenter.y).toBeCloseTo(center.y);
});

it("retargets size fitting from the live camera and retires callbacks on close", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	const small = readMainLayoutFn({
		boardWidth: 2,
		boardHeight: 1,
	});
	Effect.runSync(
		mounted.camera.setSurfacesFx(
			[
				small,
			],
			{
				animate: true,
			},
		),
	);
	const first = mounted.tweens[0]!;
	first.onUpdateFn(0.4);
	const liveScale = mounted.stage.scale;
	Effect.runSync(
		mounted.camera.setSurfacesFx(
			[
				mainLayout,
			],
			{
				animate: true,
			},
		),
	);
	const second = mounted.tweens[1]!;
	first.onUpdateFn(1);
	expect(mounted.stage.scale).toBe(liveScale);
	second.onUpdateFn(0);
	expect(mounted.stage.scale).toBe(liveScale);
	Effect.runSync(mounted.camera.closeFx);
	second.onUpdateFn(1);
	expect(mounted.stage.scale).toBe(liveScale);
});

it("uses the application's native mapping for combined rotated pan/zoom, hover and edge navigation", () => {
	const mounted = mountFn(
		[
			mainLayout,
		],
		(clientX, clientY) => ({
			x: clientY - 40,
			y: 1020 - clientX,
		}),
	);
	const anchor = mounted.unprojectFn({
		x: 200,
		y: 700,
	});
	const scale = mounted.stage.scale;
	mounted.wheelFn(320, 240, -10);
	mounted.wheelFn(320, 240, -20);
	expect(mounted.stage.scale).toBe(scale);
	expect(mounted.edgeFrames.size).toBe(1);
	mounted.frameFn(16);
	expect(mounted.stage.scale).toBeGreaterThan(scale);
	expect(mounted.stage.scale).toBeLessThan(scale * Math.exp(0.06));
	mounted.wheelFn(320, 240, -170);
	for (let frame = 0; frame < 10; frame += 1) mounted.frameFn(50);
	expect(mounted.stage.scale).toBeCloseTo(scale * Math.exp(0.4));
	expect(mounted.edgeFrames.size).toBe(0);
	const zoomed = mounted.unprojectFn({
		x: 200,
		y: 700,
	});
	expect(zoomed.x).toBeCloseTo(anchor.x);
	expect(zoomed.y).toBeCloseTo(anchor.y);
	const panStates: unknown[] = [];
	mounted.canvas.addEventListener(BoardPanEvent, (event) => {
		if (event instanceof CustomEvent) panStates.push(event.detail);
	});
	mounted.pointerFn("pointerdown", 100, 100, 2, 2);
	const pressedPointer = {
		x: 60,
		y: 920,
	};
	const pressedAnchor = mounted.unprojectFn(pressedPointer);
	const pressedScale = mounted.stage.scale;
	mounted.wheelFn(100, 100);
	mounted.frameFn(16);
	expect(mounted.stage.scale).toBeGreaterThan(pressedScale);
	const pressedZoomed = mounted.unprojectFn(pressedPointer);
	expect(pressedZoomed.x).toBeCloseTo(pressedAnchor.x);
	expect(pressedZoomed.y).toBeCloseTo(pressedAnchor.y);
	expect(mounted.canvas.hasPointerCapture(1)).toBe(true);
	expect(mounted.blockFn).toHaveBeenLastCalledWith(false);
	expect(panStates).toEqual([]);
	const beforePan = {
		x: mounted.stage.x,
		y: mounted.stage.y,
	};
	mounted.pointerFn("pointermove", 150, 120, 2, 2);
	expect(mounted.stage.x).toBeCloseTo(beforePan.x + 20);
	expect(mounted.stage.y).toBeCloseTo(beforePan.y - 50);
	const panPointer = {
		x: 80,
		y: 870,
	};
	const panAnchor = mounted.unprojectFn(panPointer);
	const panScale = mounted.stage.scale;
	mounted.wheelFn(150, 120);
	mounted.frameFn(16);
	expect(mounted.stage.scale).toBeGreaterThan(panScale);
	const panZoomed = mounted.unprojectFn(panPointer);
	expect(panZoomed.x).toBeCloseTo(panAnchor.x);
	expect(panZoomed.y).toBeCloseTo(panAnchor.y);
	expect(mounted.canvas.hasPointerCapture(1)).toBe(true);
	expect(mounted.blockFn).toHaveBeenLastCalledWith(true);
	expect(panStates).toEqual([
		true,
	]);
	const afterZoom = {
		x: mounted.stage.x,
		y: mounted.stage.y,
	};
	mounted.pointerFn("pointermove", 170, 140, 2, 2);
	expect(mounted.stage.x).toBeCloseTo(afterZoom.x + 20);
	expect(mounted.stage.y).toBeCloseTo(afterZoom.y - 20);
	expect(mounted.canvas.hasPointerCapture(1)).toBe(true);
	mounted.pointerFn("pointerup", 190, 160, 2, 0);
	expect(mounted.stage.x).toBeCloseTo(afterZoom.x + 40);
	expect(mounted.stage.y).toBeCloseTo(afterZoom.y - 40);
	expect(mounted.canvas.hasPointerCapture(1)).toBe(false);
	expect(mounted.blockFn).toHaveBeenLastCalledWith(false);
	expect(panStates).toEqual([
		true,
		false,
	]);
	expect(mounted.refreshHoverAtFn).toHaveBeenLastCalledWith({
		x: 120,
		y: 830,
	});
	for (let frame = 0; frame < 10; frame += 1) mounted.frameFn(50);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 120,
		y: 830,
	});
	mounted.stage.scale = 1;
	Object.assign(mounted.stage, {
		x: 0,
		y: 0,
	});
	mounted.pointerFn("pointermove", 620, 1030, 0, 1);
	mounted.frameFn();
	expect(mounted.stage.x).toBeLessThan(0);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 990,
		y: 400,
	});
});

it("retires native camera listeners after animation and drag cancellation fail without wrapping their Causes", () => {
	const stopFailure = new Error("native camera stop failed");
	const dragCause = Cause.combine(
		Cause.die(new Error("drag cancellation failed")),
		Cause.die(new Error("drag cancellation cleanup failed")),
	);
	let cancelFails = false;
	const mounted = mountFn(
		[
			mainLayout,
		],
		undefined,
		Effect.suspend(() => (cancelFails ? Effect.failCause(dragCause) : Effect.void)),
	);
	Effect.runSync(
		mounted.camera.setSurfacesFx(
			[
				mainLayout,
			],
			{
				animate: true,
			},
		),
	);
	cancelFails = true;
	mounted.stopTweenFn.mockImplementationOnce(() => {
		throw stopFailure;
	});
	const removeCanvasListener = vi.spyOn(mounted.canvas, "removeEventListener");
	const removeWindowListener = vi.spyOn(window, "removeEventListener");
	const result = Effect.runSyncExit(mounted.camera.closeFx);
	expect(Exit.isFailure(result)).toBe(true);
	if (Exit.isFailure(result)) {
		const defects = result.cause.reasons
			.filter(Cause.isDieReason)
			.map((reason) => reason.defect);
		expect(defects).toHaveLength(3);
		expect(defects[0]).toBe(stopFailure);
		expect(defects.slice(1)).toEqual(
			dragCause.reasons.filter(Cause.isDieReason).map((reason) => reason.defect),
		);
	}
	expect(removeCanvasListener).toHaveBeenCalledWith("wheel", expect.any(Function));
	expect(removeWindowListener).toHaveBeenCalledWith("pointermove", expect.any(Function), true);
	const scale = mounted.stage.scale;
	mounted.wheelFn();
	expect(mounted.stage.scale).toBe(scale);
	const x = mounted.stage.x;
	mounted.screen.width += 100;
	mounted.resizeFn();
	expect(mounted.stage.x).toBe(x);
});
