import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { type Cause, Effect } from "effect";
import { Group } from "three/webgpu";
import { vi } from "vitest";

import { createMainRuntimeFx } from "~/game-scene/fx/createMainRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameEngine } from "~/playable-game/type/GameEngine";

import type { TileActor } from "~/tile-rendering/type/TileActor";
import { createDemandFrameLoopFx } from "~/tile-rendering/fx/createDemandFrameLoopFx";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainSurface } from "~/game-scene/service/MainSurface";
import { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";

const state = vi.hoisted(() => ({
	closed: Array<string>(),
	actors: new Map<string, TileActor>(),
	dropSettled: true,
	poseActive: new Set<TileActor>(),
	presentationSettled: true,
	boardSettled: true,
	failAt: "",
	failure: new Error("scene acquisition failed"),
	resizeFn: (): void => undefined,
	transitionFn: (_value: GameSceneFrame): void | PromiseLike<void> => undefined,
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
	applyLightingFrameFn: vi.fn<(frame: GameSceneFrame) => void>(),
	initialPresenterFn: vi.fn<(transition: GameSceneFrame) => void>(),
	applyTransitionFn: (
		_frame: GameSceneFrame,
		_mode: "hydrate" | "present" | "board-arrive",
	): void => undefined,
	readEnvironmentFn:
		(): import("~/atmosphere/type/AtmosphereEnvironment").AtmosphereEnvironment => ({}),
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
	prepareFx: Effect.void,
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
			canvas: document.createElement("canvas"),
			screen: {
				width: 800,
				height: 600,
			},
			stage: new Group(),
			view: {
				x: 0,
				y: 0,
				scale: 1,
			},
			frames: applicationControl.frames,
			setRenderingSuspendedFx: () => Effect.void,
			prepareRenderingFx: Effect.void,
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
	createBoardLightingFx: ({
		time,
		readEnvironmentFn,
	}: {
		readonly time: number;
		readonly readEnvironmentFn: typeof preparationControl.readEnvironmentFn;
	}) =>
		Effect.tap(ownerFx("lighting"), () =>
			Effect.sync(() => {
				preparationControl.initialLightingFn(time);
				preparationControl.readEnvironmentFn = readEnvironmentFn;
			}),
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
				applyFrameFx: (frame: GameSceneFrame) =>
					Effect.sync(() => preparationControl.applyLightingFrameFn(frame)),
			})),
		),
}));
vi.mock("~/tile-rendering/fx/createActorAnimatorFx", () => ({
	createActorAnimatorFx: () =>
		Effect.map(ownerFx("animator"), (owner) => {
			const animator = {
				...owner,
				isChannelActiveFx: (actor: TileActor, channel: ActorAnimator.Channel) =>
					Effect.sync(() => channel === "pose" && state.poseActive.has(actor)),
			};
			state.owners.set("animator", animator);
			return animator;
		}),
}));
vi.mock("~/game-scene/fx/createDropFeedbackFx", () => ({
	createDropFeedbackFx: () =>
		Effect.map(ownerFx("feedback"), (owner) => ({
			...owner,
			clearFx: Effect.void,
		})),
}));
vi.mock("~/game-scene/fx/createMainSurfaceFx", () => ({
	createMainSurfaceFx: () =>
		Effect.map(ownerFx("surface"), (owner) => {
			preparationControl.beforeLightingFn();
			const surface = {
				...owner,
				setBoardFx: () => Effect.void,
				readGeometryFn: () => ({
					width: 3,
					height: 3,
					mask: [],
				}),
				redrawFx: Effect.sync(state.redraw),
				setPaletteFx: () => Effect.void,
			};
			state.owners.set("surface", surface);
			return surface;
		}),
}));
vi.mock("~/tile-interaction/fx/createDragOriginGhostsFx", () => ({
	createDragOriginGhostsFx: () =>
		Effect.map(ownerFx("ghosts"), (owner) => ({
			...owner,
			clearFx: Effect.void,
		})),
}));
vi.mock("~/tile-interaction/fx/createCursorGrabMotionFx", () => ({
	createCursorGrabMotionFx: () => ownerFx("grab"),
}));
vi.mock("~/tile-interaction/fx/createDropPresentationFx", () => ({
	createDropPresentationFx: () =>
		Effect.map(ownerFx("drop-presentation"), (owner) => ({
			...owner,
			isSettledFx: Effect.sync(() => state.dropSettled),
		})),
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
				cancelAllFx: Effect.void,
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
			setSurfacesFx: () => Effect.void,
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
				reconcileFx: () => Effect.void,
				boardArriveFx: () => Effect.void,
				refreshVisualsFx: Effect.sync(state.refreshVisuals),
			};
		}),
}));
vi.mock("~/game-scene/fx/createBoardTransitionPresenterFx", () => ({
	createBoardTransitionPresenterFx: ({
		prepareBoardFx,
		initialTransition,
		applyTransitionFn,
	}: {
		readonly prepareBoardFx: Effect.Effect<void, unknown>;
		readonly initialTransition: GameSceneFrame;
		readonly applyTransitionFn: typeof preparationControl.applyTransitionFn;
	}) =>
		Effect.map(ownerFx("transition-presenter"), (owner) => {
			state.renderBoardFn = () => Effect.runPromise(prepareBoardFx);
			preparationControl.initialPresenterFn(initialTransition);
			preparationControl.applyTransitionFn = applyTransitionFn;
			return {
				...owner,
				presentFn: state.present,
				isSettledFx: Effect.sync(() => state.boardSettled),
				setInteractionBlockedFx: () => Effect.void,
			};
		}),
}));

export const transition: GameSceneFrame = {
	publicationId: 0,
	throughSequence: 0,
	simulationStep: 0,
	worldTime: 720,
	presentation: "continue",
	hints: [],
	board: {
		boardEpoch: 0,
		navigationNotice: null,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUid: "home",
		actors: [],
		deliveries: [],
		environment: {
			atmosphereUid: "atmosphere:default",
			assignmentRevision: 0,
		},
	},
};
export const snapshotControl = {
	current: transition,
};
const unavailable = () => {
	throw new Error("The scene must not execute gameplay.");
};
const fixture = createGameWorkerClientFixture();
const game = {
	...fixture.client,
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
				defaultSpaceSize: {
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
	getViewFn: () => ({
		...fixture.client.getViewFn(),
		publicationId: snapshotControl.current.publicationId,
		throughSequence: snapshotControl.current.throughSequence,
		simulationStep: snapshotControl.current.simulationStep,
		session: {
			...fixture.client.getStatusFn(),
			worldTime: snapshotControl.current.worldTime,
		},
		presentation: snapshotControl.current.presentation,
		view: {
			board: snapshotControl.current.board,
			hints: [
				...snapshotControl.current.hints,
			],
			detail: null,
			interaction: null,
		},
	}),
	getFatalErrorFn: () => captureControl.fatalError,
	observeBoardFn: () => () => state.closed.push("board-view"),
	subscribeViewFn: (listenerFn: () => void) => {
		state.transitionFn = (frame) => {
			snapshotControl.current = frame;
			listenerFn();
		};
		return () => state.closed.push("transitions");
	},
	presentation: Effect.runSync(createGamePresentationFx()),
} satisfies GameEngine;
export const sceneConfig = game.config;
export const createFx = (
	onCaptureDiagnosticFn?: Parameters<typeof createMainRuntimeFx>[0]["onCaptureDiagnosticFn"],
	selectedGame: GameEngine = game,
) =>
	createMainRuntimeFx({
		onCaptureDiagnosticFn,
		dragThreshold: 6,
		game: selectedGame,
		host: document.createElement("div"),
		onActivateFn: () => undefined,
		textures: {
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
	state.dropSettled = true;
	state.poseActive.clear();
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
