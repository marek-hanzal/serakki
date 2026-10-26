import { BoardPanEvent } from "~/game-scene/constant/BoardPanEvent";
import { BoardEdgePanEvent } from "~/game-scene/constant/BoardEdgePanEvent";
import { Clock, Effect } from "effect";
import { match } from "ts-pattern";
import { Rectangle } from "pixi.js";

import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";

import { readBoardEdgePanFn } from "~/game-scene/fn/readBoardEdgePanFn";

interface Props {
	readonly application: PixiApplicationOwner;
	readonly drag: {
		readonly cancelInteractionFx: Effect.Effect<void>;
		readonly refreshHoverAtFx: (pointer: {
			readonly x: number;
			readonly y: number;
		}) => Effect.Effect<void>;
		readonly refreshPointerFx?: (pointer: {
			readonly pointerId?: number;
			readonly x: number;
			readonly y: number;
		}) => Effect.Effect<void>;
		readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void>;
	};
	readonly dragThreshold: number;
	readonly surfaces: readonly [
		SurfaceLayout,
		...SurfaceLayout[],
	];
}

export namespace createBoardCameraFx {
	export interface Output {
		readonly cancelInteractionFx: Effect.Effect<void>;
		readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void>;
		readonly setSurfacesFx: (
			surfaces: Props["surfaces"],
			options: {
				readonly animate: boolean;
			},
		) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

const readEdgeDirectionFn = (x: number, y: number): BoardEdgePanEvent.Detail => {
	if (x === 0 && y === 0) return null;
	if (Math.abs(x) >= Math.abs(y)) return x > 0 ? "left" : "right";
	return y > 0 ? "up" : "down";
};

/** One camera transforms every canvas layer; actor and drop coordinates remain world-local. */
export const createBoardCameraFx = Effect.fn("createBoardCameraFx")(function* ({
	application,
	drag,
	dragThreshold,
	surfaces,
}: Props) {
	const animationDriver = yield* AnimationDriver;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const { app, stage, frames, readCanvasPointFn } = application;
	const canvas = app.canvas;
	const clock = yield* Clock.Clock;
	let navigationPointer: {
		pointerId?: number;
		clientX: number;
		clientY: number;
	} | null = null;
	const panKeys = new Set<string>();
	let edgePanAllowed = false;
	let cancelNavigationFrameFn: (() => void) | null = null;
	let navigationFrameTime = 0;
	let edgeDirection: BoardEdgePanEvent.Detail = null;
	const setEdgeDirectionFx = (direction: BoardEdgePanEvent.Detail) =>
		Effect.sync(() => {
			if (edgeDirection === direction) return;
			edgeDirection = direction;
			canvas.dispatchEvent(
				new CustomEvent<BoardEdgePanEvent.Detail>(BoardEdgePanEvent, {
					bubbles: true,
					detail: direction,
				}),
			);
		});
	let width = app.screen.width;
	let height = app.screen.height;
	let blocked = false;
	let fitAnimation: AnimationDriver.Control | null = null;
	let fitGeneration = 0;
	const stopFitFx = Effect.suspend(() => {
		fitGeneration += 1;
		const animation = fitAnimation;
		fitAnimation = null;
		return animation?.stopFx ?? Effect.void;
	});
	const stopFitFn = () => runSyncFn(stopFitFx);
	let closed = false;
	let pan: {
		readonly pointerId: number;
		phase: "pressed" | "dragging";
		x: number;
		y: number;
	} | null = null;
	let left = Math.min(...surfaces.map((surface) => surface.x));
	let top = Math.min(...surfaces.map((surface) => surface.y));
	let right = Math.max(...surfaces.map((surface) => surface.x + surface.width));
	let bottom = Math.max(...surfaces.map((surface) => surface.y + surface.height));

	let cameraSurface: SurfaceLayout = {
		...surfaces[0],
		x: left,
		y: top,
		width: right - left,
		height: bottom - top,
	};

	const invalidateFn = () => {
		// Pixi hitArea is local even though it covers the whole screen, including empty space.
		stage.hitArea = new Rectangle(
			-stage.x / stage.scale.x,
			-stage.y / stage.scale.y,
			width / stage.scale.x,
			height / stage.scale.y,
		);
		runSyncFn(frames.invalidateFx);
	};
	const stopNavigationFrameFn = () => {
		const cancelFn = cancelNavigationFrameFn;
		cancelNavigationFrameFn = null;
		runSyncFn(setEdgeDirectionFx(null));
		cancelFn?.();
	};
	const stopEdgePanFn = () => {
		edgePanAllowed = false;
		runSyncFn(setEdgeDirectionFx(null));
		if (panKeys.size === 0) stopNavigationFrameFn();
	};
	const stopNavigationFn = () => {
		panKeys.clear();
		navigationPointer = null;
		edgePanAllowed = false;
		stopNavigationFrameFn();
	};
	const readNavigationPositionFn = (deltaMs: number) => {
		if (closed || blocked) return null;
		if (panKeys.size > 0) {
			const x = Number(panKeys.has("a")) - Number(panKeys.has("d"));
			const y = Number(panKeys.has("w")) - Number(panKeys.has("s"));
			const length = Math.hypot(x, y);
			if (length === 0) return null;
			const distance = (1200 * deltaMs) / (1000 * length);
			return {
				x: stage.x + x * distance,
				y: stage.y + y * distance,
			};
		}
		if (!edgePanAllowed || navigationPointer === null || pan !== null) return null;
		const pointer = readCanvasPointFn(navigationPointer.clientX, navigationPointer.clientY);
		if (pointer === null) return null;
		return readBoardEdgePanFn({
			board: cameraSurface,
			width,
			height,
			x: stage.x,
			y: stage.y,
			scale: stage.scale.x,
			pointerX: pointer.x,
			pointerY: pointer.y,
			deltaMs,
		});
	};
	const navigationFrameFn = () => {
		cancelNavigationFrameFn = null;
		const now = Number(clock.monotonicTimeNanosUnsafe()) / 1_000_000;
		const next = readNavigationPositionFn(Math.max(1, Math.min(50, now - navigationFrameTime)));
		navigationFrameTime = now;
		if (next === null || (next.x === stage.x && next.y === stage.y)) {
			stopNavigationFrameFn();
			return;
		}
		runSyncFn(
			setEdgeDirectionFx(
				panKeys.size > 0 ? null : readEdgeDirectionFn(next.x - stage.x, next.y - stage.y),
			),
		);
		stage.position.set(next.x, next.y);
		if (navigationPointer !== null && drag.refreshPointerFx !== undefined) {
			const pointer = readCanvasPointFn(navigationPointer.clientX, navigationPointer.clientY);
			if (pointer !== null)
				runSyncFn(
					drag.refreshPointerFx({
						pointerId: navigationPointer.pointerId,
						...pointer,
					}),
				);
		}
		invalidateFn();
		cancelNavigationFrameFn = runSyncFn(frames.scheduleFx(navigationFrameFn));
	};
	const startNavigationFn = () => {
		const next = readNavigationPositionFn(1);
		if (next === null || (next.x === stage.x && next.y === stage.y)) {
			stopNavigationFrameFn();
			return;
		}
		runSyncFn(
			setEdgeDirectionFx(
				panKeys.size > 0 ? null : readEdgeDirectionFn(next.x - stage.x, next.y - stage.y),
			),
		);
		if (cancelNavigationFrameFn !== null) return;
		navigationFrameTime = Number(clock.monotonicTimeNanosUnsafe()) / 1_000_000;
		cancelNavigationFrameFn = runSyncFn(frames.scheduleFx(navigationFrameFn));
	};
	const trackEdgePointerFn = (event: PointerEvent) => {
		const interactionUnavailable = blocked || closed || pan !== null;
		const pointerUnavailable =
			event.target !== canvas || (event.buttons & ~1) !== 0 || !event.isPrimary;
		if (interactionUnavailable || pointerUnavailable) {
			navigationPointer = null;
			stopEdgePanFn();
			return;
		}
		if (fitAnimation !== null) return;
		navigationPointer = {
			pointerId: event.pointerId,
			clientX: event.clientX,
			clientY: event.clientY,
		};
		edgePanAllowed = true;
		startNavigationFn();
	};
	const pointerLeaveFn = () => {
		navigationPointer = null;
		stopEdgePanFn();
	};
	const fitFn = (animate = false) => {
		stopFitFn();
		const scale = Math.min(width / (right - left + 256), height / (bottom - top + 256), 1);
		const x = (width - (right + left) * scale) / 2;
		const y = (height - (bottom + top) * scale) / 2;
		if (!animate) {
			stage.scale.set(scale);
			stage.position.set(x, y);
			invalidateFn();
			return;
		}
		const from = {
			x: stage.x,
			y: stage.y,
			scale: stage.scale.x,
		};
		const generation = fitGeneration;
		fitAnimation = runSyncFn(
			animationDriver.startTweenFx({
				from: 0,
				to: 1,
				durationMs: 650,
				curve: {
					kind: "ease-in-out",
				},
				onCompleteFn: () => {
					if (generation === fitGeneration) fitAnimation = null;
				},
				onUpdateFn: (progress) => {
					if (closed || generation !== fitGeneration) return;
					stage.scale.set(from.scale + (scale - from.scale) * progress);
					stage.position.set(
						from.x + (x - from.x) * progress,
						from.y + (y - from.y) * progress,
					);
					invalidateFn();
				},
			}),
		);
	};
	const updateInteractionFx = Effect.suspend(() => {
		const panning = pan?.phase === "dragging";
		return drag.setInteractionBlockedFx(blocked || panning);
	});
	const updateInteractionFn = () => runSyncFn(updateInteractionFx);
	const finishPanFx = Effect.sync(() => {
		const previous = pan;
		pan = null;
		if (previous?.phase === "dragging")
			canvas.dispatchEvent(
				new CustomEvent(BoardPanEvent, {
					bubbles: true,
					detail: false,
				}),
			);
		if (previous !== null && canvas.hasPointerCapture(previous.pointerId)) {
			canvas.releasePointerCapture(previous.pointerId);
		}
	}).pipe(Effect.ensuring(updateInteractionFx));
	const finishPanFn = () => runSyncFn(finishPanFx);
	const cancelFx = stopFitFx.pipe(
		Effect.ensuring(Effect.sync(stopNavigationFn)),
		Effect.ensuring(finishPanFx),
		Effect.ensuring(drag.cancelInteractionFx),
	);
	const cancelFn = () => runSyncFn(cancelFx);
	const keyDownFn = (event: KeyboardEvent) => {
		if (closed || blocked || event.defaultPrevented) return;
		if (event.altKey || event.ctrlKey || event.metaKey) {
			stopNavigationFn();
			return;
		}
		if (
			event.target instanceof Element &&
			event.target.closest("input, textarea, select, [contenteditable]")
		) {
			stopNavigationFn();
			return;
		}
		if (event.key === "0") {
			event.preventDefault();
			cancelFn();
			fitFn();
			return;
		}
		const key = event.key.toLowerCase();
		if (
			![
				"w",
				"a",
				"s",
				"d",
			].includes(key) ||
			(event.repeat && !panKeys.has(key))
		)
			return;
		event.preventDefault();
		stopFitFn();
		panKeys.add(key);
		startNavigationFn();
	};
	const keyUpFn = (event: KeyboardEvent) => {
		if (panKeys.delete(event.key.toLowerCase())) startNavigationFn();
	};
	const focusInFn = (event: FocusEvent) => {
		if (
			event.target instanceof Element &&
			event.target.closest("input, textarea, select, [contenteditable]")
		)
			stopNavigationFn();
	};
	const pointerDownFn = (event: PointerEvent) => {
		stopEdgePanFn();
		const interactionUnavailable = closed || blocked || pan !== null;
		const pointerUnavailable =
			event.target !== canvas || event.button !== 2 || !event.isPrimary;
		if (interactionUnavailable || pointerUnavailable) return;
		stopFitFn();
		pan = {
			phase: "pressed",
			pointerId: event.pointerId,
			x: event.clientX,
			y: event.clientY,
		};
		canvas.setPointerCapture(event.pointerId);
		updateInteractionFn();
	};
	const pointerMoveFn = (event: PointerEvent) => {
		trackEdgePointerFn(event);
		if (pan === null || event.pointerId !== pan.pointerId) return;
		if (pan.phase === "pressed") {
			if (Math.hypot(event.clientX - pan.x, event.clientY - pan.y) < dragThreshold) return;
			// Claim the right button only after the pan threshold; a short click stays inert.
			pan.phase = "dragging";
			canvas.dispatchEvent(
				new CustomEvent(BoardPanEvent, {
					bubbles: true,
					detail: true,
				}),
			);
			updateInteractionFn();
			canvas.setPointerCapture(event.pointerId);
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		const previous = readCanvasPointFn(pan.x, pan.y);
		const pointer = readCanvasPointFn(event.clientX, event.clientY);
		if (previous === null || pointer === null) return;
		stage.x += pointer.x - previous.x;
		stage.y += pointer.y - previous.y;
		pan.x = event.clientX;
		pan.y = event.clientY;
		invalidateFn();
	};
	const pointerUpFn = (event: PointerEvent) => {
		stopEdgePanFn();
		if (pan === null || event.pointerId !== pan.pointerId) return;
		if (event.type === "pointerup") pointerMoveFn(event);
		const wasDragging = pan?.phase === "dragging";
		if (wasDragging) event.stopImmediatePropagation();
		finishPanFn();
		stopEdgePanFn();
		if (wasDragging && event.type === "pointerup") {
			const pointer = readCanvasPointFn(event.clientX, event.clientY);
			if (pointer !== null) runSyncFn(drag.refreshHoverAtFx(pointer));
		}
	};
	const wheelFn = (event: WheelEvent) => {
		if (closed || blocked) return;
		stopFitFn();
		stopEdgePanFn();
		event.preventDefault();
		const pointer = readCanvasPointFn(event.clientX, event.clientY);
		if (pointer === null) return;
		navigationPointer = {
			pointerId: navigationPointer?.pointerId,
			clientX: event.clientX,
			clientY: event.clientY,
		};
		const { x, y } = pointer;
		const delta =
			event.deltaY *
			match(event.deltaMode)
				.with(1, () => 16)
				.with(2, () => height)
				.otherwise(() => 1);
		const nextScale = Math.max(
			0.08,
			Math.min(1.65, stage.scale.x * Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.002))),
		);
		const ratio = nextScale / stage.scale.x;
		stage.position.set(x - (x - stage.x) * ratio, y - (y - stage.y) * ratio);
		stage.scale.set(nextScale);
		if (drag.refreshPointerFx !== undefined) {
			runSyncFn(
				drag.refreshPointerFx({
					x,
					y,
				}),
			);
		}
		invalidateFn();
	};
	const visibilityFn = () => {
		if (document.hidden) cancelFn();
	};
	const removeResizeFn = yield* application.addResizeListenerFx(() => {
		cancelFn();
		stage.x += (app.screen.width - width) / 2;
		stage.y += (app.screen.height - height) / 2;
		width = app.screen.width;
		height = app.screen.height;
		invalidateFn();
	});
	window.addEventListener("keydown", keyDownFn);
	window.addEventListener("keyup", keyUpFn, true);
	window.addEventListener("focusin", focusInFn, true);
	window.addEventListener("blur", cancelFn);
	window.addEventListener("pointerdown", pointerDownFn, true);
	window.addEventListener("pointermove", pointerMoveFn, true);
	window.addEventListener("pointerup", pointerUpFn, true);
	window.addEventListener("pointercancel", pointerUpFn, true);
	canvas.addEventListener("pointerleave", pointerLeaveFn);
	canvas.addEventListener("lostpointercapture", pointerUpFn);
	canvas.addEventListener("wheel", wheelFn, {
		passive: false,
	});
	document.addEventListener("visibilitychange", visibilityFn);
	fitFn();

	return {
		cancelInteractionFx: cancelFx,
		setSurfacesFx: (nextSurfaces, options) =>
			Effect.sync(() => {
				cancelFn();
				left = Math.min(...nextSurfaces.map((surface) => surface.x));
				top = Math.min(...nextSurfaces.map((surface) => surface.y));
				right = Math.max(...nextSurfaces.map((surface) => surface.x + surface.width));
				bottom = Math.max(...nextSurfaces.map((surface) => surface.y + surface.height));
				cameraSurface = {
					...nextSurfaces[0],
					x: left,
					y: top,
					width: right - left,
					height: bottom - top,
				};
				fitFn(options.animate);
			}),
		setInteractionBlockedFx: (nextBlocked: boolean) =>
			Effect.sync(() => {
				if (blocked === nextBlocked) return;
				blocked = nextBlocked;
				if (blocked) cancelFn();
				else updateInteractionFn();
			}),
		closeFx: Effect.suspend(() => {
			if (closed) return Effect.void;
			closed = true;
			return [
				removeResizeFn,
				() => window.removeEventListener("keydown", keyDownFn),
				() => window.removeEventListener("keyup", keyUpFn, true),
				() => window.removeEventListener("focusin", focusInFn, true),
				() => window.removeEventListener("blur", cancelFn),
				() => window.removeEventListener("pointerdown", pointerDownFn, true),
				() => window.removeEventListener("pointermove", pointerMoveFn, true),
				() => window.removeEventListener("pointerup", pointerUpFn, true),
				() => window.removeEventListener("pointercancel", pointerUpFn, true),
				() => canvas.removeEventListener("pointerleave", pointerLeaveFn),
				() => canvas.removeEventListener("lostpointercapture", pointerUpFn),
				() => canvas.removeEventListener("wheel", wheelFn),
				() => document.removeEventListener("visibilitychange", visibilityFn),
			].reduce(
				(cleanupFx, detachFn) => cleanupFx.pipe(Effect.ensuring(Effect.sync(detachFn))),
				cancelFx,
			);
		}).pipe(Effect.uninterruptible),
	} satisfies createBoardCameraFx.Output;
});
