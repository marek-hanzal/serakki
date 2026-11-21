// @vitest-environment jsdom
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { Effect, Fiber } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";
import {
	createFx,
	sceneConfig,
	state,
	resetSceneMocksFn,
} from "~test/game-scene/fx/createMainRuntimeFx.test/fixture";
const ActorIds = {
	firstColdFace: 10047,
	secondColdFace: 10048,
	firstPendingFace: 10049,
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

describe("main scene ownership", () => {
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
});
