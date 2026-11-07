import { createMainDragAssistanceFx } from "~/tile-interaction/fx/createMainDragAssistanceFx";
import type { MainDragController } from "~/tile-interaction/type/MainDragController";
import { Cause, Effect, Exit, Option } from "effect";
import { match } from "ts-pattern";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { CursorGrabMotion } from "~/tile-interaction/type/CursorGrabMotion";
import type { DropSubmission } from "~/tile-interaction/type/DropSubmission";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { createMainDragPreviewFx } from "~/tile-interaction/fx/createMainDragPreviewFx";
import { createPointerFrameSamplerFx } from "~/tile-interaction/fx/createPointerFrameSamplerFx";
import { setDraggedActorPoseFx } from "~/tile-interaction/fx/setDraggedActorPoseFx";
import { settleDraggedActorFx } from "~/tile-interaction/fx/settleDraggedActorFx";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";
import type { DragOriginGhosts } from "~/tile-interaction/type/DragOriginGhosts";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import { ItemHoverEvent } from "~/tile-interaction/constant/ItemHoverEvent";
import { readItemHoverKindFn } from "~/tile-interaction/fn/readItemHoverKindFn";

interface Props {
	readonly application: SceneApplication;
	readonly cursorGrab: CursorGrabMotion;
	readonly dragThreshold: number;
	readonly dragOriginGhosts: DragOriginGhosts;
	readonly dropSubmission: DropSubmission;
	readonly game: GameEngine;
	readonly isTravelingFx: (actor: TileActor) => Effect.Effect<boolean, never, never>;
	readonly onActivateFn: (
		item: TileActorItem,
		intent: MainActivationIntent,
		origin: HTMLElement,
	) => void | PromiseLike<void>;
	readonly surface: MainInteractionSurface;
}

interface ActiveDrag extends createMainDragPreviewFx.State {
	readonly activationIntent: MainActivationIntent;
	readonly pointerId: number;
	readonly pressX: number;
	readonly pressY: number;
	readonly pressScreenX: number;
	readonly pressScreenY: number;
	readonly startX: number;
	readonly startY: number;
	lastPointerX: number;
	lastPointerY: number;
	phase: "dragging" | "pressed";
}

/** Hover previews a left press using the same modifier precedence as actual activation. */
const readActivationIntentFn = (
	event: Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey" | "metaKey">,
	button = 0,
): MainActivationIntent =>
	match({
		button,
		ctrlKey: event.ctrlKey,
		shiftKey: event.shiftKey,
		altKey: event.altKey,
		metaKey: event.metaKey,
	})
		.returnType<MainActivationIntent>()
		.with(
			{
				button: 1,
			},
			() => "primary",
		)
		.with(
			{
				button: 0,
				ctrlKey: true,
				altKey: false,
				metaKey: false,
			},
			() => "fill-default-line-queue",
		)
		.with(
			{
				button: 0,
				shiftKey: true,
				ctrlKey: false,
				altKey: false,
				metaKey: false,
			},
			() => "primary",
		)
		.otherwise(() => "detail");

/**
 * Owns one main-scene pointer gesture from press through activation or drop release.
 *
 * Press-time identity anchors the gesture. The Worker owns the pending item interaction, movement hold and canonical validation;
 * the scene retains its interaction ID and the local pointer/pixel state.
 * Geometry drives presentation only; the engine preview and command remain the authority for
 * every drop outcome. A submitted drop retains only its exact source actor and immediately
 * releases the scene-wide gesture slot.
 */
export const createMainDragControllerFx = Effect.fn("createMainDragControllerFx")(function* ({
	application,
	cursorGrab,
	dragThreshold,
	dragOriginGhosts,
	dropSubmission,
	game,
	isTravelingFx,
	onActivateFn,
	surface,
}: Props) {
	const actorStore = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const runPromiseFn = Effect.runPromiseWith(context);
	let activeDrag: ActiveDrag | null = null;
	const assistance = yield* createMainDragAssistanceFx({
		game,
		readInteractionIdFn: () =>
			activeDrag?.phase === "dragging" ? activeDrag.interactionId : null,
	});
	const clearActiveDragFx = Effect.sync(() => {
		const dragging = activeDrag?.phase === "dragging";
		activeDrag = null;
		runSyncFn(assistance.refreshFx);
		if (dragging) {
			// Publish the release target before retiring the gesture that masks it.
			try {
				refreshHoverAtPointerFn();
			} finally {
				application.canvas.dispatchEvent(
					new CustomEvent<ItemDragEvent.Detail>(ItemDragEvent, {
						bubbles: true,
						detail: null,
					}),
				);
			}
		}
	});
	let closed = false;
	let interactionBlocked = false;
	let thresholdCrossed = false;
	let hoveredActor: TileActor | null = null;
	let hoverKind: ItemHoverEvent.Detail = null;
	let hoverIntent: MainActivationIntent = "detail";
	const publishHoverFx = (actor: TileActor | null) =>
		Effect.sync(() => {
			const kind = actor === null ? null : readItemHoverKindFn(actor.item, hoverIntent);
			if (hoverKind === kind) return;
			hoverKind = kind;
			application.canvas.dispatchEvent(
				new CustomEvent<ItemHoverEvent.Detail>(ItemHoverEvent, {
					bubbles: true,
					detail: kind,
				}),
			);
		});
	let hoverPointer: {
		x: number;
		y: number;
	} | null = null;

	const dragPreview = yield* createMainDragPreviewFx({
		game,
		isSwapPendingFx: dropSubmission.isSwapPendingFx,
		surface,
	});
	const pointerSampler = yield* createPointerFrameSamplerFx({
		onApplyFn: (sample) => applyPointerMoveSafelyFn(sample),
	});

	const isMovingFn = (actor: TileActor) =>
		runSyncFn(isTravelingFx(actor)) ||
		runSyncFn(animator.isChannelActiveFx(actor, "pose")) ||
		runSyncFn(dropSubmission.isSwapPendingFx(actor));

	const animateHoverScaleFn = (actor: TileActor, scale: number) => {
		if (actor.closed) return;
		runSyncFn(
			animator.animateFx({
				actor,
				channel: "hover-scale",
				curve: {
					kind: "spring",
					bounce: 0,
				},
				toScale: scale,
				durationMs: 220,
			}),
		);
	};

	const setHoveredActorFn = (
		actor: TileActor | null,
		cursorActor = actor,
		target: MainInteractionSurface.DropTarget | null = null,
	) => {
		const previous = hoveredActor;
		hoveredActor = actor;
		// Once dragging starts, its preview exclusively owns the same physical marker.
		if (activeDrag?.phase !== "dragging") runSyncFn(surface.renderHoverFeedbackFx(target));
		runSyncFn(publishHoverFx(cursorActor));
		if (previous === actor) return;
		for (const [target, scale] of [
			[
				previous,
				1,
			],
			[
				actor,
				1.08,
			],
		] as const) {
			if (target === null) continue;
			animateHoverScaleFn(target, scale);
		}
	};

	const readPointerPointFn = (event: PointerEvent) =>
		application.readCanvasPointFn(event.clientX, event.clientY) ?? {
			x: Number.NaN,
			y: Number.NaN,
		};
	const readHitActorFn = (pointer: { readonly x: number; readonly y: number }) =>
		runSyncFn(surface.readHitActorFx(pointer));

	const isTargetMovingFn = (facts: MainInteractionSurface.TargetFacts) => {
		if (facts.occupant === null) return false;
		const actor = actorStore.actors.get(facts.occupant.id);
		return actor !== undefined && isMovingFn(actor);
	};
	const refreshHoverAtPointerFn = () => {
		if (closed || interactionBlocked || activeDrag !== null || hoverPointer === null) return;
		// An explicit camera, projection or modifier refresh supersedes queued idle movement.
		runSyncFn(pointerSampler.cancelFx);
		const pointer = hoverPointer;
		if (
			pointer.x < 0 ||
			pointer.y < 0 ||
			pointer.x > application.screen.width ||
			pointer.y > application.screen.height
		) {
			setHoveredActorFn(null);
			return;
		}
		const point = application.unprojectFn(pointer);
		const hitActor = readHitActorFn(pointer);
		const facts = runSyncFn(surface.readTargetFactsFx(point.x, point.y, hitActor));
		const actor =
			hitActor ??
			(facts.occupant === null ? null : (actorStore.actors.get(facts.occupant.id) ?? null));
		setHoveredActorFn(
			actor !== null &&
				!actor.dragging &&
				!isMovingFn(actor) &&
				!runSyncFn(dropSubmission.isPendingActorFx(actor.item.id))
				? actor
				: null,
			// The canonical target selects the cursor while its artwork is still settling.
			// Scale feedback and input admission continue to wait for the physical actor.
			actor,
			facts.target,
		);
	};

	const settleActorFn = (actor: TileActor) => {
		runSyncFn(
			settleDraggedActorFx({
				actor,
				animator,
				onCompleteFn: () => {
					runSyncFn(dragOriginGhosts.settleFx(actor));
					refreshHoverAtPointerFn();
				},
				surface,
			}),
		);
	};

	const releaseDragPointerFn = (pointerId: number) => {
		try {
			application.canvas.releasePointerCapture(pointerId);
		} catch {
			// Capture may already be released by the browser.
		}
	};

	const cancelGestureFn = (drag: ActiveDrag) => {
		if (drag.interactionId === null) return;
		// The Worker owns hold release even after this scene retires. Fatal transport failures
		// are supervised by the session; a retired gesture is an ordinary cancellation result.
		void game
			.requestFn({
				op: "interaction.cancel",
				payload: {
					interactionId: drag.interactionId,
				},
			})
			.catch(() => undefined);
	};

	const cancelDragFn = (drag: ActiveDrag) => {
		setHoveredActorFn(null);
		runSyncFn(clearActiveDragFx);
		cancelGestureFn(drag);
		runSyncFn(dragPreview.clearTargetFx);
		runSyncFn(pointerSampler.cancelFx);
		releaseDragPointerFn(drag.pointerId);
		runSyncFn(surface.renderDropFeedbackFx(null, null));
		runSyncFn(cursorGrab.finishFx(drag.actor));
		settleActorFn(drag.actor);
	};

	const cancelInteractionFn = () => {
		setHoveredActorFn(null);
		if (activeDrag === null) {
			runSyncFn(pointerSampler.cancelFx);
			return;
		}
		cancelDragFn(activeDrag);
	};
	const detachActorListenersFx = (actor: TileActor) =>
		Effect.sync(() => {
			actor.onPointerDownFn = null;
		});

	const detachActorFn = (actor: TileActor, preservePose: boolean) => {
		if (hoveredActor === actor) setHoveredActorFn(null);
		else if (actor.hoverLayer.scale.x !== 1) animateHoverScaleFn(actor, 1);
		runSyncFn(dragPreview.detachTargetFx(actor, preservePose));
		runSyncFn(detachActorListenersFx(actor));
		if (activeDrag?.actor !== actor) {
			runSyncFn(dragOriginGhosts.settleFx(actor));
			return;
		}
		runSyncFn(pointerSampler.cancelFx);
		const drag = activeDrag;
		runSyncFn(clearActiveDragFx);
		cancelGestureFn(drag);
		runSyncFn(dragPreview.clearTargetFx);
		releaseDragPointerFn(drag.pointerId);
		runSyncFn(surface.renderDropFeedbackFx(null, null));
		runSyncFn(cursorGrab.finishFx(actor));
		actor.dragging = false;
		runSyncFn(dragOriginGhosts.settleFx(actor));
	};

	const applyPointerMoveFn = (sample: createPointerFrameSamplerFx.Sample) => {
		const drag = activeDrag;
		if (drag === null) {
			// Idle samples share the gesture's frame slot, but pick from the latest canvas pointer.
			refreshHoverAtPointerFn();
			return;
		}
		if (sample.pointerId !== drag.pointerId) return;
		// Keep the latest pixel sample while Worker admission and semantic preview settle.
		drag.lastPointerX = sample.x;
		drag.lastPointerY = sample.y;
		const previousPhase = drag.phase;
		const previousKind = drag.previewKind;
		const offsetX = sample.x - drag.pressX;
		const offsetY = sample.y - drag.pressY;
		const cursorGrabPointer = {
			x: drag.pressX,
			y: drag.pressY,
		};
		if (drag.phase === "pressed" && isMovingFn(drag.actor)) {
			setHoveredActorFn(null);
			runSyncFn(clearActiveDragFx);
			releaseDragPointerFn(drag.pointerId);
			return;
		}
		if (drag.phase === "pressed") {
			if (!thresholdCrossed) return;
			const sourceItem = runSyncFn(dragPreview.readCurrentSourceFx(drag));
			if (sourceItem === null) {
				runSyncFn(clearActiveDragFx);
				releaseDragPointerFn(drag.pointerId);
				refreshHoverAtPointerFn();
				return;
			}
			drag.phase = "dragging";
			drag.actor.dragging = true;
			const board = game.getViewFn().view.board;
			if (board === null) {
				cancelDragFn(drag);
				return;
			}
			drag.interactionId = game.allocateInteractionIdFn();
			void game
				.requestFn({
					op: "interaction.start",
					payload: {
						interactionId: drag.interactionId,
						origin: {
							kind: "board",
							boardEpoch: board.boardEpoch,
						},
						source: {
							itemId: sourceItem.id,
							itemUid: sourceItem.itemUid,
							location: sourceItem.location,
						},
					},
				})
				.then(
					({ accepted }) => {
						if (!closed && activeDrag === drag && !accepted) cancelDragFn(drag);
					},
					() => {
						if (!closed && activeDrag === drag) cancelDragFn(drag);
					},
				);
			runSyncFn(dragOriginGhosts.beginFx(drag.actor));
			surface.transientActorLayer.add(drag.actor.container);
			drag.actor.container.renderOrder = 10_000;
			runSyncFn(animator.cancelChannelFx(drag.actor, "pose"));
			runSyncFn(cursorGrab.startFx(drag.actor, cursorGrabPointer));
			runSyncFn(assistance.refreshFx);
		}
		runSyncFn(
			setDraggedActorPoseFx({
				actor: drag.actor,
				animator,
				x: drag.startX + offsetX,
				y: drag.startY + offsetY,
			}),
		);
		const facts = runSyncFn(surface.readTargetFactsFx(sample.x, sample.y));
		const targetFacts: MainInteractionSurface.TargetFacts = isTargetMovingFn(facts)
			? {
					commandTarget: null,
					occupant: null,
					stableKey: `moving:${facts.stableKey}`,
					target: null,
				}
			: facts;
		const sourceItem = runSyncFn(
			dragPreview.previewTargetFx({
				drag,
				targetFacts,
			}),
		);
		if (sourceItem === null) {
			cancelDragFn(drag);
			return;
		}
		// biome-ignore lint/plugin/review-if-heavy-block: Idle/gesture admission, current-source validation, target preview and feedback publication are ordered boundaries, not variants of one decision.
		if (previousPhase === "pressed" || previousKind !== drag.previewKind)
			application.canvas.dispatchEvent(
				new CustomEvent<ItemDragEvent.Detail>(ItemDragEvent, {
					bubbles: true,
					detail: drag.previewKind ?? "drag",
				}),
			);
		if (previousPhase === "pressed") setHoveredActorFn(null);
	};

	const recordThresholdCrossingFn = (
		pointerId: number,
		pointer: {
			readonly x: number;
			readonly y: number;
		},
	) => {
		const drag = activeDrag;
		if (
			thresholdCrossed ||
			drag === null ||
			drag.pointerId !== pointerId ||
			drag.phase !== "pressed"
		)
			return;
		// Keep admission in original screen coordinates: a world round-trip can round an exact
		// threshold below the drag threshold and mistake a held left gesture for a click.
		thresholdCrossed =
			Math.hypot(pointer.x - drag.pressScreenX, pointer.y - drag.pressScreenY) >=
			dragThreshold;
	};

	const recoverPointerFailureFn = (cause: unknown, fallbackDrag?: ActiveDrag) => {
		// Retirement must not retry the target read that may have failed.
		hoverPointer = null;
		const drag = activeDrag ?? fallbackDrag ?? null;
		if (drag !== null) {
			try {
				cancelDragFn(drag);
			} catch {
				runSyncFn(pointerSampler.cancelFx);
				runSyncFn(clearActiveDragFx);
				drag.actor.dragging = false;
			}
		} else {
			runSyncFn(pointerSampler.cancelFx);
		}
		game.reportCriticalFailureFn("game-presentation", cause);
	};

	const applyPointerMoveSafelyFn = (sample: createPointerFrameSamplerFx.Sample) => {
		try {
			applyPointerMoveFn(sample);
		} catch (cause) {
			recoverPointerFailureFn(cause);
		}
	};

	const onPointerMoveFn = (event: PointerEvent) => {
		hoverIntent = readActivationIntentFn(event);
		const pointer = readPointerPointFn(event);
		hoverPointer = {
			x: pointer.x,
			y: pointer.y,
		};
		const drag = activeDrag;
		if (closed || interactionBlocked) return;
		if (drag !== null && event.pointerId !== drag.pointerId) return;
		const point = application.unprojectFn(pointer);
		const sample = {
			pointerId: event.pointerId,
			x: point.x,
			y: point.y,
		};
		if (drag !== null) recordThresholdCrossingFn(event.pointerId, pointer);
		runSyncFn(pointerSampler.scheduleFx(sample));
	};

	const finishPointerFn = (event: PointerEvent) => {
		hoverIntent = readActivationIntentFn(event);
		const pointer = readPointerPointFn(event);
		hoverPointer = {
			x: pointer.x,
			y: pointer.y,
		};
		const pendingDrag = activeDrag;
		if (pendingDrag === null || event.pointerId !== pendingDrag.pointerId) {
			return;
		}
		const point = application.unprojectFn(pointer);
		const releaseSample = {
			pointerId: event.pointerId,
			x: point.x,
			y: point.y,
		};
		recordThresholdCrossingFn(event.pointerId, pointer);
		runSyncFn(pointerSampler.flushFx(releaseSample));
		const drag = activeDrag;
		if (drag === null || event.pointerId !== drag.pointerId) return;
		releaseDragPointerFn(event.pointerId);
		if (drag.phase === "pressed") {
			runSyncFn(clearActiveDragFx);
			refreshHoverAtPointerFn();
			if (runSyncFn(dragPreview.readCurrentSourceFx(drag)) === null) return;
			void Promise.resolve()
				.then(() => {
					if (closed || interactionBlocked) return;
					const currentItem = runSyncFn(dragPreview.readCurrentSourceFx(drag));
					if (currentItem === null || isMovingFn(drag.actor)) return;
					return onActivateFn(currentItem, drag.activationIntent, application.canvas);
				})
				.catch((cause) => {
					if (closed) return;
					game.reportCriticalFailureFn("game-presentation", cause);
				});
			return;
		}
		try {
			const targetFacts = runSyncFn(surface.readTargetFactsFx(point.x, point.y));
			if (isTargetMovingFn(targetFacts) || targetFacts.commandTarget === null) {
				cancelDragFn(drag);
				return;
			}
			// Canonical state may have changed beneath a held pointer while the target
			// coordinates stayed stable. Freeze fresh release-time preview facts.
			const sourceItem = runSyncFn(
				dragPreview.previewTargetFx({
					drag,
					targetFacts,
				}),
			);
			if (sourceItem === null || drag.interactionId === null) {
				cancelDragFn(drag);
				return;
			}
			runSyncFn(clearActiveDragFx);
			const swapTarget = runSyncFn(dragPreview.releaseTargetFx);
			runSyncFn(
				dropSubmission.submitFx({
					actor: drag.actor,
					interactionId: drag.interactionId,
					commandTarget: targetFacts.commandTarget,
					onReturnSettledFn: () => {
						runSyncFn(dragOriginGhosts.settleFx(drag.actor));
						refreshHoverAtPointerFn();
					},
					sourceItem,
					swapTarget,
				}),
			);
			refreshHoverAtPointerFn();
		} catch (cause) {
			recoverPointerFailureFn(cause, drag);
		}
	};

	const cancelPointerFn = (event: PointerEvent) => {
		const drag = activeDrag;
		if (drag === null || event.pointerId !== drag.pointerId) {
			return;
		}
		cancelDragFn(drag);
	};

	const removeDraggedItemFn = (event: KeyboardEvent) => {
		if (closed || event.repeat) return;
		if (event.key !== "Backspace" && event.key !== "Delete") return;
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		if (
			event.target instanceof Element &&
			event.target.closest("input, textarea, select, [contenteditable]")
		)
			return;
		if (!game.getStatusFn().cheats.enabled) return;
		runSyncFn(pointerSampler.flushFx());
		const drag = activeDrag;
		// biome-ignore lint/plugin/review-if-heavy-block: Key admission, editable-target exclusion, cheat access and the flushed drag state guard separate steps of deletion.
		if (drag === null || drag.phase !== "dragging") {
			return;
		}
		const sourceItem = runSyncFn(dragPreview.readCurrentSourceFx(drag));
		if (sourceItem === null) return;
		const board = game.getViewFn().view.board;
		if (board === null) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		cancelDragFn(drag);
		void runPromiseFn(
			requestGameWorkerFx({
				game,
				request: {
					op: "cheat.removeItem",
					payload: {
						origin: {
							kind: "board",
							boardEpoch: board.boardEpoch,
						},
						item: {
							itemId: sourceItem.id,
							itemUid: sourceItem.itemUid,
							location: sourceItem.location,
						},
					},
				},
			}).pipe(Effect.exit),
		).then((exit) => {
			if (closed || Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)) return;
			if (Option.isSome(readExactCauseFailureFn(exit.cause))) return;
			game.reportCriticalFailureFn("game-presentation", exit.cause);
		});
	};

	const pointerDownFn = (event: PointerEvent) => {
		if (closed || interactionBlocked) return;
		const pointer = readPointerPointFn(event);
		if (activeDrag === null) {
			hoverPointer = pointer;
			hoverIntent = readActivationIntentFn(event);
			// Retire pending hover at the press boundary; gesture admission still picks synchronously.
			runSyncFn(pointerSampler.flushFx());
			if (hoverPointer === null) return;
		}
		let actor = readHitActorFn(pointer);
		if (actor === null) {
			try {
				const point = application.unprojectFn(pointer);
				const facts = runSyncFn(surface.readTargetFactsFx(point.x, point.y, null));
				actor =
					facts.occupant === null
						? null
						: (actorStore.actors.get(facts.occupant.id) ?? null);
			} catch (cause) {
				recoverPointerFailureFn(cause);
				return;
			}
		}
		actor?.onPointerDownFn?.(event, pointer);
	};

	application.canvas.addEventListener("pointerdown", pointerDownFn);
	application.canvas.addEventListener("pointermove", onPointerMoveFn);
	application.canvas.addEventListener("pointerup", finishPointerFn);
	application.canvas.addEventListener("pointercancel", cancelPointerFn);

	const clearHoverPointerFn = () => {
		hoverPointer = null;
		if (activeDrag === null) runSyncFn(pointerSampler.cancelFx);
		setHoveredActorFn(null);
	};
	application.canvas.addEventListener("pointerleave", clearHoverPointerFn);
	const keyboardTarget = typeof window === "undefined" ? null : window;
	const onModifiersFn = (event: KeyboardEvent) => {
		const intent = readActivationIntentFn(event);
		if (intent === hoverIntent) return;
		hoverIntent = intent;
		refreshHoverAtPointerFn();
	};
	const resetModifiersFn = () => {
		hoverIntent = "detail";
		refreshHoverAtPointerFn();
	};
	keyboardTarget?.addEventListener("keydown", removeDraggedItemFn, {
		capture: true,
	});
	keyboardTarget?.addEventListener("keydown", onModifiersFn, true);
	keyboardTarget?.addEventListener("keyup", onModifiersFn, true);
	keyboardTarget?.addEventListener("blur", resetModifiersFn);
	const closeExitFx = yield* Effect.cached(
		Effect.suspend(() => {
			closed = true;
			const drag = activeDrag;
			runSyncFn(clearActiveDragFx);
			hoveredActor = null;
			runSyncFn(publishHoverFx(null));
			hoverPointer = null;
			// Retire local callbacks; accepted drops and gesture cancellation settle in their session.
			const cleanupEffects = [
				pointerSampler.cancelFx,
				Effect.sync(() => {
					if (drag !== null) releaseDragPointerFn(drag.pointerId);
				}),
				dragPreview.clearTargetFx,
				surface.renderDropFeedbackFx(null, null),
				drag === null ? Effect.void : cursorGrab.finishFx(drag.actor),
				Effect.sync(() =>
					application.canvas.removeEventListener("pointermove", onPointerMoveFn),
				),
				Effect.sync(() =>
					application.canvas.removeEventListener("pointerup", finishPointerFn),
				),
				Effect.sync(() =>
					application.canvas.removeEventListener("pointerdown", pointerDownFn),
				),
				Effect.sync(() =>
					application.canvas.removeEventListener("pointercancel", cancelPointerFn),
				),
				Effect.sync(() =>
					application.canvas.removeEventListener("pointerleave", clearHoverPointerFn),
				),
				Effect.sync(() =>
					keyboardTarget?.removeEventListener("keydown", removeDraggedItemFn, {
						capture: true,
					}),
				),
				Effect.sync(() => {
					keyboardTarget?.removeEventListener("keydown", onModifiersFn, true);
					keyboardTarget?.removeEventListener("keyup", onModifiersFn, true);
					keyboardTarget?.removeEventListener("blur", resetModifiersFn);
				}),
				...Array.from(actorStore.actors.values(), (actor) =>
					detachActorListenersFx(actor).pipe(
						Effect.ensuring(
							Effect.sync(() => {
								actor.dragging = false;
							}),
						),
						Effect.ensuring(dragPreview.detachTargetFx(actor)),
						Effect.ensuring(dragOriginGhosts.settleFx(actor)),
					),
				),
				Effect.sync(() => {
					if (drag !== null) cancelGestureFn(drag);
				}),
			];
			return cleanupEffects.reduce(
				(cleanupFx, retireFx) => cleanupFx.pipe(Effect.ensuring(retireFx)),
				Effect.void,
			);
		}).pipe(Effect.exit, Effect.uninterruptible),
	);

	return {
		attachActorFx: Effect.fn("MainDragController.attachActorFx")((actor) =>
			Effect.gen(function* () {
				yield* detachActorListenersFx(actor);
				actor.interactive = true;
				const onPointerDownFn = (
					event: PointerEvent,
					pointer: {
						readonly x: number;
						readonly y: number;
					},
				) => {
					if (
						// biome-ignore lint/plugin/review-long-condition: Starting a drag requires both a live interactive actor and an idle interaction surface.
						closed ||
						actor.closed ||
						!actor.interactive ||
						interactionBlocked ||
						isMovingFn(actor) ||
						activeDrag !== null
					)
						return;
					// A cancelled Swap target finishes lowering before it can be picked up.
					if (
						actor.container.position.z > 0 &&
						runSyncFn(animator.isChannelActiveFx(actor, "swap-lift"))
					)
						return;
					if (runSyncFn(dropSubmission.isPendingActorFx(actor.item.id))) return;
					if (!event.isPrimary || (event.button !== 0 && event.button !== 1)) return;
					if (event.button === 1) event.preventDefault();
					event.stopPropagation();
					try {
						application.canvas.setPointerCapture(event.pointerId);
					} catch {
						// Three.js still receives in-canvas pointer events without DOM capture.
					}
					const point = application.unprojectFn(pointer);
					hoverIntent = readActivationIntentFn(event);
					activeDrag = {
						activationIntent: readActivationIntentFn(event, event.button),
						actor,
						pointerId: event.pointerId,
						pressScreenX: pointer.x,
						pressScreenY: pointer.y,
						pressX: point.x,
						pressY: point.y,
						lastPointerX: point.x,
						lastPointerY: point.y,
						previewKind: null,
						interactionId: null,
						targetRevision: 0,
						phase: "pressed",
						sourceItem: actor.item,
						startX: actor.container.position.x,
						startY: actor.container.position.y,
						targetKey: "unresolved",
						targetItem: null,
					};
					thresholdCrossed = false;
				};
				actor.onPointerDownFn = onPointerDownFn;
			}),
		),
		refreshAssistanceFx: assistance.refreshFx,
		prepareActorAssistanceFx: assistance.prepareActorFx,
		cancelInteractionFx: Effect.sync(() => cancelInteractionFn()),
		clearHoverFx: Effect.fn("MainDragController.clearHoverFx")((actor) =>
			Effect.sync(() => {
				if (hoveredActor === actor) setHoveredActorFn(null);
			}),
		),
		detachActorFx: Effect.fn("MainDragController.detachActorFx")(
			(actor, preservePose = false) => Effect.sync(() => detachActorFn(actor, preservePose)),
		),
		settleOriginGhostFx: Effect.fn("MainDragController.settleOriginGhostFx")((actor) =>
			dragOriginGhosts.settleFx(actor),
		),
		requestRefreshFx: Effect.gen(function* () {
			const drag = activeDrag;
			if (drag === null || drag.phase !== "dragging") return;
			// A publication can update preview semantics without any pixel movement.
			yield* pointerSampler.scheduleFallbackFx({
				pointerId: drag.pointerId,
				x: drag.lastPointerX,
				y: drag.lastPointerY,
			});
		}),
		refreshHoverFx: Effect.sync(() => refreshHoverAtPointerFn()),
		refreshHoverAtFx: Effect.fn("MainDragController.refreshHoverAtFx")((pointer) =>
			Effect.sync(() => {
				hoverPointer = pointer;
				refreshHoverAtPointerFn();
			}),
		),
		refreshPointerFx: Effect.fn("MainDragController.refreshPointerFx")((pointer) =>
			Effect.gen(function* () {
				const drag = activeDrag;
				if (drag === null) {
					hoverPointer = pointer;
					refreshHoverAtPointerFn();
					return;
				}
				if (drag.phase !== "dragging") return;
				if (pointer.pointerId !== undefined && drag.pointerId !== pointer.pointerId) return;
				const point = application.unprojectFn(pointer);
				// Replace queued world coordinates captured before the camera moved.
				yield* pointerSampler.flushFx({
					pointerId: drag.pointerId,
					x: point.x,
					y: point.y,
				});
			}),
		),
		setInteractionBlockedFx: Effect.fn("MainDragController.setInteractionBlockedFx")(
			(blocked) =>
				Effect.sync(() => {
					interactionBlocked = blocked;
					if (blocked) cancelInteractionFn();
				}),
		),
		closeFx: closeExitFx.pipe(
			Effect.flatMap((exit) => exit),
			Effect.uninterruptible,
		),
	} satisfies MainDragController;
});
