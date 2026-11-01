import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { type Cause, Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { Matrix } from "pixi.js";
import { vi } from "vitest";

import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameEngine } from "~/playable-game/type/GameEngine";

import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { createDemandFrameLoopFx } from "~/tile-rendering/fx/createDemandFrameLoopFx";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainSurface } from "~/game-scene/service/MainSurface";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";

const state = vi.hoisted(() => ({
	closed: Array<string>(),
	actors: new Map<string, PixiTileActor>(),
	presentationSettled: true,
	boardSettled: true,
	failAt: "",
	failure: new Error("scene acquisition failed"),
	resizeFn: (): void => undefined,
	transitionFn: (_value: CommittedTransitionSchema.Type): void | PromiseLike<void> => undefined,
	appearanceFn: (): void => undefined,
	redraw: vi.fn(),
	hydrate: vi.fn(),
	refreshVisuals: vi.fn(),
	present: vi.fn(),
	flush: vi.fn(),
	renderBoardFn: (): Promise<void> => Promise.resolve(),
	textureClose: vi.fn(),
	captureRender: vi.fn<() => void>(),
	captureExtract: vi.fn<() => Promise<string>>(),
	identities: Array<unknown>(),
	owners: new Map<string, unknown>(),
}));

export const captureControl: {
	fatalError: ReturnType<GameEngine["getFatalErrorFn"]>;
} = {
	fatalError: null,
};

export const closeControl: {
	barrierFx: Effect.Effect<void>;
	readonly failures: Map<string, Cause.Cause<never>>;
} = {
	barrierFx: Effect.void,
	failures: new Map(),
};

export const preparationControl = {
	backgroundFx: Effect.void,
	beforeLightingFn: (): void => undefined,
	initialLightingFn: vi.fn<(time: number) => void>(),
	setLightingTimeFn: vi.fn<(time: number, elapsedMs?: number) => void>(),
	initialPresenterFn: vi.fn<(transition: CommittedTransitionSchema.Type) => void>(),
};

const closeFx = (name: string) =>
	Effect.gen(function* () {
		if (name === "reconciler") yield* closeControl.barrierFx;
		state.closed.push(name);
		const cause = closeControl.failures.get(name);
		if (cause !== undefined) yield* Effect.failCause(cause);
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
	flushFx: Effect.sync(state.flush),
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

vi.mock("~/game-scene/fx/copyRenderedCanvasPngFx", () => ({
	copyRenderedCanvasPngFx: () =>
		Effect.tryPromise({
			try: () => state.captureExtract(),
			catch: (cause) => cause,
		}),
}));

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
	createMainActorStoreFx: () =>
		Effect.map(ownerFx("actors"), (owner) => {
			const actors = {
				...owner,
				actors: state.actors,
			};
			state.owners.set("actors", actors);
			return actors;
		}),
}));
vi.mock("~/tile-rendering/fx/createAnimationDriverFx", () => ({
	createAnimationDriverFx: () =>
		Effect.gen(function* () {
			state.identities.push(yield* DemandFrameLoop);
			return yield* ownerFx("driver");
		}),
}));
vi.mock("~/game-scene/fx/createBoardOcclusionFx", () => ({
	createBoardOcclusionFx: () => ownerFx("board-ao"),
}));
vi.mock("~/game-scene/fx/createAtmosphereBackgroundFx", () => ({
	createAtmosphereBackgroundFx: () =>
		Effect.map(ownerFx("background"), (owner) => ({
			...owner,
			prepareFx: () => preparationControl.backgroundFx,
		})),
}));
vi.mock("~/game-scene/fx/createBoardLightingFx", () => ({
	createBoardLightingFx: ({ time }: { readonly time: number }) =>
		Effect.tap(ownerFx("lighting"), () =>
			Effect.sync(() => preparationControl.initialLightingFn(time)),
		).pipe(
			Effect.map((owner) => ({
				...owner,
				readBackgroundFn: () => [],
				readFn: () => ({
					ambient: {
						color: 0xffffff,
						intensity: 0.5,
					},
					maxBrightness: 0.9,
					shadowCapacity: 1,
				}),
				refreshFx: Effect.void,
				setTimeFx: (time: number, elapsedMs?: number) =>
					Effect.sync(() => preparationControl.setLightingTimeFn(time, elapsedMs)),
			})),
		),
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
			preparationControl.beforeLightingFn();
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
	createDropSubmissionFx: () =>
		Effect.gen(function* () {
			const owner = yield* ownerFx("submission");
			// Early admission retirement and ordered scope cleanup share an idempotent close.
			const closeExitFx = yield* Effect.cached(Effect.exit(owner.closeFx));
			return {
				...owner,
				closeFx: closeExitFx.pipe(Effect.flatMap((exit) => exit)),
			};
		}),
}));
vi.mock("~/game-scene/fx/createPresentationRuntimeFx", () => ({
	createPresentationRuntimeFx: () =>
		Effect.map(ownerFx("presentation"), (owner) => {
			const presentation = {
				...owner,
				isSettledFx: Effect.sync(() => state.presentationSettled),
			};
			state.owners.set("presentation", presentation);
			return presentation;
		}),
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
	createBoardTransitionPresenterFx: ({
		renderBoardFn,
		initialTransition,
	}: {
		readonly renderBoardFn: () => Promise<void>;
		readonly initialTransition: CommittedTransitionSchema.Type;
	}) =>
		Effect.map(ownerFx("transition-presenter"), (owner) => {
			state.renderBoardFn = renderBoardFn;
			preparationControl.initialPresenterFn(initialTransition);
			return {
				...owner,
				presentFn: state.present,
				isSettledFx: Effect.sync(() => state.boardSettled),
				setInteractionBlockedFx: () => Effect.void,
			};
		}),
}));

export const transition: CommittedTransitionSchema.Type = {
	sequence: 0,
	events: [],
	previousRuntime: null,
	runtime: {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		defaultProductionByOwnerItemId: {},
		items: [],
		jobs: [],
		jobQueue: [],
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
	},
};
export const snapshotControl = {
	current: transition,
};
const unavailable = () => {
	throw new Error("The scene must not execute gameplay.");
};
const game = {
	config: prepareGameConfigFn(
		GameConfigSchema.parse({
			materials: [],
			atmospheres: [
				{
					lighting: {
						type: "off",
						maxBrightness: 0.9,
						shadowCapacity: 1,
					},
					uid: "atmosphere:default",
					title: "Default",
				},
			],
			cursors: {},
			meta: {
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
				time: 720,
				currentSpaceUid: "home",
				initialSpaceUids: [
					"home",
				],
			},
			items: {},
			spaces: [
				{
					uid: "home",
					title: "home",
					width: 3,
					height: 3,
					atmosphereUid: "atmosphere:default",
					board: [],
				},
			],
		}),
	),
	resources: [],
	getResourceUrlFn: unavailable,
	reportCriticalFailureFn: unavailable,
	disposeFx: Effect.void,
	disposeWithoutSaveFx: Effect.void,
	flushSaveFx: Effect.void,
	committedTransitionAtom: Atom.make(transition),
	getSnapshotFn: () => snapshotControl.current.runtime,
	getTransitionSnapshotFn: () => snapshotControl.current,
	getFatalErrorFn: () => captureControl.fatalError,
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
		listenerFn(snapshotControl.current);
		return () => state.closed.push("transitions");
	},
	presentation: Effect.runSync(createGamePresentationFx()),
} satisfies GameEngine;
export const createFx = (
	onCaptureDiagnosticFn?: Parameters<typeof createMainRuntimeFx>[0]["onCaptureDiagnosticFn"],
) =>
	createMainRuntimeFx({
		onCaptureDiagnosticFn,
		dragThreshold: 6,
		game,
		host: document.createElement("div"),
		onActivateFn: () => undefined,
		textures: {
			acquireFn: unavailable,
			acquireMaterialFn: unavailable,
			closeFx: Effect.sync(state.textureClose),
		},
	});

export { state };

export const resetSceneMocksFn = () => {
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	vi.clearAllMocks();
	state.closed = [];
	snapshotControl.current = transition;
	preparationControl.backgroundFx = Effect.void;
	preparationControl.beforeLightingFn = () => undefined;
	state.actors.clear();
	state.presentationSettled = true;
	state.boardSettled = true;
	captureControl.fatalError = null;
	state.identities = [];
	state.failAt = "";
	closeControl.barrierFx = Effect.void;
	closeControl.failures.clear();
	applicationControl.frames = frames;
	state.captureRender.mockReset();
	state.captureExtract.mockReset().mockResolvedValue("data:image/png;base64,captured");
	vi.stubGlobal(
		"MutationObserver",
		class {
			constructor(callbackFn: () => void) {
				state.appearanceFn = callbackFn;
			}
			observe() {}
			disconnect() {
				state.closed.push("appearance");
			}
		},
	);
};

export const useCaptureFramesFn = () => {
	let nextId = 0;
	const callbacks = new Map<number, FrameRequestCallback>();
	const failureFn = vi.fn();
	applicationControl.frames = Effect.runSync(
		createDemandFrameLoopFx({
			requestFrameFn: (callbackFn) => {
				const handle = ++nextId;
				callbacks.set(handle, callbackFn);
				return handle;
			},
			cancelFrameFn: (handle) => {
				callbacks.delete(handle);
			},
			renderFn: () => undefined,
			reportCriticalFailureFn: failureFn,
		}),
	);
	return {
		callbacks,
		failureFn,
		runNextFn: () => {
			const entry = callbacks.entries().next().value;
			if (entry === undefined) throw new Error("No frame is queued.");
			callbacks.delete(entry[0]);
			entry[1](0);
		},
	};
};
