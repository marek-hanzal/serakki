import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
// @vitest-environment jsdom

import { Cause, Effect, Layer, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import { renderStartupSplashFx } from "~test/router/renderStartupSplashFx";

vi.mock("~/launcher/fx/preloadLauncherLogoFx", () => ({
	preloadLauncherLogoFx: () => Effect.void,
}));

const roots: Root[] = [];
const registries: AtomRegistry.AtomRegistry[] = [];
let refreshFx: Effect.Effect<void, unknown> = Effect.void;
const catalog: GameDirectoryCatalog = {
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "ready",
			games: [],
		}),
	),
	refreshFx: Effect.suspend(() => refreshFx),
	importFileFx: () => Effect.die("unused"),

	removeFx: () => Effect.die("unused"),
};
beforeEach(() => {
	refreshFx = Effect.void;
	vi.useFakeTimers();
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("serakki", {
		preferences: {
			readFn: async () => TestPlayerPreferences,
		},
	});
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

describe("StartupSplash", () => {
	it("raises a mixed startup Cause at the mounted route boundary", async () => {
		const cause = Cause.combine(
			Cause.fail(new Error("startup rejected")),
			Cause.die(new Error("startup defect")),
		);
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		const caughtFn = vi.fn();
		refreshFx = Effect.failCause(cause);
		const harness = await Effect.runPromise(
			renderStartupSplashFx({
				catalog,
				visualReady: true,
				onFailureFn: caughtFn,
			}),
		);
		roots.push(harness.root);
		registries.push(harness.registry);
		await vi.waitFor(() => expect(caughtFn).toHaveBeenCalled());
		expect(caughtFn.mock.calls[0][0]).toEqual(cause);
	});

	it("paints only the backdrop until the launcher logo is decoded", async () => {
		const harness = await Effect.runPromise(
			renderStartupSplashFx({
				catalog,
				visualReady: false,
			}),
		);
		roots.push(harness.root);
		registries.push(harness.registry);
		await act(async () => harness.resolveVisible(performance.now()));

		expect(harness.container.querySelector('[data-ui="StartupSplashBackdrop"]')).not.toBeNull();
		expect(harness.container.querySelector('[data-ui="StartupSplashReveal"]')).toBeNull();
		expect(harness.container.querySelector('[data-ui="LauncherLogoArtwork"]')).toBeNull();
	});

	it("warms Main Menu under the splash and retains it until bootstrap and slow target loading settle", async () => {
		const menu = Promise.withResolvers<void>();
		const menuLoadFn = vi.fn(() => menu.promise);
		const refresh = Promise.withResolvers<void>();
		refreshFx = Effect.promise(() => refresh.promise);
		const harness = await Effect.runPromise(
			renderStartupSplashFx({
				catalog,
				visualReady: true,
				beforeMainMenuLoadFn: menuLoadFn,
			}),
		);
		roots.push(harness.root);
		registries.push(harness.registry);
		await act(async () => harness.resolveVisible(performance.now()));

		await act(async () => vi.advanceTimersByTime(10_000));
		expect(harness.router.state.location.pathname).toBe("/");

		expect(menuLoadFn).not.toHaveBeenCalled();
		await act(async () => {
			refresh.resolve();
			await vi.waitFor(() => expect(menuLoadFn).toHaveBeenCalledOnce());
		});
		expect(harness.container.querySelector('[data-ui="StartupSplash"]')).not.toBeNull();
		await act(async () => vi.advanceTimersByTime(10_000));
		expect(harness.container.querySelector('[data-ui="StartupSplash"]')).not.toBeNull();
		expect(harness.container.querySelector('[data-ui="LoadingScreen"]')).toBeNull();
		expect(harness.container.textContent).not.toContain("Main menu route");
		await act(async () => {
			menu.resolve();
			await vi.waitFor(() =>
				expect(harness.router.state.location.pathname).toBe("/main-menu"),
			);
		});
	});
});

beforeAll(() =>
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.merge(TestRendererLayer, Layer.succeed(GameDirectoryCatalog, catalog)),
		),
	),
);
afterAll(() => RendererRuntime.dispose());
