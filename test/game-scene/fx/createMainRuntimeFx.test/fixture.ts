import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { Matrix, type RenderTexture } from "pixi.js";
import { vi } from "vitest";

import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameTransition } from "~/game-session/type/GameSession";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainSurface } from "~/game-scene/service/MainSurface";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";

const state = vi.hoisted(() => ({
	closed: Array<string>(),
	failAt: "",
	failure: new Error("scene acquisition failed"),
	resizeFn: (): void => undefined,
	transitionFn: (_value: GameTransition): void | PromiseLike<void> => undefined,
	appearanceFn: (): void => undefined,
	redraw: vi.fn(),
	hydrate: vi.fn(),
	refreshVisuals: vi.fn(),
	present: vi.fn(),
	textureClose: vi.fn(),
	captureRender: vi.fn<() => void>(),
	captureExtract: vi.fn<(options: { target: RenderTexture }) => Promise<string>>(),
	identities: Array<unknown>(),
	owners: new Map<string, unknown>(),
}));

export const closeControl: {
	barrierFx: Effect.Effect<void>;
} = {
	barrierFx: Effect.void,
};

const closeFx = (name: string) =>
	Effect.gen(function* () {
		if (name === "reconciler") yield* closeControl.barrierFx;
		state.closed.push(name);
	});
const ownerFx = (name: string) =>
	state.failAt === name
		? Effect.fail(state.failure)
		: Effect.sync(() => {
				const owner = {
					closeFx: closeFx(name),
				};
				state.owners.set(name, owner);
				return owner;
			});

export const frames = {
	closeFx: Effect.void,
	invalidateFx: Effect.void,
	addBeforeRenderListenerFx: () => Effect.succeed(() => undefined),
	scheduleFx: () => Effect.succeed(() => undefined),
	scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
	reportCriticalFailureFn: () => undefined,
} satisfies DemandFrameLoop;

export const applicationControl: {
	frames: DemandFrameLoop;
} = {
	frames,
};

vi.mock("~/tile-rendering/fx/createApplicationOwnerFx", () => ({
	createApplicationOwnerFx: () =>
		Effect.succeed({
			app: {
				canvas: document.createElement("canvas"),
				screen: {
					width: 800,
					height: 600,
				},
				renderer: {
					render: state.captureRender,
					extract: {
						base64: state.captureExtract,
					},
				},
			},
			stage: {
				localTransform: new Matrix(),
			},
			frames: applicationControl.frames,
			closeFx: applicationControl.frames.closeFx.pipe(Effect.andThen(closeFx("application"))),
			addResizeListenerFx: (listenerFn: () => void) =>
				Effect.sync(() => {
					state.resizeFn = listenerFn;
					return () => state.closed.push("resize");
				}),
		}),
}));
vi.mock("~/tile-rendering/fx/readScenePaletteFx", () => ({
	readScenePaletteFx: () => Effect.succeed({}),
}));
vi.mock("~/tile-rendering/fx/createMainActorStoreFx", () => ({
	createMainActorStoreFx: () => ownerFx("actors"),
}));
vi.mock("~/tile-rendering/fx/createAnimationDriverFx", () => ({
	createAnimationDriverFx: () =>
		Effect.gen(function* () {
			state.identities.push(yield* DemandFrameLoop);
			return yield* ownerFx("driver");
		}),
}));
vi.mock("~/tile-rendering/fx/createActorAnimatorFx", () => ({
	createActorAnimatorFx: () => ownerFx("animator"),
}));
vi.mock("~/game-scene/fx/createDropFeedbackFx", () => ({
	createDropFeedbackFx: () => ownerFx("feedback"),
}));
vi.mock("~/game-scene/fx/createMainSurfaceFx", () => ({
	createMainSurfaceFx: () =>
		Effect.map(ownerFx("surface"), (owner) => {
			const surface = {
				...owner,
				setTransitionFx: () => Effect.void,
				redrawFx: Effect.sync(state.redraw),
				setPaletteFx: () => Effect.void,
			};
			state.owners.set("surface", surface);
			return surface;
		}),
}));
vi.mock("~/tile-interaction/fx/createDragOriginGhostsFx", () => ({
	createDragOriginGhostsFx: () => ownerFx("ghosts"),
}));
vi.mock("~/tile-interaction/fx/createCursorGrabMotionFx", () => ({
	createCursorGrabMotionFx: () => ownerFx("grab"),
}));
vi.mock("~/tile-interaction/fx/createDropPresentationFx", () => ({
	createDropPresentationFx: () => ownerFx("drop-presentation"),
}));
vi.mock("~/tile-interaction/fx/createDropSubmissionFx", () => ({
	createDropSubmissionFx: () => ownerFx("submission"),
}));
vi.mock("~/game-scene/fx/createPresentationRuntimeFx", () => ({
	createPresentationRuntimeFx: () => ownerFx("presentation"),
}));
vi.mock("~/tile-interaction/fx/createMainDragControllerFx", () => ({
	createMainDragControllerFx: () => ownerFx("drag"),
}));
vi.mock("~/game-scene/fx/createBoardCameraFx", () => ({
	createBoardCameraFx: () =>
		Effect.map(ownerFx("camera"), (owner) => ({
			...owner,
			cancelInteractionFx: Effect.void,
			setInteractionBlockedFx: () => Effect.void,
		})),
}));
vi.mock("~/game-scene/fx/createMainReconcilerFx", () => ({
	createMainReconcilerFx: () =>
		Effect.gen(function* () {
			state.identities.push(
				yield* MainActorStore,
				yield* ActorAnimator,
				yield* MainSurface,
				yield* PresentationRuntime,
			);
			return {
				...(yield* ownerFx("reconciler")),
				hydrateFx: () => Effect.sync(state.hydrate),
				refreshVisualsFx: Effect.sync(state.refreshVisuals),
			};
		}),
}));
vi.mock("~/game-scene/fx/createBoardTransitionPresenterFx", () => ({
	createBoardTransitionPresenterFx: () =>
		Effect.map(ownerFx("transition-presenter"), (owner) => ({
			...owner,
			presentFn: state.present,
			setInteractionBlockedFx: () => Effect.void,
		})),
}));

export const transition: GameTransition = {
	sequence: 0,
	events: [],
	previousRuntime: null,
	runtime: {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: 0,
		defaultLineByOwnerItemId: {},
		items: [],
		jobs: [],
		jobQueue: [],
		templateUidBySpace: {},
	},
};
const unavailable = () => {
	throw new Error("The scene must not execute gameplay.");
};
const game = {
	config: prepareGameConfigFn(
		GameConfigSchema.parse({
			meta: {
				runtime: "mini",
				id: "scene",
				title: "Scene",
				board: {
					width: 3,
					height: 3,
				},
			},
			resources: {
				hero: "hero",
			},
			start: {
				currentSpace: 0,
				spaces: [],
			},
			items: {},
		}),
	),
	resources: [],
	getResourceUrlFn: unavailable,
	reportCriticalFailureFn: unavailable,
	disposeFx: Effect.void,
	disposeWithoutSaveFx: Effect.void,
	flushSaveFx: Effect.void,
	committedTransitionAtom: Atom.make(transition),
	getSnapshotFn: () => transition.runtime,
	getTransitionSnapshotFn: () => transition,
	getFatalErrorFn: () => null,
	failStopFn: unavailable,
	subscribeFatalErrorFn: () => () => undefined,
	readFn: unavailable,
	readOrThrowFn: unavailable,
	runFx: unavailable,
	runFn: unavailable,
	subscribeFn: () => () => undefined,
	subscribeEventsFn: () => () => undefined,
	subscribeTransitionsFn: (listenerFn) => {
		state.transitionFn = listenerFn;
		return () => state.closed.push("transitions");
	},
} satisfies GameEngine;
export const createFx = () =>
	createMainRuntimeFx({
		dragThreshold: 6,
		game,
		host: document.createElement("div"),
		onActivateFn: () => undefined,
		onDropFn: unavailable,
		textures: {
			acquireFn: unavailable,
			closeFx: Effect.sync(state.textureClose),
		},
	});

export { state };
