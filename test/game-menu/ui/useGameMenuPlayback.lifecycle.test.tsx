// @vitest-environment jsdom

import { Cause, Deferred, Effect, Layer } from "effect";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const games: GameEngine[] = [];
const roots: Root[] = [];
const releases: Array<Deferred.Deferred<void>> = [];
const pauseListeners = new Set<() => void>();
const capturedListeners: Array<() => void> = [];
let releaseSubscriptionFx: Effect.Effect<void> = Effect.void;
beforeAll(() =>
	Effect.runPromise(
		RendererRuntime.installFx(
			Layer.succeed(RendererLifecycle, {
				waitUntilVisibleFx: Effect.succeed(0),
				subscribeCloseFailuresFx: () => Effect.void,
				subscribeSimulationPauseFx: () => Effect.void,
				subscribeSystemPauseFx: (listenerFn) =>
					Effect.acquireRelease(
						Effect.sync(() => {
							pauseListeners.add(listenerFn);
							capturedListeners.push(listenerFn);
							return releaseSubscriptionFx;
						}),
						(releaseFx) =>
							Effect.sync(() => pauseListeners.delete(listenerFn)).pipe(
								Effect.andThen(releaseFx),
							),
					),
			}),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
afterEach(async () => {
	await act(async () => {
		for (const release of releases.splice(0))
			Effect.runSync(Deferred.succeed(release, undefined));
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const game of games.splice(0)) await Effect.runPromise(game.disposeWithoutSaveFx);
	pauseListeners.clear();
	capturedListeners.splice(0);
	releaseSubscriptionFx = Effect.void;
	vi.restoreAllMocks();
});
const createGameFn = () => {
	const { game } = createGameEngineFixture();
	games.push(game);
	return game;
};
const createHarnessFn = () => {
	let menu: GameMenuControl | undefined;
	const MenuProbe = () => {
		menu = useGameMenuControl();
		return null;
	};
	const Playback = ({ game }: { readonly game: GameEngine }) => {
		useGameMenuPlayback(game, game.presentation);
		return "playing";
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	roots.push(root);
	return {
		container,
		readMenuFn: () => {
			if (menu === undefined) throw new Error("Missing Menu.");
			return menu;
		},
		renderFn: (game?: GameEngine) =>
			act(async () =>
				root.render(
					<GameMenuProvider>
						<MenuProbe />
						{game === undefined ? null : <Playback game={game} />}
					</GameMenuProvider>,
				),
			),
	};
};

it("ignores queued native pause callbacks from a replaced Game and a departed Board", async () => {
	const first = createGameFn(),
		second = createGameFn(),
		harness = createHarnessFn();
	await harness.renderFn(first);
	const retiredFn = capturedListeners[0];
	if (retiredFn === undefined) throw new Error("Missing first pause callback.");
	await harness.renderFn(second);
	expect(pauseListeners.size).toBe(1);
	await act(async () => retiredFn());
	expect(harness.readMenuFn().phase).toBe("closed");
	const currentFn = capturedListeners[1];
	if (currentFn === undefined) throw new Error("Missing current pause callback.");
	await act(async () => currentFn());
	expect(harness.readMenuFn().phase).toBe("entering");
	await act(async () => {
		harness.readMenuFn().completeEnterFn();
		harness.readMenuFn().closeFn();
	});
	await act(async () => harness.readMenuFn().completeExitFn());
	await harness.renderFn();
	await act(async () => currentFn());
	expect(harness.readMenuFn().phase).toBe("closed");
	expect(pauseListeners.size).toBe(0);
	expect(first.failStopFn).not.toHaveBeenCalled();
	expect(second.failStopFn).not.toHaveBeenCalled();
});

it("reports a rejected playback control once to its exact Game", async () => {
	const first = createGameFn(),
		harness = createHarnessFn();
	const error = new Error("Playback request failed");
	vi.spyOn(first, "setPauseReasonFn").mockRejectedValue(error);
	await harness.renderFn(first);
	await vi.waitFor(() => expect(first.failStopFn).toHaveBeenCalledOnce());
	expect(first.failStopFn).toHaveBeenCalledWith("presentation", expect.anything());
});

it("publishes delayed unsubscribe defects only through the retired Game's fatal owner", async () => {
	const release = Deferred.makeUnsafe<void>();
	releases.push(release);
	const defect = new Error("Native unsubscribe failed after departure");
	releaseSubscriptionFx = Deferred.await(release).pipe(Effect.andThen(Effect.die(defect)));
	const first = createGameFn(),
		second = createGameFn(),
		harness = createHarnessFn();
	await harness.renderFn(first);
	releaseSubscriptionFx = Effect.void;
	await harness.renderFn(second);
	expect(first.failStopFn).not.toHaveBeenCalled();
	await act(async () => Effect.runSync(Deferred.succeed(release, undefined)));
	await vi.waitFor(() => expect(first.failStopFn).toHaveBeenCalledOnce());
	const cause = vi.mocked(first.failStopFn).mock.calls[0]?.[1];
	if (!Cause.isCause(cause)) throw new Error("Expected unsubscribe Cause.");
	expect(cause.reasons).toContainEqual(
		expect.objectContaining({
			_tag: "Die",
			defect,
		}),
	);
	expect(second.failStopFn).not.toHaveBeenCalled();
	expect(harness.container.textContent).toBe("playing");
});
