import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { Effect } from "effect";
import { Application, Container } from "pixi.js";
import { vi } from "vitest";
import { match } from "ts-pattern";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { CursorGrabMotion } from "~/tile-interaction/type/CursorGrabMotion";
import type { MainDragController } from "~/tile-interaction/type/MainDragController";
import { createMainDragControllerFx } from "~/tile-interaction/fx/createMainDragControllerFx";
import { createDropPresentationFx } from "~/tile-interaction/fx/createDropPresentationFx";
import { createDropSubmissionFx } from "~/tile-interaction/fx/createDropSubmissionFx";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import type { DragOriginGhosts } from "~/tile-interaction/type/DragOriginGhosts";
import {
	createDragActor,
	createItem as createTestItem,
	item as testItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";

interface DropRequest {
	readonly source: GameWorkerProtocolSchema.BoardItem;
	readonly target: GameWorkerProtocolSchema.InteractionDestination;
}

export const item: TileActorItem = testItem;
export const createItem = (id: string, x: number) => createTestItem(id, x);

const previewState = vi.hoisted(
	(): {
		actorKinds: Map<string, "interaction" | "move" | "reject" | "swap">;
		kind: GameViewSchema.InteractionPreview["kind"];
		reads: number;
		readsByActorId: Map<string, number>;
	} => ({
		actorKinds: new Map<string, "interaction" | "move" | "reject" | "swap">(),
		kind: "move",
		reads: 0,
		readsByActorId: new Map<string, number>(),
	}),
);

export const previewTestState = previewState;

const gestureState = vi.hoisted(() => ({
	acquire: vi.fn(),
	release: vi.fn(),
	releaseEffects: new Map<string, Effect.Effect<void>>(),
}));
export const gestureTestState = gestureState;

const removalState = vi.hoisted(() => ({
	remove: vi.fn<(props: unknown) => void>(),
}));

interface FakeKeyboardEvent {
	altKey: boolean;
	ctrlKey: boolean;
	key: string;
	metaKey: boolean;
	shiftKey: boolean;
	preventDefault: () => void;
	repeat: boolean;
	stopImmediatePropagation: () => void;
}

class FakeKeyboardTarget {
	private readonly listeners = new Map<string, Set<(event: FakeKeyboardEvent) => void>>();

	addEventListener(name: string, listener: (event: FakeKeyboardEvent) => void) {
		const listeners = this.listeners.get(name) ?? new Set();
		listeners.add(listener);
		this.listeners.set(name, listeners);
	}

	removeEventListener(name: string, listener: (event: FakeKeyboardEvent) => void) {
		this.listeners.get(name)?.delete(listener);
	}

	emit(event: FakeKeyboardEvent, name = "keydown") {
		for (const listener of this.listeners.get(name) ?? []) listener(event);
	}
}

export const keyboard = (key: string): FakeKeyboardEvent => ({
	altKey: false,
	ctrlKey: false,
	key,
	metaKey: false,
	shiftKey: false,
	preventDefault: vi.fn(),
	repeat: false,
	stopImmediatePropagation: vi.fn(),
});

export interface FakePointerEvent {
	altKey: boolean;
	button: number;
	ctrlKey: boolean;
	global: {
		x: number;
		y: number;
	};
	isPrimary: boolean;
	metaKey: boolean;
	pointerId: number;
	preventDefault: () => void;
	shiftKey: boolean;
	stopPropagation: () => void;
}

export class FakeEmitter {
	constructor(readonly container = new Container()) {}

	emit(name: string, event: FakePointerEvent) {
		Reflect.apply(this.container.emit, this.container, [
			name,
			event,
		]);
	}
}

export const pointer = (x: number, y: number, button = 0): FakePointerEvent => ({
	altKey: false,
	button,
	ctrlKey: false,
	global: {
		x,
		y,
	},
	isPrimary: true,
	metaKey: false,
	pointerId: 1,
	preventDefault: vi.fn(),
	shiftKey: false,
	stopPropagation: vi.fn(),
});

export const mountController = ({
	client,
	item = testItem,
	cheatsEnabled = false,
	beginResult,
	dropResultFx,
	removeResultFx,
	targetItems = [],
}: {
	readonly client?: GameWorkerClient;
	readonly item?: TileActorItem;
	readonly cheatsEnabled?: boolean;
	readonly beginResult?: () => Promise<{
		accepted: boolean;
	}>;
	readonly dropResultFx?: (command: DropRequest) => Effect.Effect<DropItemResult, unknown>;
	readonly removeResultFx?: Effect.Effect<void, unknown>;
	readonly targetItems?: ReadonlyArray<TileActorItem>;
} = {}) => {
	previewState.kind = "move";
	previewState.actorKinds.clear();
	previewState.reads = 0;
	previewState.readsByActorId.clear();
	removalState.remove.mockClear();
	gestureState.acquire.mockClear();
	gestureState.release.mockClear();
	const stageContainer = new Container();
	const stage = new FakeEmitter(stageContainer);
	const animateActor = vi.fn();
	const cancelAnimation = vi.fn();
	const cancelChannel = vi.fn();
	const finishCursorGrab = vi.fn();
	const beginOriginGhost = vi.fn();
	const settleOriginGhost = vi.fn();
	const startCursorGrab = vi.fn();
	let scheduledFrameWork: (() => void) | null = null;
	const flushFrame = () => {
		const work = scheduledFrameWork;
		scheduledFrameWork = null;
		work?.();
	};
	const animations: ActorAnimator.Animation[] = [];
	const presentationWrites: ActorAnimator.Write[] = [];
	const dropTargetReads: Array<{
		readonly x: number;
		readonly y: number;
	}> = [];
	const transientActorLayer = new Container();
	vi.spyOn(transientActorLayer, "addChild");
	const actor = createDragActor(item);
	const actorEvents = new FakeEmitter(actor.container);
	const actors = new Map([
		[
			item.id,
			actor,
		],
	]);
	const canonicalItems = new Map<string, TileActorItem>([
		[
			item.id,
			item,
		],
	]);
	for (const targetItem of targetItems) {
		actors.set(targetItem.id, createDragActor(targetItem));
		canonicalItems.set(targetItem.id, targetItem);
	}
	let currentCommandTarget: GameWorkerProtocolSchema.InteractionDestination | null = {
		kind: "slot",
		location: {
			...item.location,
			position: {
				x: 1,
				y: 0,
			},
		},
		occupant: null,
	};
	let currentActorPose = {
		layer: transientActorLayer,
		size: 80,
		x: 10,
		y: 20,
	};
	const actorPoses = new Map<string, typeof currentActorPose>();
	let currentDropTargetX = 1;
	let currentTargetKind: "board" | null = "board";
	let currentOccupant: TileActorItem | null = null;
	let targetFactsFailure: unknown | null = null;
	const onActivate = vi.fn();
	const onSettledDrop = vi.fn();
	const reportCriticalFailureFn = vi.fn();
	const dropFeedback = vi.fn();
	const isPoseActive = vi.fn(() => false);
	const isTraveling = vi.fn(() => false);
	const releasePointerCapture = vi.fn();
	const dispatchCanvasEvent = vi.fn();
	const onPendingDropChange = vi.fn();
	const dropPresentation = Effect.runSync(
		createDropPresentationFx({
			onPendingChangeFn: onPendingDropChange,
		}),
	);
	const onDrop = vi.fn<(command: DropRequest) => Promise<DropItemResult>>(async (command) => ({
		kind: "move",
		itemId: command.source.itemId,
		revision: "committed",
		previousLocation: command.source.location,
		location: command.target.location,
	}));
	const runDropFx =
		dropResultFx ?? ((command: DropRequest) => Effect.promise(() => onDrop(command)));
	const keyboardTarget = new FakeKeyboardTarget();
	const hadWindow = Object.hasOwn(globalThis, "window");
	const previousWindow = globalThis.window;
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: keyboardTarget,
	});
	const actorStore = {
		actors,
		canonicalItems,
		exitingActors: new Set(),
		closeFx: Effect.void,
		destroyExitingActorFx: (exitingActor) =>
			Effect.sync(() => {
				exitingActor.container.destroy({
					children: true,
				});
			}),
		readCanonicalOccupantFx: () => Effect.succeed(null),
		releaseActorFx: (actorId) =>
			Effect.sync(() => {
				const released = actors.get(actorId) ?? null;
				actors.delete(actorId);
				return released;
			}),
		replaceCanonicalItemsFx: (items) =>
			Effect.sync(() => {
				canonicalItems.clear();
				for (const canonicalItem of items) {
					canonicalItems.set(canonicalItem.id, canonicalItem);
				}
			}),
		setActorFx: (nextActor) =>
			Effect.sync(() => {
				actors.set(nextActor.item.id, nextActor);
			}),
	} satisfies MainActorStore;
	const animator = {
		animateFx: (animation) =>
			Effect.sync(() => {
				animations.push(animation);
				if (animation.channel === "assistance-opacity")
					animation.actor.lifecycleLayer.alpha = animation.toAlpha;
				animateActor(animation);
			}),
		cancelActorFx: () => Effect.void,
		cancelChannelFx: (animationActor, channel) =>
			Effect.sync(() => {
				cancelChannel(animationActor, channel);
			}),
		cancelFx: (ownerKey) =>
			Effect.sync(() => {
				cancelAnimation(ownerKey);
			}),
		closeFx: Effect.void,
		isChannelActiveFx: (_actor, channel) =>
			Effect.sync(() => channel === "pose" && isPoseActive()),
		setFx: (write) =>
			Effect.sync(() => {
				presentationWrites.push(write);
				if (write.channel === "assistance-opacity")
					write.actor.lifecycleLayer.alpha = write.alpha;
				if (write.channel !== "pose") return;
				write.actor.container.position.set(write.x, write.y);
				if (write.scale !== undefined) {
					write.actor.container.scale.set(write.scale);
				}
			}),
	} satisfies ActorAnimator;
	const cursorGrab = {
		closeFx: Effect.void,
		finishFx: () => Effect.sync(finishCursorGrab),
		startFx: (actor, pointer) => Effect.sync(() => startCursorGrab(actor, pointer)),
	} satisfies CursorGrabMotion;
	const dragOriginGhosts = {
		beginFx: (ghostActor) => Effect.sync(() => beginOriginGhost(ghostActor)),
		closeFx: Effect.void,
		settleFx: (ghostActor) => Effect.sync(() => settleOriginGhost(ghostActor)),
		clearFx: Effect.void,
	} satisfies DragOriginGhosts;
	let interactionId = 0;
	let drag: GameViewSchema.Interaction | null = null;
	let sourceItemId = item.id;
	const sourceByGesture = new Map<number, string>();
	let assistance: Extract<
		GameViewSchema.Interaction,
		{
			state: "active";
		}
	>["assistance"] = {
		enabled: false,
		candidateItemIds: [],
	};
	const requests: GameWorkerProtocolSchema.Operation[] = [];
	const targets: GameWorkerProtocolSchema.InteractionTarget[] = [];
	const publishPreviewFn = (kind = previewState.kind) => {
		if (drag?.state !== "active") return;
		drag.preview = match(kind)
			.returnType<GameViewSchema.InteractionPreview>()
			.with("reject", (kind) => ({
				kind,
				reason: "occupied",
			}))
			.with("ignored", (kind) => ({
				kind,
				reason: "same-location",
			}))
			.otherwise((kind) => ({
				kind,
			}));
	};
	const requestFn = (operation: GameWorkerProtocolSchema.Operation): Promise<unknown> => {
		requests.push(operation);
		if (operation.op === "interaction.start") {
			sourceItemId = operation.payload.source.itemId;
			sourceByGesture.set(operation.payload.interactionId, sourceItemId);
			drag = {
				interactionId: operation.payload.interactionId,
				state: "active",
				sourceItemId,
				targetRevision: 0,
				preview: null,
				assistance,
			};
			gestureState.acquire(canonicalItems.get(sourceItemId));
			return (
				beginResult?.() ??
				Promise.resolve({
					accepted: true,
				})
			);
		}
		if (operation.op === "interaction.cancel") {
			if (drag?.interactionId === operation.payload.interactionId) {
				drag = null;
				gestureState.release(sourceItemId);
			}
			return Promise.resolve({});
		}
		if (operation.op === "cheat.removeItem") {
			removalState.remove(operation.payload);
			return Effect.runPromise(removeResultFx ?? Effect.void);
		}
		if (operation.op === "interaction.execute" && operation.payload.kind === "active") {
			const source =
				canonicalItems.get(
					sourceByGesture.get(operation.payload.interactionId) ?? item.id,
				) ?? item;
			drag = null;
			gestureState.release(sourceItemId);
			return Effect.runPromise(
				runDropFx({
					source: {
						itemId: source.id,
						itemUid: source.itemUid,
						location: source.location,
					},
					target: operation.payload.target,
				}),
			);
		}
		return Promise.reject(new Error(`Unexpected request ${operation.op}`));
	};
	const game = {
		allocateInteractionIdFn: () => ++interactionId,
		getViewFn: () => ({
			view: {
				board: {
					boardEpoch: 1,
					navigationNotice: null,
				},
				interaction: drag,
			},
		}),
		getStatusFn: () => ({
			cheats: {
				enabled: cheatsEnabled,
			},
		}),
		requestFn,
		setInteractionTargetFn: (target: GameWorkerProtocolSchema.InteractionTarget) => {
			targets.push(target);
			if (drag?.state !== "active" || drag.interactionId !== target.interactionId) return;
			drag.targetRevision = target.targetRevision;
			previewState.reads += 1;
			const id = target.target?.occupant?.itemId;
			if (id !== undefined)
				previewState.readsByActorId.set(id, (previewState.readsByActorId.get(id) ?? 0) + 1);
			publishPreviewFn(
				id === undefined
					? previewState.kind
					: (previewState.actorKinds.get(id) ?? previewState.kind),
			);
		},
		reportCriticalFailureFn,
		...client,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: The scene fixture supplies only exercised presentation ports; an optional real client retains authoritative request/projection ownership.
	} as unknown as GameEngine;
	const surface = {
		readActorPoseFx: (actorItem: TileActorItem) =>
			Effect.succeed(actorPoses.get(actorItem.id) ?? currentActorPose),
		readTargetFactsFx: (x: number, y: number) =>
			Effect.sync(() => {
				if (targetFactsFailure !== null) throw targetFactsFailure;
				dropTargetReads.push({
					x,
					y,
				});
				return {
					commandTarget: currentCommandTarget,
					occupant: currentOccupant,
					stableKey: `${currentDropTargetX}:${currentOccupant?.id ?? "empty"}:${currentOccupant?.itemUid ?? "none"}`,
					target:
						currentTargetKind !== null
							? {
									kind: "slot" as const,
									layout: {
										cellSize: 80,
										columns: 10,
										height: 80,
										kind: currentTargetKind,
										rows: 1,
										width: 800,
										x: 0,
										y: 0,
									},
									x: currentDropTargetX,
									y: 0,
								}
							: null,
				};
			}),
		renderDropFeedbackFx: (target, kind) => Effect.sync(() => dropFeedback(target, kind)),
		transientActorLayer,
	} satisfies MainInteractionSurface;
	const onRejectedDrop = vi.fn();
	const dropSubmission = Effect.runSync(
		createDropSubmissionFx({
			cursorGrab,
			dropPresentation,
			game,
			onSettledDropFn: onSettledDrop,
			onRejectedDropFn: onRejectedDrop,
			surface,
		}).pipe(
			Effect.provideService(MainActorStore, actorStore),
			Effect.provideService(ActorAnimator, animator),
		),
	);
	const pixiApplication: PixiApplicationOwner["app"] = Object.create(Application.prototype);
	Object.defineProperty(pixiApplication, "canvas", {
		configurable: true,
		value: {
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			dispatchEvent: dispatchCanvasEvent,
			releasePointerCapture,
			setPointerCapture: vi.fn(),
		},
	});
	Object.defineProperty(pixiApplication, "screen", {
		configurable: true,
		value: {
			width: 800,
			height: 80,
		},
	});
	const frames = {
		addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
		closeFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.void,
		reportCriticalFailureFn: () => {},
		scheduleAfterRenderFx: () => Effect.succeed(() => {}),
		scheduleFx: (work: () => void) =>
			Effect.sync(() => {
				scheduledFrameWork = work;
				return () => {
					if (scheduledFrameWork === work) scheduledFrameWork = null;
				};
			}),
	} satisfies DemandFrameLoop;
	let controller: MainDragController;
	try {
		controller = Effect.runSync(
			createMainDragControllerFx({
				application: {
					addResizeListenerFx: () => Effect.succeed(() => {}),
					app: pixiApplication,
					closeFx: Effect.void,
					frames,
					readCanvasPointFn: () => null,
					stage: stageContainer,
				} satisfies PixiApplicationOwner,
				cursorGrab,
				dragThreshold: 6,
				dragOriginGhosts,
				dropSubmission,
				game,
				isTravelingFx: () => Effect.sync(isTraveling),
				onActivateFn: onActivate,
				surface,
			}).pipe(
				Effect.provideService(MainActorStore, actorStore),
				Effect.provideService(ActorAnimator, animator),
				Effect.provideService(DemandFrameLoop, frames),
			),
		);
	} finally {
		if (hadWindow) {
			Object.defineProperty(globalThis, "window", {
				configurable: true,
				value: previousWindow,
			});
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	}
	Effect.runSync(controller.attachActorFx(actor));
	return {
		actor,
		actorEvents,
		actors,
		animations,
		animateActor,
		isPoseActive,
		isTraveling,
		beginOriginGhost,
		canonicalItems,
		cancelAnimation,
		cancelChannel,
		controller,
		dropPresentation,
		dropSubmission,
		dropFeedback,
		dropTargetReads,
		dispatchCanvasEvent,
		finishCursorGrab,
		flushFrame,
		keyboardTarget,
		onActivate,
		onSettledDrop,
		onPendingDropChange,
		onDrop,
		onRejectedDrop,
		presentationWrites,
		releasePointerCapture,
		reportCriticalFailureFn,
		removeDraggedItem: removalState.remove,
		setActorPose: (pose: typeof currentActorPose) => {
			currentActorPose = pose;
		},
		setItemActorPose: (itemId: string, pose: typeof currentActorPose) => {
			actorPoses.set(itemId, pose);
		},
		setCommandTarget: (target: typeof currentCommandTarget) => {
			currentCommandTarget = target;
		},
		setDropTargetX: (x: number) => {
			currentDropTargetX = x;
		},
		setTargetKind: (kind: "board" | null) => {
			currentTargetKind = kind;
		},
		setOccupant: (occupant: TileActorItem | null) => {
			currentOccupant = occupant;
		},
		requests,
		beginGestureFn: (id: number, source = item) =>
			requestFn({
				op: "interaction.start",
				payload: {
					interactionId: id,
					origin: {
						kind: "board",
						boardEpoch: 1,
					},
					source: {
						itemId: source.id,
						itemUid: source.itemUid,
						location: source.location,
					},
				},
			}),
		targets,
		publishPreviewFn,
		publishDragFn: (value: GameViewSchema.Interaction | null) => {
			drag = value;
		},
		setAssistance: (enabled: boolean, candidateItemIds: string[]) => {
			assistance = {
				enabled,
				candidateItemIds,
			};
			if (drag?.state === "active") drag.assistance = assistance;
		},
		setItem: (nextItem: TileActorItem) => {
			actor.item = nextItem;
		},
		setTargetFactsFailure: (cause: unknown | null) => {
			targetFactsFailure = cause;
		},
		startCursorGrab,
		settleOriginGhost,
		stage,
		transientActorLayer,
	};
};

export const setSwapTarget = (
	mounted: ReturnType<typeof mountController>,
	target: TileActorItem,
) => {
	previewState.actorKinds.set(target.id, "swap");
	mounted.setOccupant(target);
	mounted.setCommandTarget({
		kind: "slot",
		location: target.location,
		occupant: {
			itemId: target.id,
			itemUid: target.itemUid,
		},
	});
};

export const releaseOrdinaryDrag = (mounted: ReturnType<typeof mountController>) => {
	mounted.actorEvents.emit("pointerdown", pointer(10, 20));
	mounted.stage.emit("globalpointermove", pointer(30, 20));
	mounted.stage.emit("pointerup", pointer(30, 20));
};

export const flushMicrotasks = async () => {
	for (let index = 0; index < 12; index += 1) await Promise.resolve();
};

export const samplePoseAnimation = (animation: ActorAnimator.Animation, progress: number) => {
	if (animation.channel !== "pose" || animation.readPoseFn === undefined) {
		throw new Error("Expected a semantic pose animation.");
	}
	const pose = animation.readPoseFn(progress);
	animation.actor.container.position.set(pose.x, pose.y);
	if (pose.scale !== undefined) animation.actor.container.scale.set(pose.scale);
	return pose;
};
