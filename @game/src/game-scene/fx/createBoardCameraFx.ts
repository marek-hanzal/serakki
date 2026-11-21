// long-file: 1006 lines; one Board camera: pointer, wheel, keyboard, edge and external input, fit animation and bounded zoom/pan math drive one transform, navigation frame and listener lifetime.
import { BoardPanEvent } from "~/game-scene/constant/BoardPanEvent";
import { BoardEdgePanEvent } from "~/game-scene/constant/BoardEdgePanEvent";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { CameraCommandSchema } from "~/game-scene/schema/CameraCommandSchema";
import { Clock, Effect } from "effect";
import { match, P } from "ts-pattern";

import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { MainDragController } from "~/tile-interaction/type/MainDragController";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";

import { readBoardEdgePanFn } from "~/game-scene/fn/readBoardEdgePanFn";

interface Props {
	readonly application: SceneApplication;
	readonly drag: Pick<
		MainDragController,
		"cancelInteractionFx" | "refreshHoverAtFx" | "refreshPointerFx" | "setInteractionBlockedFx"
	>;
	readonly dragThreshold: number;
	readonly edgePan?: boolean;
	readonly fitPadding?: number;
	readonly surfaces: readonly [
		SurfaceLayout,
		...SurfaceLayout[],
	];
}

interface CameraInput extends CameraCommandSchema.Motion {
	readonly source: "keyboard" | "external";
}

interface CameraTransform {
	readonly x: number;
	readonly y: number;
	readonly scale: number;
}

interface KeyboardVelocity {
	readonly x: number;
	readonly y: number;
}

interface NavigationTransform extends CameraTransform {
	readonly keyboardVelocity?: KeyboardVelocity;
}

const readCameraEnvelopeFn = (
	firstSurface: SurfaceLayout,
	projectedBounds: ReadonlyArray<Pick<SurfaceLayout, "x" | "y" | "width" | "height">>,
) => {
	const left = Math.min(...projectedBounds.map(({ x }) => x));
	const top = Math.min(...projectedBounds.map(({ y }) => y));
	const right = Math.max(...projectedBounds.map(({ x, width }) => x + width));
	const bottom = Math.max(...projectedBounds.map(({ y, height }) => y + height));
	return {
		left,
		top,
		right,
		bottom,
		cameraSurface: {
			...firstSurface,
			x: left,
			y: top,
			width: right - left,
			height: bottom - top,
		},
	};
};

const readBoundedAxisFn = (
	position: number,
	start: number,
	size: number,
	viewport: number,
	travel: number,
) => {
	const center = (viewport - size) / 2 - start;
	// Keep at least half the smaller of the Board and viewport visible on this axis.
	const radius = Math.min(travel, Math.max(size, viewport) / 2);
	return Math.max(center - radius, Math.min(center + radius, position));
};

/** Both axes share half the longer projected Board dimension as their centered travel. */
const readBoundedTransformFn = (
	next: CameraTransform,
	board: SurfaceLayout,
	width: number,
	height: number,
): CameraTransform => {
	const travel = (Math.max(board.width, board.height) * next.scale) / 2;
	return {
		x: readBoundedAxisFn(next.x, board.x * next.scale, board.width * next.scale, width, travel),
		y: readBoundedAxisFn(
			next.y,
			board.y * next.scale,
			board.height * next.scale,
			height,
			travel,
		),
		scale: next.scale,
	};
};

const readKeyboardMotionFn = (
	current: CameraTransform,
	velocity: KeyboardVelocity,
	input: CameraInput,
	deltaMs: number,
) => {
	const responseMs = input.x === 0 && input.y === 0 ? 90 : 120;
	const decay = Math.exp(-deltaMs / responseMs);
	const nextVelocity = {
		x: input.x + (velocity.x - input.x) * decay,
		y: input.y + (velocity.y - input.y) * decay,
	};
	const stopped =
		input.x === 0 && input.y === 0 && Math.hypot(nextVelocity.x, nextVelocity.y) < 0.001;
	// Integrate the easing curve, so frame cadence changes neither travel nor response.
	const distance = (1200 * current.scale) / 1000;
	return {
		x:
			current.x -
			(input.x * deltaMs + (velocity.x - input.x) * responseMs * (1 - decay)) * distance,
		y:
			current.y -
			(input.y * deltaMs + (velocity.y - input.y) * responseMs * (1 - decay)) * distance,
		scale: current.scale,
		keyboardVelocity: stopped
			? {
					x: 0,
					y: 0,
				}
			: nextVelocity,
	};
};

const clampZoomScaleFn = (scale: number) => Math.max(0.08, Math.min(1.65, scale));

const readZoomFn = (
	current: CameraTransform,
	nextScale: number,
	anchor: {
		readonly x: number;
		readonly y: number;
	},
): CameraTransform => {
	// Recomputing an unchanged anchor can introduce rounding drift and wake an idle camera.
	if (nextScale === current.scale) return current;
	const ratio = nextScale / current.scale;
	return {
		x: anchor.x - (anchor.x - current.x) * ratio,
		y: anchor.y - (anchor.y - current.y) * ratio,
		scale: nextScale,
	};
};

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

/**
 * One camera transforms every canvas layer; actor and drop coordinates remain world-local.
 *
 * Input: pointer-anchored wheel/pinch zoom, right drag, WASD/arrows (also while dragging an Item or
 * zooming), edge navigation and `0` to fit. Keyboard and external analog direction share this one
 * movement owner. Keyboard motion accelerates smoothly, coasts briefly after release, keeps
 * diagonals at straight-line speed and slows screen travel when zoomed out. External analog
 * intensity sets speed immediately in any direction, independent of zoom. The external camera port
 * drives simultaneous pan/zoom, Board-relative framing (percentages select the view center), fit and
 * release; zero input holds the view and release restores ordinary navigation. Held keys take
 * priority and never resume a stale external command. Text editing and blocking overlays retire
 * movement.
 */
export const createBoardCameraFx = Effect.fn("createBoardCameraFx")(function* ({
	application,
	drag,
	dragThreshold,
	edgePan = true,
	fitPadding = 256,
	surfaces,
}: Props) {
	const animationDriver = yield* AnimationDriver;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const { view: stage, screen, frames, readCanvasPointFn } = application;
	const canvas = application.canvas;
	let keyboardSurface: Element | null = null;
	const clock = yield* Clock.Clock;
	let navigationPointer: {
		pointerId?: number;
		clientX: number;
		clientY: number;
	} | null = null;
	const panKeys = new Set<string>();
	let cameraInput: CameraInput | null = null;
	let wheelZoom: {
		remaining: number;
		readonly anchor: {
			readonly x: number;
			readonly y: number;
		};
	} | null = null;
	let keyboardVelocity: KeyboardVelocity = {
		x: 0,
		y: 0,
	};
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
	let width = screen.width;
	let height = screen.height;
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
	let { left, top, right, bottom, cameraSurface } = readCameraEnvelopeFn(
		surfaces[0],
		surfaces.map((surface) => application.readProjectedBoundsFn(surface)),
	);

	const invalidateFn = () => {
		runSyncFn(application.updateViewFx);
		runSyncFn(frames.invalidateFx);
	};
	const applyTransformFx = (requested: CameraTransform, directing = false) =>
		Effect.sync(() => {
			// The capture director retains its existing unrestricted canvas-pixel motion.
			const next = directing
				? requested
				: readBoundedTransformFn(requested, cameraSurface, width, height);
			stage.x = next.x;
			stage.y = next.y;
			stage.scale = next.scale;
			// Pointer refresh also raycasts Items, so it needs the new native camera matrices.
			invalidateFn();
			if (navigationPointer !== null) {
				const pointer = readCanvasPointFn(
					navigationPointer.clientX,
					navigationPointer.clientY,
				);
				if (pointer !== null)
					runSyncFn(
						drag.refreshPointerFx({
							pointerId: navigationPointer.pointerId,
							...pointer,
						}),
					);
			}
		});
	const stopNavigationFrameFn = () => {
		const cancelFn = cancelNavigationFrameFn;
		cancelNavigationFrameFn = null;
		runSyncFn(setEdgeDirectionFx(null));
		cancelFn?.();
	};
	const stopEdgePanFn = () => {
		edgePanAllowed = false;
		runSyncFn(setEdgeDirectionFx(null));
		if (cameraInput === null && wheelZoom === null) stopNavigationFrameFn();
	};
	const stopNavigationFn = () => {
		panKeys.clear();
		cameraInput = null;
		wheelZoom = null;
		keyboardVelocity = {
			x: 0,
			y: 0,
		};
		navigationPointer = null;
		edgePanAllowed = false;
		stopNavigationFrameFn();
	};
	const stepWheelZoomFx = (deltaMs: number) =>
		Effect.sync((): CameraTransform => {
			if (wheelZoom === null) return stage;
			// Keep the unapplied zoom as a ratio so it composes with pan and continuous zoom.
			const target = clampZoomScaleFn(stage.scale * Math.exp(wheelZoom.remaining));
			const remaining = Math.log(target / stage.scale) * Math.exp(-deltaMs / 45);
			const scale = Math.abs(remaining) < 0.001 ? target : target * Math.exp(-remaining);
			const next = readZoomFn(stage, scale, wheelZoom.anchor);
			if (next.scale === target) wheelZoom = null;
			else wheelZoom.remaining = Math.log(target / next.scale);
			return readBoundedTransformFn(next, cameraSurface, width, height);
		});
	const readNavigationTransformFx = (deltaMs: number, current: CameraTransform) =>
		Effect.sync((): NavigationTransform => {
			if (closed || blocked) return current;
			if (cameraInput !== null) {
				const distance = (1200 * deltaMs) / 1000;
				return match(cameraInput)
					.with(
						{
							source: "keyboard",
						},
						(input) => {
							// A right drag can reach a bound between frames; discard its stale outward momentum before easing inward.
							const continuing = readBoundedTransformFn(
								{
									...current,
									x: current.x - keyboardVelocity.x,
									y: current.y - keyboardVelocity.y,
								},
								cameraSurface,
								width,
								height,
							);
							keyboardVelocity = {
								x: continuing.x === current.x ? 0 : keyboardVelocity.x,
								y: continuing.y === current.y ? 0 : keyboardVelocity.y,
							};
							const requested = readKeyboardMotionFn(
								current,
								keyboardVelocity,
								input,
								deltaMs,
							);
							const next = readBoundedTransformFn(
								requested,
								cameraSurface,
								width,
								height,
							);
							// Retire outward velocity at contact, including contact on an exact endpoint.
							const continued = readBoundedTransformFn(
								{
									...next,
									x: next.x - requested.keyboardVelocity.x,
									y: next.y - requested.keyboardVelocity.y,
								},
								cameraSurface,
								width,
								height,
							);
							const nextVelocity = {
								x: continued.x === next.x ? 0 : requested.keyboardVelocity.x,
								y: continued.y === next.y ? 0 : requested.keyboardVelocity.y,
							};
							if (panKeys.size === 0 && nextVelocity.x === 0 && nextVelocity.y === 0)
								cameraInput = null;
							return {
								...next,
								keyboardVelocity: nextVelocity,
							};
						},
					)
					.with(
						{
							source: "external",
						},
						(input) => {
							const next =
								input.zoom === 0
									? current
									: readZoomFn(
											current,
											clampZoomScaleFn(
												current.scale *
													2 ** ((input.zoom * deltaMs) / 1000),
											),
											{
												x: input.anchor.x * width,
												y: input.anchor.y * height,
											},
										);
							return {
								x: next.x - input.x * distance,
								y: next.y - input.y * distance,
								scale: next.scale,
							};
						},
					)
					.exhaustive();
			}
			if (!edgePanAllowed || navigationPointer === null || pan !== null) return current;
			const pointer = readCanvasPointFn(navigationPointer.clientX, navigationPointer.clientY);
			if (pointer === null) return current;
			const next = readBoardEdgePanFn({
				width,
				height,
				x: current.x,
				y: current.y,
				pointerX: pointer.x,
				pointerY: pointer.y,
				deltaMs,
			});
			return readBoundedTransformFn(
				{
					...next,
					scale: current.scale,
				},
				cameraSurface,
				width,
				height,
			);
		});
	const navigationFrameFn = () => {
		cancelNavigationFrameFn = null;
		const now = Number(clock.monotonicTimeNanosUnsafe()) / 1_000_000;
		const deltaMs = Math.max(1, Math.min(50, now - navigationFrameTime));
		const current = runSyncFn(stepWheelZoomFx(deltaMs));
		const next = runSyncFn(readNavigationTransformFx(deltaMs, current));
		navigationFrameTime = now;
		const keyboardMotion = match(next)
			.with(
				{
					keyboardVelocity: P.select(P.nonNullable),
				},
				(velocity) => {
					keyboardVelocity = velocity;
					return true;
				},
			)
			.otherwise(() => false);
		const unchanged = next.x === stage.x && next.y === stage.y && next.scale === stage.scale;
		if (unchanged && wheelZoom === null) {
			stopNavigationFrameFn();
			return;
		}
		runSyncFn(
			setEdgeDirectionFx(
				cameraInput !== null || keyboardMotion
					? null
					: readEdgeDirectionFn(next.x - current.x, next.y - current.y),
			),
		);
		if (!unchanged) runSyncFn(applyTransformFx(next, cameraInput?.source === "external"));
		cancelNavigationFrameFn = runSyncFn(frames.scheduleFx(navigationFrameFn));
	};
	const startNavigationFn = () => {
		const next = runSyncFn(readNavigationTransformFx(1, stage));
		if (
			wheelZoom === null &&
			next.x === stage.x &&
			next.y === stage.y &&
			next.scale === stage.scale
		) {
			stopNavigationFrameFn();
			return;
		}
		runSyncFn(
			setEdgeDirectionFx(
				match(next)
					.with(
						{
							keyboardVelocity: P.nonNullable,
						},
						() => null,
					)
					.otherwise(() =>
						cameraInput !== null
							? null
							: readEdgeDirectionFn(next.x - stage.x, next.y - stage.y),
					),
			),
		);
		if (cancelNavigationFrameFn !== null) return;
		navigationFrameTime = Number(clock.monotonicTimeNanosUnsafe()) / 1_000_000;
		cancelNavigationFrameFn = runSyncFn(frames.scheduleFx(navigationFrameFn));
	};
	const setCameraInputFx = (
		input: CameraCommandSchema.Motion | null,
		source: CameraInput["source"],
	) =>
		Effect.sync(() => {
			if (closed || blocked) return;
			if (source === "external" && panKeys.size > 0) return;
			if (source === "external")
				keyboardVelocity = {
					x: 0,
					y: 0,
				};
			if (input === null)
				cameraInput =
					source === "keyboard" &&
					cameraInput?.source === "keyboard" &&
					(keyboardVelocity.x !== 0 || keyboardVelocity.y !== 0)
						? {
								...cameraInput,
								x: 0,
								y: 0,
							}
						: null;
			else {
				// Scale before taking the length so even large finite axes cannot overflow it.
				const maximum = Math.max(1, Math.abs(input.x), Math.abs(input.y));
				const x = input.x / maximum;
				const y = input.y / maximum;
				const length = Math.max(1, Math.hypot(x, y));
				cameraInput = {
					kind: "move",
					source,
					x: x / length,
					y: y / length,
					zoom: Math.max(-1, Math.min(1, input.zoom)),
					anchor: input.anchor,
				};
				if (source === "external" && x === 0 && y === 0 && cameraInput.zoom === 0)
					wheelZoom = null;
				stopFitFn();
			}
			startNavigationFn();
		});
	const holdCameraFx = setCameraInputFx(
		{
			kind: "move",
			x: 0,
			y: 0,
			zoom: 0,
			anchor: {
				x: 0.5,
				y: 0.5,
			},
		},
		"external",
	);
	const updateKeyboardInputFx = Effect.suspend(() =>
		setCameraInputFx(
			panKeys.size === 0
				? null
				: {
						kind: "move",
						x:
							Number(panKeys.has("d") || panKeys.has("arrowright")) -
							Number(panKeys.has("a") || panKeys.has("arrowleft")),
						y:
							Number(panKeys.has("s") || panKeys.has("arrowdown")) -
							Number(panKeys.has("w") || panKeys.has("arrowup")),
						zoom: 0,
						anchor: {
							x: 0.5,
							y: 0.5,
						},
					},
			"keyboard",
		),
	);
	const cameraInputFn = (event: Event) => {
		if (!(event instanceof CustomEvent)) return;
		const detail: unknown = event.detail;
		if (detail === null) {
			if (cameraInput?.source === "external") runSyncFn(setCameraInputFx(null, "external"));
			return;
		}
		const parsed = CameraCommandSchema.safeParse(detail);
		if (!parsed.success || !document.hasFocus() || document.hidden) return;
		if (closed || blocked) return;
		if (panKeys.size > 0 || pan !== null) return;
		// biome-ignore lint/plugin/review-if-heavy-block: Transport admission, active camera motion, and text focus independently gate remote camera shortcuts.
		if (document.activeElement?.closest("input, textarea, select, [contenteditable]")) return;
		match(parsed.data)
			.with(
				{
					kind: "move",
				},
				(input) => runSyncFn(setCameraInputFx(input, "external")),
			)
			.with(
				{
					kind: "pose",
				},
				(pose) => {
					const minX = Math.min(...surfaces.map((surface) => surface.x)),
						minY = Math.min(...surfaces.map((surface) => surface.y));
					const maxX = Math.max(...surfaces.map((surface) => surface.x + surface.width)),
						maxY = Math.max(...surfaces.map((surface) => surface.y + surface.height));
					const center = application.projectFn({
						x: minX + (maxX - minX) * pose.x,
						y: minY + (maxY - minY) * pose.y,
					});
					const next = {
						x: width / 2 - ((center.x - stage.x) / stage.scale) * pose.zoom,
						y: height / 2 - ((center.y - stage.y) / stage.scale) * pose.zoom,
						scale: pose.zoom,
					};
					if (
						![
							next.x,
							next.y,
							next.x / next.scale,
							next.y / next.scale,
						].every(Number.isFinite)
					)
						return;
					runSyncFn(holdCameraFx);
					runSyncFn(applyTransformFx(next, true));
				},
			)
			.with(
				{
					kind: "fit",
				},
				() => {
					runSyncFn(holdCameraFx);
					fitFn();
				},
			)
			.exhaustive();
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
		edgePanAllowed = edgePan;
		startNavigationFn();
	};
	const pointerLeaveFn = () => {
		navigationPointer = null;
		stopEdgePanFn();
	};
	const fitFn = (animate = false) => {
		stopFitFn();
		const scale = Math.min(
			width / (right - left + fitPadding),
			height / (bottom - top + fitPadding),
			1,
		);
		const x = (width - (right + left) * scale) / 2;
		const y = (height - (bottom + top) * scale) / 2;
		if (!animate) {
			runSyncFn(
				applyTransformFx({
					x,
					y,
					scale,
				}),
			);
			return;
		}
		const from = {
			x: stage.x,
			y: stage.y,
			scale: stage.scale,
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
					runSyncFn(
						applyTransformFx(
							{
								x: from.x + (x - from.x) * progress,
								y: from.y + (y - from.y) * progress,
								scale: from.scale + (scale - from.scale) * progress,
							},
							true,
						),
					);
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
	const trackKeyboardSurfaceFn = (event: Event) => {
		keyboardSurface =
			event.target instanceof Element
				? event.target.closest('[data-ui="BoardSurface"]')
				: null;
		if (
			keyboardSurface !== null &&
			!keyboardSurface.contains(canvas) &&
			cameraInput?.source === "keyboard"
		)
			stopNavigationFn();
	};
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
		const activeSurface =
			(keyboardSurface?.isConnected === true ? keyboardSurface : null) ??
			document.activeElement?.closest('[data-ui="BoardSurface"]');
		// Native input selects an exact scene; a lone Board also works before the first hover.
		if (
			activeSurface != null
				? !activeSurface.contains(canvas)
				: document.querySelectorAll('[data-ui="BoardSurface"] canvas').length !== 1
		)
			return;
		if (event.key === "0") {
			event.preventDefault();
			cancelFn();
			fitFn(true);
			return;
		}
		const key = event.key.toLowerCase();
		// biome-ignore lint/plugin/review-if-heavy-block: Keyboard handling gives recovery and reset their own actions before applying the pan-key allowlist.
		if (
			![
				"w",
				"a",
				"s",
				"d",
				"arrowup",
				"arrowleft",
				"arrowdown",
				"arrowright",
			].includes(key) ||
			(event.repeat && !panKeys.has(key))
		)
			return;
		event.preventDefault();
		panKeys.add(key);
		runSyncFn(updateKeyboardInputFx);
	};
	const keyUpFn = (event: KeyboardEvent) => {
		if (panKeys.delete(event.key.toLowerCase())) runSyncFn(updateKeyboardInputFx);
	};
	const focusInFn = (event: FocusEvent) => {
		trackKeyboardSurfaceFn(event);
		if (
			event.target instanceof Element &&
			event.target.closest("input, textarea, select, [contenteditable]")
		)
			stopNavigationFn();
	};
	const pointerDownFn = (event: PointerEvent) => {
		if (event.isPrimary) trackKeyboardSurfaceFn(event);
		stopEdgePanFn();
		const interactionUnavailable = closed || blocked || pan !== null;
		const pointerUnavailable =
			event.target !== canvas || event.button !== 2 || !event.isPrimary;
		if (interactionUnavailable || pointerUnavailable) return;
		if (cameraInput?.source === "external" || panKeys.size === 0) {
			cameraInput = null;
			keyboardVelocity = {
				x: 0,
				y: 0,
			};
			if (wheelZoom === null) stopNavigationFrameFn();
		}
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
		if (event.isPrimary) trackKeyboardSurfaceFn(event);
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
		pan.x = event.clientX;
		pan.y = event.clientY;
		runSyncFn(
			applyTransformFx({
				x: stage.x + pointer.x - previous.x,
				y: stage.y + pointer.y - previous.y,
				scale: stage.scale,
			}),
		);
	};
	const pointerUpFn = (event: PointerEvent) => {
		stopEdgePanFn();
		if (pan === null || event.pointerId !== pan.pointerId) return;
		if (event.type === "pointerup") pointerMoveFn(event);
		const wasDragging = pan?.phase === "dragging";
		if (wasDragging) event.stopImmediatePropagation();
		finishPanFn();
		stopEdgePanFn();
		if (event.type === "pointerup") {
			const pointer = readCanvasPointFn(event.clientX, event.clientY);
			if (pointer === null) return;
			if (wheelZoom !== null)
				navigationPointer = {
					pointerId: event.pointerId,
					clientX: event.clientX,
					clientY: event.clientY,
				};
			if (wasDragging) runSyncFn(drag.refreshHoverAtFx(pointer));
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
		const delta =
			event.deltaY *
			match(event.deltaMode)
				.with(1, () => 16)
				.with(2, () => height)
				.otherwise(() => 1);
		if (!Number.isFinite(delta) || delta === 0) return;
		const remaining = (wheelZoom?.remaining ?? 0) - delta * (event.ctrlKey ? 0.01 : 0.002);
		const target = clampZoomScaleFn(stage.scale * Math.exp(remaining));
		wheelZoom =
			target === stage.scale
				? null
				: {
						remaining: Math.log(target / stage.scale),
						anchor: pointer,
					};
		startNavigationFn();
	};
	const visibilityFn = () => {
		if (document.hidden) cancelFn();
	};
	const removeResizeFn = yield* application.addResizeListenerFx(() => {
		cancelFn();
		const x = stage.x + (screen.width - width) / 2;
		const y = stage.y + (screen.height - height) / 2;
		width = screen.width;
		height = screen.height;
		runSyncFn(
			applyTransformFx({
				x,
				y,
				scale: stage.scale,
			}),
		);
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
	canvas.addEventListener(CameraEvent, cameraInputFn);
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
				surfaces = nextSurfaces;
				({ left, top, right, bottom, cameraSurface } = readCameraEnvelopeFn(
					nextSurfaces[0],
					nextSurfaces.map((surface) => application.readProjectedBoundsFn(surface)),
				));
				runSyncFn(
					applyTransformFx({
						x: stage.x,
						y: stage.y,
						scale: stage.scale,
					}),
				);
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
				() => canvas.removeEventListener(CameraEvent, cameraInputFn),
				() => canvas.removeEventListener("wheel", wheelFn),
				() => document.removeEventListener("visibilitychange", visibilityFn),
			].reduce(
				(cleanupFx, detachFn) => cleanupFx.pipe(Effect.ensuring(Effect.sync(detachFn))),
				cancelFx,
			);
		}).pipe(Effect.uninterruptible),
	} satisfies createBoardCameraFx.Output;
});
