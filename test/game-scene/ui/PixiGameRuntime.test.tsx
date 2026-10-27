// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { StrictMode, act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { PixiGameProvider } from "~/game-scene/ui/PixiGameProvider";

const presentation = Effect.runSync(createGamePresentationFx());
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => ({
		presentation,
	}),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const owners = vi.hoisted(() => ({
	closeInteraction: vi.fn(),
	closeTextures: vi.fn(),
}));
vi.mock("~/tile-interaction/fx/createGameInteractionControlFx", () => ({
	createGameInteractionControlFx: () =>
		Effect.succeed({
			closeFx: Effect.sync(owners.closeInteraction),
		}),
}));
vi.mock("~/tile-rendering/fx/createTextureStoreFx", () => ({
	createTextureStoreFx: () =>
		Effect.succeed({
			closeFx: Effect.sync(owners.closeTextures),
		}),
}));

it("keeps provider capabilities through StrictMode remount then joins their exact release at renderer shutdown", async () => {
	Effect.runSync(RendererRuntime.installFx(Layer.empty));
	await RendererRuntime.runPromise(RendererRuntime.contextEffect);
	const host = document.createElement("div");
	const root = createRoot(host);
	const errors = vi.spyOn(console, "error");
	await act(async () => {
		root.render(createElement(StrictMode, null, createElement(PixiGameProvider)));
		await Promise.resolve();
	});
	expect(owners.closeInteraction).not.toHaveBeenCalled();
	expect(owners.closeTextures).not.toHaveBeenCalled();

	await RendererRuntime.dispose();
	expect(owners.closeInteraction).toHaveBeenCalledTimes(1);
	expect(owners.closeTextures).toHaveBeenCalledTimes(1);
	await act(async () => {
		root.unmount();
		await Promise.resolve();
	});
	expect(owners.closeInteraction).toHaveBeenCalledTimes(1);
	expect(owners.closeTextures).toHaveBeenCalledTimes(1);
	expect(errors).not.toHaveBeenCalled();
});
