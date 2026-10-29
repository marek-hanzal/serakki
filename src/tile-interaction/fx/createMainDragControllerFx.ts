import { createMainDragAssistanceFx } from "~/tile-interaction/fx/createMainDragAssistanceFx";
import type { MainDragController } from "~/tile-interaction/type/MainDragController";
import { Cause, Effect, Exit, Option } from "effect";
import { match } from "ts-pattern";
import type { FederatedPointerEvent } from "pixi.js";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { CursorGrabMotion } from "~/tile-interaction/type/CursorGrabMotion";
import type { DropSubmission } from "~/tile-interaction/type/DropSubmission";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { createDragMovementHoldFx } from "~/tile-interaction/fx/createDragMovementHoldFx";
import type { DragMovementHold } from "~/tile-interaction/type/DragMovementHold";
import { createMainDragPreviewFx } from "~/tile-interaction/fx/createMainDragPreviewFx";
import { createPointerFrameSamplerFx } from "~/tile-interaction/fx/createPointerFrameSamplerFx";
import { readPointerOffsetFn } from "~/tile-interaction/fn/readPointerOffsetFn";
import { setDraggedActorPoseFx } from "~/tile-interaction/fx/setDraggedActorPoseFx";
import { settleDraggedActorFx } from "~/tile-interaction/fx/settleDraggedActorFx";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";
import type { DragOriginGhosts } from "~/tile-interaction/type/DragOriginGhosts";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import { ItemHoverEvent } from "~/tile-interaction/constant/ItemHoverEvent";
import { readItemHoverKindFn } from "~/tile-interaction/fn/readItemHoverKindFn";

interface Props {
	readonly application: PixiApplicationOwner;
	readonly cursorGrab: CursorGrabMotion;
	readonly dragThreshold: number;
	readonly dragOriginGhosts: DragOriginGhosts;
	readonly dropSubmission: DropSubmission;
	readonly game: GameEngine;
	readonly isTravelingFx: (actor: PixiTileActor) => Effect.Effect<boolean, never, never>;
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
	movementHold: DragMovementHold | null;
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
 * Press-time identity anchors the gesture, while the release command rebases to the latest
 * canonical revision of that same actor at that same location. This lets an engine-committed
 * revision update a held item without turning the eventual drop into a stale command.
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
		readDraggedItemFn: () =>
			activeDrag?.phase === "dragging"
				? (actorStore.canonicalItems.get(activeDrag.actor.item.id) ?? null)
				: null,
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
				application.app.canvas.dispatchEvent(
					new CustomEvent<ItemDragEvent.Detail>(ItemDragEvent, {
						bubbles: true,
						detail: null,
					}),
				);
			}
		}
	});
	const movementHolds = new Set<DragMovementHold>();
	let closed = false;
	let interactionBlocked = false;
	let thresholdCrossed = false;
	let hoveredActor: PixiTileActor | null = null;
	let hoverKind: ItemHoverEvent.Detail = null;
	let hoverIntent: MainActivationIntent = "detail";
	const publishHoverFx = (actor: PixiTileActor | null) =>
		Effect.sync(() => {
			const kind = actor === null ? null : readItemHoverKindFn(actor.item, hoverIntent);
			if (hoverKind === kind) return;
			hoverKind = kind;
			application.app.canvas.dispatchEvent(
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
		surface,
	});
	const pointerSampler = yield* createPointerFrameSamplerFx({
		onApplyFn: (sample) => applyPointerMoveSafelyFn(sample),
	});

	const isMovingFn = (actor: PixiTileActor) =>
		runSyncFn(isTravelingFx(actor)) || runSyncFn(animator.isChannelActiveFx(actor, "pose"));

	const animateHoverScaleFn = (actor: PixiTileActor, scale: number) => {
		if (actor.container.destroyed) return;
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

	const setHoveredActorFn = (actor: PixiTileActor | null, cursorActor = actor) => {
		const previous = hoveredActor;
		hoveredActor = actor;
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

	const isTargetMovingFn = (facts: MainInteractionSurface.TargetFacts) => {
		if (facts.occupant === null) return false;
		const actor = actorStore.actors.get(facts.occupant.id);
		return actor !== undefined && isMovingFn(actor);
	};
	const refreshHoverAtPointerFn = () => {
		if (closed || interactionBlocked || activeDrag !== null || hoverPointer === null) return;
		const pointer = hoverPointer;
		if (
			pointer.x < 0 ||
			pointer.y < 0 ||
			pointer.x > application.app.screen.width ||
			pointer.y > application.app.screen.height
		) {
			setHoveredActorFn(null);
			return;
		}
		const point = application.stage.toLocal(pointer);
		const facts = runSyncFn(surface.readTargetFactsFx(point.x, point.y));
		const actor =
			facts.occupant === null ? null : (actorStore.actors.get(facts.occupant.id) ?? null);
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
		);
	};

	const settleActorFn = (actor: PixiTileActor) => {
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
			application.app.canvas.releasePointerCapture(pointerId);
		} catch {
			// Capture may already be released by the browser.
		}
	};

	const releaseMovementHoldFn = (drag: ActiveDrag) => {
		if (drag.movementHold !== null) void runPromiseFn(drag.movementHold.releaseFx);
	};

	const cancelDragFn = (drag: ActiveDrag) => {
		setHoveredActorFn(null);
		runSyncFn(clearActiveDragFx);
		releaseMovementHoldFn(drag);
		runSyncFn(dragPreview.clearTargetFx);
		runSyncFn(pointerSampler.cancelFx);
		releaseDragPointerFn(drag.pointerId);
		runSyncFn(surface.renderDropFeedbackFx(null, null));
		runSyncFn(cursorGrab.finishFx(drag.actor));
		settleActorFn(drag.actor);
	};

	const cancelInteractionFn = () => {
		setHoveredActorFn(null);
		if (activeDrag === null) return;
		cancelDragFn(activeDrag);
	};
	const detachActorListenersFx = (actor: PixiTileActor) =>
		Effect.suspend(() => {
			const listeners = [
				[
					"pointerdown",
					actor.onPointerDownFn,
				],
				[
					"pointerenter",
					actor.onPointerEnterFn,
				],
				[
					"pointerleave",
					actor.onPointerLeaveFn,
				],
			] as const;
			actor.onPointerDownFn = null;
			actor.onPointerEnterFn = null;
			actor.onPointerLeaveFn = null;
			return listeners.reduce(
				(detachFx, [name, listenerFn]) =>
					listenerFn === null
						? detachFx
						: detachFx.pipe(
								Effect.ensuring(
									Effect.sync(() => actor.container.off(name, listenerFn)),
								),
							),
				Effect.void,
			);
		});

	const detachActorFn = (actor: PixiTileActor) => {
		if (hoveredActor === actor) setHoveredActorFn(null);
		else if (actor.hoverLayer.scale.x !== 1) animateHoverScaleFn(actor, 1);
		runSyncFn(dragPreview.detachTargetFx(actor));
		runSyncFn(detachActorListenersFx(actor));
		if (activeDrag?.actor !== actor) {
			runSyncFn(dragOriginGhosts.settleFx(actor));
			return;
		}
		runSyncFn(pointerSampler.cancelFx);
		const drag = activeDrag;
		runSyncFn(clearActiveDragFx);
		releaseMovementHoldFn(drag);
		runSyncFn(dragPreview.clearTargetFx);
		releaseDragPointerFn(drag.pointerId);
		runSyncFn(surface.renderDropFeedbackFx(null, null));
		runSyncFn(cursorGrab.finishFx(actor));
		actor.dragging = false;
		actor.container.cursor = "default";
		runSyncFn(dragOriginGhosts.settleFx(actor));
	};

	const applyPointerMoveFn = (sample: createPointerFrameSamplerFx.Sample) => {
		const event = {
			global: {
				x: sample.x,
				y: sample.y,
			},
			pointerId: sample.pointerId,
		};
		const pointer = readPointerOffsetFn(event, activeDrag);
		if (pointer === null) return;
		const { drag } = pointer;
		// Acquiring the engine hold can request a refresh before this pointer sample finishes.
		drag.lastPointerX = sample.x;
		drag.lastPointerY = sample.y;
		const previousPhase = drag.phase;
		const previousKind = drag.previewKind;
		const { offsetX, offsetY } = pointer;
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
		if (drag.phase === "pressed" && !thresholdCrossed) return;
		if (drag.phase === "pressed") {
			drag.phase = "dragging";
			const sourceItem = runSyncFn(dragPreview.readCurrentSourceFx(drag));
			if (sourceItem === null) {
				cancelDragFn(drag);
				return;
			}
			drag.actor.dragging = true;
			const movementHold = runSyncFn(
				createDragMovementHoldFx({
					game,
					onReleasedFn: () => movementHolds.delete(movementHold),
					sourceItem,
				}),
			);
			drag.movementHold = movementHold;
			movementHolds.add(movementHold);
			void runPromiseFn(
				movementHold.readyFx.pipe(
					Effect.tap((hold) =>
						Effect.sync(() => {
							if (!closed && activeDrag === drag && hold === null) cancelDragFn(drag);
						}),
					),
					Effect.catchCause((cause) =>
						Effect.sync(() => {
							if (closed) return;
							if (activeDrag === drag) recoverPointerFailureFn(cause, drag);
							else game.reportCriticalFailureFn("game-presentation", cause);
						}),
					),
				),
			);
			// Acquisition fail-stop and an already unavailable hold can both retire us synchronously.
			if (closed || activeDrag !== drag) {
				releaseMovementHoldFn(drag);
				return;
			}
			runSyncFn(dragOriginGhosts.beginFx(drag.actor));
			drag.actor.container.cursor = "grabbing";
			surface.transientActorLayer.addChild(drag.actor.container);
			drag.actor.container.zIndex = 10_000;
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
					commandTarget: {
						kind: "unsupported",
					},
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
		if (previousPhase === "pressed" || previousKind !== drag.previewKind)
			application.app.canvas.dispatchEvent(
				new CustomEvent<ItemDragEvent.Detail>(ItemDragEvent, {
					bubbles: true,
					detail: drag.previewKind,
				}),
			);
		if (previousPhase === "pressed") setHoveredActorFn(null);
	};

	const recordThresholdCrossingFn = (event: FederatedPointerEvent) => {
		const drag = activeDrag;
		if (
			thresholdCrossed ||
			drag === null ||
			drag.pointerId !== event.pointerId ||
			drag.phase !== "pressed"
		)
			return;
		// Keep admission in original screen coordinates: a world round-trip can round an exact
		// threshold below the drag threshold and mistake a held left gesture for a click.
		thresholdCrossed =
			Math.hypot(event.global.x - drag.pressScreenX, event.global.y - drag.pressScreenY) >=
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
				drag.actor.container.cursor = "default";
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

	const onPointerMoveFn = (event: FederatedPointerEvent) => {
		hoverIntent = readActivationIntentFn(event);
		hoverPointer = {
			x: event.global.x,
			y: event.global.y,
		};
		const drag = activeDrag;
		if (drag === null) {
			refreshHoverAtPointerFn();
			return;
		}
		if (event.pointerId !== drag.pointerId) return;
		const point = application.stage.toLocal(event.global);
		const sample = {
			pointerId: event.pointerId,
			x: point.x,
			y: point.y,
		};
		recordThresholdCrossingFn(event);
		runSyncFn(pointerSampler.scheduleFx(sample));
	};

	const finishPointerFn = (event: FederatedPointerEvent) => {
		hoverIntent = readActivationIntentFn(event);
		hoverPointer = {
			x: event.global.x,
			y: event.global.y,
		};
		const pendingDrag = activeDrag;
		if (pendingDrag === null || event.pointerId !== pendingDrag.pointerId) {
			return;
		}
		const point = application.stage.toLocal(event.global);
		const releaseSample = {
			pointerId: event.pointerId,
			x: point.x,
			y: point.y,
		};
		recordThresholdCrossingFn(event);
		runSyncFn(pointerSampler.flushFx(releaseSample));
		const drag = activeDrag;
		if (drag === null || event.pointerId !== drag.pointerId) return;
		releaseDragPointerFn(event.pointerId);
		if (drag.phase === "pressed") {
			runSyncFn(clearActiveDragFx);
			refreshHoverAtPointerFn();
			const currentActor = actorStore.actors.get(drag.sourceItem.id);
			if (currentActor !== drag.actor || currentActor.container.destroyed) return;
			void Promise.resolve()
				.then(() => {
					if (closed || interactionBlocked) return;
					const latestActor = actorStore.actors.get(drag.sourceItem.id);
					if (
						latestActor !== drag.actor ||
						latestActor.container.destroyed ||
						isMovingFn(latestActor)
					)
						return;
					const currentItem = latestActor.item;
					return onActivateFn(currentItem, drag.activationIntent, application.app.canvas);
				})
				.catch((cause) => {
					if (closed) return;
					game.reportCriticalFailureFn("game-presentation", cause);
				});
			return;
		}
		try {
			const targetFacts = runSyncFn(surface.readTargetFactsFx(point.x, point.y));
			if (isTargetMovingFn(targetFacts)) {
				cancelDragFn(drag);
				return;
			}
			// Canonical state may have changed beneath a held pointer while the target
			// coordinates stayed stable. Freeze fresh release-time preview facts.
			const sourceItem = runSyncFn(
				dragPreview.previewTargetFx({
					drag,
					force: true,
					targetFacts,
				}),
			);
			if (sourceItem === null) {
				cancelDragFn(drag);
				return;
			}
			runSyncFn(clearActiveDragFx);
			runSyncFn(dragPreview.clearTargetFx);
			runSyncFn(
				dropSubmission.submitFx({
					actor: drag.actor,
					movementHold: drag.movementHold ?? undefined,
					commandTarget: targetFacts.commandTarget,
					onReturnSettledFn: () => {
						runSyncFn(dragOriginGhosts.settleFx(drag.actor));
						refreshHoverAtPointerFn();
					},
					sourceItem,
				}),
			);
			refreshHoverAtPointerFn();
		} catch (cause) {
			recoverPointerFailureFn(cause, drag);
		}
	};

	const cancelPointerFn = (event: FederatedPointerEvent) => {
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
		if (!game.getSnapshotFn().cheats.enabled) return;
		runSyncFn(pointerSampler.flushFx());
		const drag = activeDrag;
		if (drag === null || drag.phase !== "dragging") {
			return;
		}
		const sourceItem = runSyncFn(dragPreview.readCurrentSourceFx(drag));
		if (sourceItem === null) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		cancelDragFn(drag);
		void runPromiseFn(
			game
				.runFx(
					removeCheatItemFx({
						itemId: sourceItem.id,
						revision: sourceItem.revision,
					}),
				)
				.pipe(Effect.exit),
		).then((exit) => {
			if (closed || Exit.isSuccess(exit) || Cause.hasInterruptsOnly(exit.cause)) return;
			if (Option.isSome(readExactCauseFailureFn(exit.cause))) return;
			game.reportCriticalFailureFn("game-presentation", exit.cause);
		});
	};

	application.stage.on("globalpointermove", onPointerMoveFn);
	application.stage.on("pointerup", finishPointerFn);
	application.stage.on("pointerupoutside", finishPointerFn);
	application.stage.on("pointercancel", cancelPointerFn);
	const clearHoverPointerFn = () => {
		hoverPointer = null;
		setHoveredActorFn(null);
	};
	application.app.canvas.addEventListener("pointerleave", clearHoverPointerFn);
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
			// Retire callbacks before joining holds; accepted drops keep their own settlement owner.
			const cleanupEffects = [
				pointerSampler.cancelFx,
				Effect.sync(() => {
					if (drag !== null) releaseDragPointerFn(drag.pointerId);
				}),
				dragPreview.clearTargetFx,
				surface.renderDropFeedbackFx(null, null),
				drag === null ? Effect.void : cursorGrab.finishFx(drag.actor),
				Effect.sync(() => application.stage.off("globalpointermove", onPointerMoveFn)),
				Effect.sync(() => application.stage.off("pointerup", finishPointerFn)),
				Effect.sync(() => application.stage.off("pointerupoutside", finishPointerFn)),
				Effect.sync(() => application.stage.off("pointercancel", cancelPointerFn)),
				Effect.sync(() =>
					application.app.canvas.removeEventListener("pointerleave", clearHoverPointerFn),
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
								actor.container.cursor = "default";
							}),
						),
						Effect.ensuring(dragPreview.detachTargetFx(actor)),
						Effect.ensuring(dragOriginGhosts.settleFx(actor)),
					),
				),
				...Array.from(movementHolds, (hold) => hold.releaseFx),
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
				actor.container.eventMode = "static";
				actor.container.cursor = readActorCursorFn({
					phase: "idle",
					item: actor.item,
				});
				const onPointerDownFn = (event: FederatedPointerEvent) => {
					if (closed || interactionBlocked || isMovingFn(actor) || activeDrag !== null)
						return;
					if (runSyncFn(dropSubmission.isPendingActorFx(actor.item.id))) return;
					if (!event.isPrimary || (event.button !== 0 && event.button !== 1)) return;
					if (event.button === 1) event.preventDefault();
					event.stopPropagation();
					try {
						application.app.canvas.setPointerCapture(event.pointerId);
					} catch {
						// Pixi still receives in-canvas pointer events without DOM capture.
					}
					const point = application.stage.toLocal(event.global);
					hoverIntent = readActivationIntentFn(event);
					activeDrag = {
						activationIntent: readActivationIntentFn(event, event.button),
						actor,
						pointerId: event.pointerId,
						pressScreenX: event.global.x,
						pressScreenY: event.global.y,
						pressX: point.x,
						pressY: point.y,
						lastPointerX: point.x,
						lastPointerY: point.y,
						previewKind: null,
						previewSource: null,
						phase: "pressed",
						movementHold: null,
						sourceItem: actor.item,
						startX: actor.container.x,
						startY: actor.container.y,
						target: null,
						targetKey: "unresolved",
						targetItem: null,
					};
					thresholdCrossed = false;
				};
				actor.onPointerDownFn = onPointerDownFn;
				actor.container.on("pointerdown", onPointerDownFn);
				const onPointerEnterFn = (event: FederatedPointerEvent) => {
					hoverIntent = readActivationIntentFn(event);
					if (closed || interactionBlocked || activeDrag !== null || actor.dragging)
						return;
					if (isMovingFn(actor)) return;
					if (runSyncFn(dropSubmission.isPendingActorFx(actor.item.id))) return;
					setHoveredActorFn(actor);
				};
				const onPointerLeaveFn = () => {
					if (hoveredActor === actor) setHoveredActorFn(null);
				};
				actor.onPointerEnterFn = onPointerEnterFn;
				actor.onPointerLeaveFn = onPointerLeaveFn;
				actor.container.on("pointerenter", onPointerEnterFn);
				actor.container.on("pointerleave", onPointerLeaveFn);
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
		detachActorFx: Effect.fn("MainDragController.detachActorFx")((actor) =>
			Effect.sync(() => detachActorFn(actor)),
		),
		settleOriginGhostFx: Effect.fn("MainDragController.settleOriginGhostFx")((actor) =>
			dragOriginGhosts.settleFx(actor),
		),
		requestRefreshFx: Effect.gen(function* () {
			const drag = activeDrag;
			if (drag === null || drag.phase !== "dragging") return;
			// Delivery leases can change empty-slot admission without revising either actor.
			drag.previewSource = null;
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
				const point = application.stage.toLocal(pointer);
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
