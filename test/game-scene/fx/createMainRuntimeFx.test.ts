// @vitest-environment jsdom
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { boardCellSize } from "~/game-scene/constant/boardCellSize";
import { Cause, Deferred, Effect, Exit, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";
import {
	closeControl,
	createFx,
	sceneConfig,
	state,
	transition,
	resetSceneMocksFn,
	preparationControl,
	snapshotControl,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";
const ActorIds = {
	firstColdFace: 10047,
	secondColdFace: 10048,
	firstPendingFace: 10049,
	unavailableFace: 10050,
	unavailablePending: 10051,
	lateFace: 10052,
};

beforeEach(resetSceneMocksFn);
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const createWorkerGameFx = Effect.fnUntraced(function* () {
	const transport = yield* createGameWorkerTransportFixtureFx();
	vi.stubGlobal("Worker", transport.Worker);
	const client = yield* createGameWorkerClientFx({
		sessionId: crypto.randomUUID(),
		open: {
			config: compileGameConfigFn(serializeGameConfigFn(sceneConfig)),
			initial: {
				kind: "new",
			},
			preferences: {
				simpleMode: false,
				cheats: false,
			},
			simulation: {
				mode: "automatic",
				speedUpMultiplier: 1,
			},
			persistence: {
				kind: "none",
			},
		},
	});
	const disposeFx = Effect.promise(() => client.closeFn("discard"));
	return yield* createGameEngineResourceFx({
		...client,
		config: sceneConfig,
		resources: [],
		disposeFx,
		disposeWithoutSaveFx: disposeFx,
		getResourceUrlFn: () => {
			throw new Error("This empty Board has no media.");
		},
	});
});

const teardownOrder = [
	"submission",
	"transitions",
	"board-view",
	"appearance",
	"resize",
	"transition-presenter",
	"reconciler",
	"camera",
	"drag",
	"presentation",
	"drop-presentation",
	"grab",
	"graphics",
	"background",
	"board-ao",
	"lighting",
	"animator",
	"actors",
	"surface",
	"feedback",
	"driver",
	"application",
];

describe("main scene ownership", () => {
	it("captures the live viewport center for Drop and retires the location during transition and close", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const scene = yield* createFx();
					state.unproject.mockReturnValue({
						x: boardCellSize * 2.4,
						y: boardCellSize * 1.3,
					});
					expect(yield* scene.readViewportCenterLocationFx).toEqual({
						space: transition.board.space,
						position: {
							x: 2,
							y: 1,
						},
					});
					expect(state.unproject).toHaveBeenLastCalledWith({
						x: 400,
						y: 300,
					});
					state.unproject.mockReturnValue({
						x: -boardCellSize * 4,
						y: boardCellSize * 8,
					});
					expect(yield* scene.readViewportCenterLocationFx).toEqual({
						space: transition.board.space,
						position: {
							x: 0,
							y: 2,
						},
					});
					state.boardSettled = false;
					expect(yield* scene.readViewportCenterLocationFx).toBeNull();
					state.boardSettled = true;
					yield* scene.closeFx;
					expect(yield* scene.readViewportCenterLocationFx).toBeNull();
				}),
			),
		);
	});
	it("activates a prepared automatic Worker before releasing scene pause and advances on its clock", async () => {
		await Effect.runPromise(
			Effect.gen(function* () {
				const { game } = yield* createWorkerGameFx();
				expect(game.getStatusFn().lifecycle).toBe("prepared");
				expect(game.getStatusFn().playback.running).toBe(false);
				// Force the cold frame handoff even if the Worker published before the host
				// finished applying its loading pause. Only the live scene readers may remain.
				const firstView = game.getViewFn();
				vi.spyOn(game, "getViewFn").mockReturnValueOnce({
					...firstView,
					view: {
						...firstView.view,
						board: null,
					},
				});
				const retiredView = vi.fn();
				const retiredFatal = vi.fn();
				const subscribeViewFn = game.subscribeViewFn;
				const subscribeFatalErrorFn = game.subscribeFatalErrorFn;
				vi.spyOn(game, "subscribeViewFn").mockImplementationOnce((listenerFn) => {
					const releaseFn = subscribeViewFn(listenerFn);
					return () => {
						releaseFn();
						retiredView();
					};
				});
				vi.spyOn(game, "subscribeFatalErrorFn").mockImplementationOnce((listenerFn) => {
					const releaseFn = subscribeFatalErrorFn(listenerFn);
					return () => {
						releaseFn();
						retiredFatal();
					};
				});
				yield* Effect.acquireRelease(
					createFx(undefined, game),
					(runtime) => runtime.closeFx,
				);
				expect(retiredView).toHaveBeenCalledOnce();
				expect(retiredFatal).toHaveBeenCalledOnce();
				expect(game.getStatusFn().lifecycle).toBe("active");
				expect(game.getStatusFn().playback.running).toBe(true);
				const step = game.getViewFn().simulationStep;
				yield* Effect.promise(() =>
					vi.waitFor(() => expect(game.getViewFn().simulationStep).toBeGreaterThan(step)),
				);
			}).pipe(Effect.scoped),
		);
	});
	it("keeps the Worker paused when scene acquisition retires before a pending route release settles", async () => {
		await Effect.runPromise(
			Effect.gen(function* () {
				const { game } = yield* createWorkerGameFx();
				const entered = Promise.withResolvers<void>();
				const release = Promise.withResolvers<void>();
				const setPauseReasonFn = game.setPauseReasonFn;
				let routeReply: Promise<void> | undefined;
				const pause = vi
					.spyOn(game, "setPauseReasonFn")
					.mockImplementation((reason, paused) => {
						if (reason === "route" && !paused) {
							routeReply = (async () => {
								entered.resolve();
								await release.promise;
								await setPauseReasonFn(reason, paused);
							})();
							return routeReply;
						}
						return setPauseReasonFn(reason, paused);
					});
				const pending = yield* Effect.forkChild(createFx(undefined, game));
				try {
					yield* Effect.promise(() => entered.promise);
					expect(game.getStatusFn().lifecycle).toBe("active");
					expect(game.getStatusFn().playback.running).toBe(false);
					yield* Fiber.interrupt(pending);
					expect(state.closed).toContain("application");
					release.resolve();
					if (routeReply === undefined)
						throw new Error("Missing admitted route release.");
					const settledRoute = routeReply;
					yield* Effect.promise(() => settledRoute);
					expect(pause).not.toHaveBeenCalledWith("board", false);
					expect(game.getStatusFn().playback.running).toBe(false);
				} finally {
					release.resolve();
				}
			}).pipe(Effect.scoped),
		);
	});

	it("pins lighting and fixed-front progress to the committed Board publication", async () => {
		const environment = GameViewSchema.shape.board.unwrap().shape.environment.parse({
			atmosphereUid: transition.board.environment.atmosphereUid,
			transition: {
				fromAtmosphereUid: transition.board.environment.atmosphereUid,
				progress: 0.2,
			},
		});
		const initial = {
			...transition,
			simulationStep: 3,
			board: {
				...transition.board,
				environment,
			},
		};
		snapshotControl.current = initial;
		const runtime = await Effect.runPromise(createFx());
		expect(preparationControl.readEnvironmentFn().transition?.progress).toBe(0.2);
		preparationControl.applyLightingFrameFn.mockClear();
		const next = {
			...initial,
			publicationId: 1,
			simulationStep: 5,
			worldTime: 45,
			board: {
				...initial.board,
				environment: structuredClone(environment),
			},
		};
		preparationControl.applyTransitionFn(next, "present");
		expect(preparationControl.applyLightingFrameFn).toHaveBeenLastCalledWith(next);
		expect(preparationControl.readEnvironmentFn().transition?.progress).toBe(0.2);
		// A Board arrival hydrates only its own published environment.
		const arrived = {
			...next,
			publicationId: 2,
			simulationStep: 8,
			worldTime: 45.1125,
			board: {
				...next.board,
				boardEpoch: next.board.boardEpoch + 1,
			},
		};
		preparationControl.applyTransitionFn(arrived, "board-arrive");
		expect(preparationControl.applyLightingFrameFn).toHaveBeenLastCalledWith(arrived);
		expect(preparationControl.readEnvironmentFn().transition?.progress).toBe(0.2);
		const coalesced = {
			...arrived,
			publicationId: 3,
			simulationStep: 10,
			worldTime: 45.1875,
		};
		preparationControl.applyTransitionFn(coalesced, "hydrate");
		expect(preparationControl.applyLightingFrameFn).toHaveBeenLastCalledWith(coalesced);
		expect(preparationControl.readEnvironmentFn().transition?.progress).toBe(0.2);
		const reset = {
			...coalesced,
			publicationId: 4,
			simulationStep: 90,
			worldTime: 90,
			presentation: "reset" as const,
			board: {
				...coalesced.board,
				environment: {
					...structuredClone(environment),
				},
			},
		};
		preparationControl.applyTransitionFn(reset, "hydrate");
		expect(preparationControl.applyLightingFrameFn).toHaveBeenLastCalledWith(reset);
		expect(preparationControl.readEnvironmentFn().transition?.progress).toBe(0.2);
		await Effect.runPromise(runtime.closeFx);
	});
	it("starts cold acquisition from the latest pinned clock without replaying elapsed history", async () => {
		snapshotControl.current = {
			...transition,
			worldTime: 1439.9625,
		};
		const epoch = {
			...transition,
			publicationId: 1,
			throughSequence: 1,
			simulationStep: 1,
			worldTime: 0,
		};
		preparationControl.beforeLightingFn = () => {
			snapshotControl.current = epoch;
		};
		const ready = Effect.runSync(Deferred.make<void>());
		preparationControl.backgroundFx = Deferred.await(ready);
		const pending = Effect.runFork(createFx());
		await vi.waitFor(() =>
			expect(preparationControl.initialLightingFn).toHaveBeenCalledWith(0),
		);
		const latest = {
			...epoch,
			publicationId: 3,
			throughSequence: 3,
			simulationStep: 66,
			worldTime: 2.4375,
		};
		state.transitionFn(latest);
		Effect.runSync(Deferred.succeed(ready, undefined));
		const runtime = await Effect.runPromise(Fiber.join(pending));
		expect(preparationControl.applyLightingFrameFn).toHaveBeenCalledExactlyOnceWith(latest);
		expect(preparationControl.initialPresenterFn).toHaveBeenCalledWith(latest);
		await Effect.runPromise(runtime.closeFx);
	});

	it("waits for every cold Board face then flushes its exact owned frame without browser frames", async () => {
		const runtime = await Effect.runPromise(createFx());
		vi.clearAllMocks();
		const first = createDragActor(createItem(ActorIds.firstColdFace, 0));
		const second = createDragActor(createItem(ActorIds.secondColdFace, 1));
		const pending = createDragActor(createItem(ActorIds.firstPendingFace, 0)).currentVisual;
		first.currentVisual.textureState = "ready";
		first.pendingVisual = pending;
		pending.textureState = "loading";
		second.currentVisual.textureState = "loading";
		for (const actor of [
			first,
			second,
		]) {
			state.actors.set(actor.instanceId, actor);
		}
		const browserFrame = vi.spyOn(window, "requestAnimationFrame");
		const rendered = state.renderBoardFn();
		expect(state.flush).not.toHaveBeenCalled();
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: second.currentVisual,
			}),
		);
		await Promise.resolve();
		expect(state.flush).not.toHaveBeenCalled();
		first.currentVisual = pending;
		first.pendingVisual = null;
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: pending,
			}),
		);
		await rendered;
		expect(state.flush).toHaveBeenCalledOnce();
		expect(browserFrame).not.toHaveBeenCalled();
		await Effect.runPromise(runtime.closeFx);
	});
	it("rejects cancellation of a cold face without acknowledging a Board render", async () => {
		const actor = createDragActor(createItem(ActorIds.unavailableFace, 0));
		const pending = createDragActor(createItem(ActorIds.unavailablePending, 0)).currentVisual;
		actor.currentVisual.textureState = "ready";
		actor.pendingVisual = pending;
		pending.textureState = "loading";
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const rendered = state.renderBoardFn();
		Effect.runSync(
			runVisualReadinessFx({
				kind: "cancel",
				visual: pending,
			}),
		);
		await expect(rendered).rejects.toThrow("The Board artwork is unavailable.");
		expect(state.flush).not.toHaveBeenCalled();
		await Effect.runPromise(runtime.closeFx);
	});
	it("does not flush a retired scene when its cold face becomes ready after close", async () => {
		const actor = createDragActor(createItem(ActorIds.lateFace, 0));
		actor.currentVisual.textureState = "loading";
		state.actors.set(actor.instanceId, actor);
		const runtime = await Effect.runPromise(createFx());
		const rendered = state.renderBoardFn();
		await Effect.runPromise(runtime.closeFx);
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: actor.currentVisual,
			}),
		);
		await rendered;
		expect(state.flush).not.toHaveBeenCalled();
	});
	it("does not repaint outgoing contents from resize or appearance callbacks", async () => {
		const runtime = await Effect.runPromise(createFx());
		vi.clearAllMocks();
		state.boardSettled = false;
		state.resizeFn();
		state.appearanceFn();
		expect(state.redraw).not.toHaveBeenCalled();
		expect(state.hydrate).not.toHaveBeenCalled();
		expect(state.refreshVisuals).not.toHaveBeenCalled();
		state.boardSettled = true;
		state.resizeFn();
		state.appearanceFn();
		expect(state.hydrate).toHaveBeenCalledOnce();
		expect(state.refreshVisuals).toHaveBeenCalledOnce();
		await Effect.runPromise(runtime.closeFx);
	});
	it("joins interrupted and concurrent close callers before destroying the application, while route textures survive", async () => {
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				);
				const runtime = yield* createFx();
				state.graphicsListeners.forEach((listenerFn) => listenerFn());
				expect(state.refreshLighting).toHaveBeenCalledOnce();
				const closer = yield* Effect.forkChild(runtime.closeFx);
				yield* Deferred.await(entered);
				const dropAdmissionClosed = state.closed.includes("submission");
				const interrupted = yield* Effect.forkChild(Fiber.interrupt(closer));
				const joined = yield* Effect.forkChild(runtime.closeFx);
				yield* Effect.yieldNow;
				expect(state.closed).toEqual(teardownOrder.slice(0, 6));
				expect(closer.pollUnsafe()).toBeUndefined();
				expect(joined.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				yield* Fiber.join(interrupted);
				yield* Fiber.join(joined);
				expect(dropAdmissionClosed).toBe(true);
				expect(state.closed).toEqual(teardownOrder);
				state.graphicsListeners.forEach((listenerFn) => listenerFn());
				expect(state.refreshLighting).toHaveBeenCalledOnce();
				expect(state.textureClose).not.toHaveBeenCalled();
				yield* runtime.closeFx;
				expect(state.closed).toEqual(teardownOrder);
			}),
		);
	});
	it("shares the exact failed close settlement after attempting every owner in dependency order", async () => {
		const reconcilerDefect = new Error("reconciler close");
		const actorDefect = new Error("actor close");
		const firstCause = Cause.combine(Cause.die(reconcilerDefect), Cause.interrupt(91));
		const secondCause = Cause.die(actorDefect);
		closeControl.failures.set("reconciler", firstCause);
		closeControl.failures.set("actors", secondCause);
		await Effect.runPromise(
			Effect.gen(function* () {
				const entered = yield* Deferred.make<void>();
				const release = yield* Deferred.make<void>();
				closeControl.barrierFx = Deferred.succeed(entered, undefined).pipe(
					Effect.andThen(Deferred.await(release)),
				);
				const runtime = yield* createFx();
				const first = yield* Effect.forkChild(Effect.exit(runtime.closeFx));
				yield* Deferred.await(entered);
				const second = yield* Effect.forkChild(Effect.exit(runtime.closeFx));
				yield* Effect.yieldNow;
				expect(second.pollUnsafe()).toBeUndefined();
				yield* Deferred.succeed(release, undefined);
				const firstExit = yield* Fiber.join(first);
				const secondExit = yield* Fiber.join(second);
				const repeatedExit = yield* Effect.exit(runtime.closeFx);
				for (const exit of [
					firstExit,
					secondExit,
					repeatedExit,
				]) {
					expect(Exit.isFailure(exit)).toBe(true);
					if (Exit.isFailure(exit)) {
						expect(exit.cause.reasons).toMatchObject([
							{
								_tag: "Die",
								defect: reconcilerDefect,
							},
							{
								_tag: "Interrupt",
								fiberId: 91,
							},
							{
								_tag: "Die",
								defect: actorDefect,
							},
						]);
						const defects = exit.cause.reasons.filter(Cause.isDieReason);
						expect(defects[0]?.defect).toBe(reconcilerDefect);
						expect(defects[1]?.defect).toBe(actorDefect);
					}
				}
				if (Exit.isFailure(firstExit) && Exit.isFailure(repeatedExit))
					expect(repeatedExit.cause).toBe(firstExit.cause);
				expect(state.closed).toEqual(teardownOrder);
				expect(state.textureClose).not.toHaveBeenCalled();
			}),
		);
	});
	it("rolls back all admitted owners without replacing the acquisition cause with a cleanup defect", async () => {
		state.failAt = "surface";
		const cleanupDefect = new Error("actor cleanup");
		const cleanupCause = Cause.die(cleanupDefect);
		closeControl.failures.set("actors", cleanupCause);
		const result = await Effect.runPromiseExit(createFx());
		expect(Exit.isFailure(result)).toBe(true);
		expect(state.closed).toEqual([
			"board-view",
			"feedback",
			"animator",
			"driver",
			"actors",
			"application",
		]);
		if (Exit.isFailure(result)) {
			expect(result.cause.reasons).toMatchObject([
				{
					_tag: "Die",
					defect: state.failure,
				},
				{
					_tag: "Die",
					defect: cleanupDefect,
				},
			]);
			expect(Cause.hasFails(result.cause)).toBe(false);
			const defects = result.cause.reasons.filter(Cause.isDieReason);
			expect(defects[0]?.defect).toBe(state.failure);
			expect(defects[1]?.defect).toBe(cleanupDefect);
		}
	});
	it("keeps actors before parent layers on later initialization failure and suppresses late native callbacks", async () => {
		state.failAt = "reconciler";
		await Effect.runPromiseExit(createFx());
		expect(state.closed).toEqual([
			"submission",
			"transitions",
			"board-view",
			...teardownOrder.slice(7),
		]);
		state.failAt = "";
		state.closed = [];
		const runtime = await Effect.runPromise(createFx());
		await Effect.runPromise(runtime.closeFx);
		vi.clearAllMocks();
		state.resizeFn();
		state.appearanceFn();
		state.transitionFn(transition);
		expect(state.redraw).not.toHaveBeenCalled();
		expect(state.refreshVisuals).not.toHaveBeenCalled();
		expect(state.present).not.toHaveBeenCalled();
	});
});
