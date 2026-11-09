// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createRendererLifecycleFx } from "~/application-runtime/fx/createRendererLifecycleFx";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import type { GameMenuControl } from "~/game-menu/type/GameMenuControl";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const pauseListeners = new Set<() => void>();
beforeAll(async () => {
	const lifecycle = Effect.runSync(
		createRendererLifecycleFx(() => ({
			forceCloseFn: () => undefined,
			requestCloseFn: async () => undefined,
			waitUntilVisibleFn: async () => 0,
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
			onCloseFailedFn: () => () => undefined,
			onSystemPauseFn: (listenerFn) => {
				pauseListeners.add(listenerFn);
				return () => pauseListeners.delete(listenerFn);
			},
		})),
	);
	await Effect.runPromise(RendererRuntime.installFx(Layer.succeed(RendererLifecycle, lifecycle)));
});
afterAll(() => RendererRuntime.dispose());

it("keeps the menu pause reason through motion and host interruptions without losing accepted actions", async () => {
	const { game } = createGameEngineFixture();
	let menu: GameMenuControl | undefined;
	const readMenuFn = () => {
		if (menu === undefined) throw new Error("Missing Menu.");
		return menu;
	};
	const Probe = () => {
		menu = useGameMenuControl();
		useGameMenuPlayback(game, game.presentation);
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const updateFn = (fn: () => void) => act(async () => fn());
	const hostPauseFn = () => {
		for (const listener of pauseListeners) listener();
	};
	const renderFn = () => root.render(createElement(GameMenuProvider, null, createElement(Probe)));
	try {
		await updateFn(renderFn);
		expect(pauseListeners.size).toBe(1);
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("menu", false);
		await updateFn(() => {
			window.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					cancelable: true,
				}),
			);
		});
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("menu", true);
		await updateFn(() => {
			readMenuFn().completeEnterFn();
			readMenuFn().closeFn();
		});
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("menu", true);
		await updateFn(() => readMenuFn().completeExitFn());
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("menu", false);
		await updateFn(() => {
			expect(readMenuFn().beginActionFn("save")).toBe(true);
			hostPauseFn();
		});
		expect(readMenuFn().phase).toBe("entering");
		expect(readMenuFn().activeAction).toBe("save");
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("menu", true);
		await updateFn(() => {
			readMenuFn().completeActionFn("save");
			readMenuFn().completeEnterFn();
			readMenuFn().closeFn();
		});
		await updateFn(() => {
			hostPauseFn();
			readMenuFn().completeExitFn();
		});
		expect(readMenuFn().phase).toBe("entering");
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("menu", true);
		await updateFn(() => root.render(null));
		expect(pauseListeners.size).toBe(0);
		await updateFn(renderFn);
		expect(readMenuFn().phase).toBe("closed");
		expect(game.setPauseReasonFn).toHaveBeenLastCalledWith("menu", false);
	} finally {
		await updateFn(() => root.unmount());
		await Effect.runPromise(game.disposeWithoutSaveFx);
	}
});
