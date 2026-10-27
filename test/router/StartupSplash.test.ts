import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
// @vitest-environment jsdom

import { Cause, Effect, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { renderStartupSplashFx } from "~test/router/renderStartupSplashFx";

const roots: Root[] = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const catalog: GameDirectoryCatalog = {
	awaitIdleFx: Effect.void,
	state: Effect.runSync(
		SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "loading",
		}),
	),
	refreshFx: Effect.void,
	importFileFx: () => Effect.die("unused"),
	installFx: () => Effect.die("unused"),
	removeFx: () => Effect.die("unused"),
};
const readyResult = {
	accent: "rose" as const,
	defaultPackageId: "canonical-built-in",
	cheatsAvailable: false,
	sound: {
		master: 100,
		music: 100,
		sfx: 100,
	},
	windowMode: "bordered" as const,
};

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	vi.useRealTimers();
	vi.restoreAllMocks();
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
		const harness = await Effect.runPromise(
			renderStartupSplashFx({
				bootstrapFx: Effect.failCause(cause),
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

	it("warms Main Menu under the splash and retains it until bootstrap and slow target loading settle", async () => {
		const menu = Promise.withResolvers<void>();
		const menuLoadFn = vi.fn(() => menu.promise);
		let resolveBootstrapFn!: (result: typeof readyResult) => void;
		const bootstrap = new Promise<typeof readyResult>((resolve) => {
			resolveBootstrapFn = resolve;
		});
		const harness = await Effect.runPromise(
			renderStartupSplashFx({
				bootstrapFx: Effect.promise(() => bootstrap),
				catalog,
				visualReady: true,
				beforeMainMenuLoadFn: menuLoadFn,
			}),
		);
		roots.push(harness.root);
		registries.push(harness.registry);
		await act(async () => harness.resolveVisible(performance.now()));

		await act(async () => vi.advanceTimersByTime(10_000));
		expect(harness.router.state.location.pathname).toBe("/desktop");

		expect(menuLoadFn).not.toHaveBeenCalled();
		await act(async () => resolveBootstrapFn(readyResult));
		await vi.waitFor(() => expect(menuLoadFn).toHaveBeenCalledOnce());
		expect(harness.container.querySelector('[data-ui="StartupSplash"]')).not.toBeNull();
		await act(async () => vi.advanceTimersByTime(10_000));
		expect(harness.container.querySelector('[data-ui="StartupSplash"]')).not.toBeNull();
		expect(harness.container.querySelector('[data-ui="LoadingScreen"]')).toBeNull();
		expect(harness.container.textContent).not.toContain("Main menu route");
		await act(async () => menu.resolve());
		await vi.waitFor(() =>
			expect(harness.router.state.location.pathname).toBe("/desktop/main-menu"),
		);
	});
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
