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
	it.each([
		{
			visualReady: false,
			cause: Cause.die(new Error("startup defect")),
		},
		{
			visualReady: true,
			cause: Cause.combine(
				Cause.fail(new Error("startup rejected")),
				Cause.die(new Error("startup defect")),
			),
		},
		{
			visualReady: false,
			cause: Cause.interrupt(),
		},
		{
			visualReady: true,
			cause: Cause.combine(Cause.fail(new Error("startup rejected")), Cause.interrupt()),
		},
	])(
		"raises settled nonrecoverable startup Cause instead of exposing Retry: %s",
		async ({ visualReady, cause }) => {
			vi.spyOn(console, "error").mockImplementation(() => undefined);
			vi.spyOn(console, "warn").mockImplementation(() => undefined);
			const caughtFn = vi.fn();
			const harness = await Effect.runPromise(
				renderStartupSplashFx({
					bootstrapFx: Effect.failCause(cause),
					catalog,
					visualReady,
					onFailureFn: caughtFn,
				}),
			);
			roots.push(harness.root);
			registries.push(harness.registry);
			await vi.waitFor(() => expect(caughtFn).toHaveBeenCalled());
			expect(caughtFn.mock.calls[0][0]).toEqual(cause);
			expect(harness.container.querySelector("[data-fatal]")).not.toBeNull();
			expect(harness.container.textContent).not.toContain("Retry");
		},
	);

	it("keeps startup loading until the splash is ready before starting its minimum display time", async () => {
		let resolveBootstrapFn!: (result: typeof readyResult) => void;
		const bootstrap = new Promise<typeof readyResult>((resolve) => {
			resolveBootstrapFn = resolve;
		});
		const harness = await Effect.runPromise(
			renderStartupSplashFx({
				bootstrapFx: Effect.promise(() => bootstrap),
				catalog,
			}),
		);
		roots.push(harness.root);
		registries.push(harness.registry);
		expect(harness.container.querySelector('[data-ui="StartupLoading"]')).not.toBeNull();
		await act(async () => harness.resolveVisible(performance.now()));

		await act(async () => vi.advanceTimersByTime(10_000));
		expect(harness.container.querySelector('[data-ui="StartupLoading"]')).not.toBeNull();
		expect(harness.router.state.location.pathname).toBe("/desktop");

		await act(async () => resolveBootstrapFn(readyResult));
		await vi.waitFor(() =>
			expect(harness.container.querySelector('[data-ui="StartupSplash"]')).not.toBeNull(),
		);
		expect(harness.container.querySelector('[data-ui="StartupSplashBackdrop"]')).not.toBeNull();
		expect(harness.container.querySelector('[data-ui="StartupSplashReveal"]')).not.toBeNull();
		expect(harness.container.textContent).toContain("Press Esc to continue");
		await act(async () => vi.advanceTimersByTime(4_000));
		expect(harness.router.state.location.pathname).toBe("/desktop");

		await act(async () => vi.advanceTimersByTime(1_000));
		await vi.waitFor(() =>
			expect(harness.router.state.location.pathname).toBe("/desktop/main-menu"),
		);
	});

	it("keeps startup failures on the same page and retries through Atom.fn", async () => {
		let attempt = 0;
		const harness = await Effect.runPromise(
			renderStartupSplashFx({
				bootstrapFx: Effect.suspend(() => {
					attempt += 1;
					return attempt === 1
						? Effect.fail(new Error("catalog failed"))
						: Effect.succeed(readyResult);
				}),
				catalog,
			}),
		);
		roots.push(harness.root);
		registries.push(harness.registry);
		await vi.waitFor(() => expect(harness.container.textContent).toContain("catalog failed"));
		await act(async () => harness.resolveVisible(performance.now()));
		await act(async () => vi.advanceTimersByTime(6_000));
		expect(harness.router.state.location.pathname).toBe("/desktop");
		const retry = harness.container.querySelector('[data-action="retry startup"]');
		if (!(retry instanceof HTMLButtonElement)) throw new Error("Retry button missing.");
		await act(async () => retry.click());
		await vi.waitFor(() => expect(attempt).toBe(2));
		await vi.waitFor(() =>
			expect(harness.container.querySelector('[data-ui="StartupSplash"]')).not.toBeNull(),
		);
		await act(async () => vi.advanceTimersByTime(5_000));
		await vi.waitFor(() =>
			expect(harness.router.state.location.pathname).toBe("/desktop/main-menu"),
		);
	});
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
