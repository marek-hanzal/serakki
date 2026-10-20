import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "~/_route";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import type { Game } from "~/installed-game/type/Game";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";
import { testGameRead } from "~test/support/testGameRead";
import { testGameRuntime } from "~test/support/testGameRuntime";

// This action proof supplies an admitted runtime; document startup is tested by its owning suite.
vi.mock("~/launcher/ui/LauncherStartupHydrator", () => ({
	LauncherStartupHydrator: () => null,
}));

// This domain lifecycle proof uses native routes; document head delivery has its own built smoke.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	HeadContent: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const packageId = "package-exit";
const roots: Array<ReturnType<typeof createRoot>> = [];
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

const deferred = () => {
	let resolve!: () => void;
	const promise = new Promise<void>((nextResolve) => {
		resolve = nextResolve;
	});
	return {
		promise,
		resolve,
	};
};

const createGame = (disposeFx: Game["disposeFx"]): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId,
		contentHash: "content-exit",
		title: testGameDirectoryConfig.meta.title,
		runtime: "mini" as const,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	disposeFx,
	disposeWithoutSaveFx: Effect.void,
	manualSaveFx: Effect.void,
	listSavesFx: Effect.succeed([]),
	prepareRestoreFx: () => Effect.succeed(Effect.void),
	flushSaveFx: Effect.void,
	resources: [],
	getResourceUrlFn: () => "blob:test",
	...Effect.runSync(makeTestGameTransitionFieldsFx(testGameRuntime)),
	readFn: testGameRead,
	runFn: () => Promise.reject(new Error("Not used by this test.")),
	saveKey: {
		packageId,
	},
	subscribeFn: () => () => undefined,
	subscribeEventsFn: () => () => undefined,
});

const createHarness = async (game: Game) => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => createGameEngineResourceFx(game),
	});
	runtimes.push(rendererRuntime);
	const usesFakeTimers = vi.isFakeTimers();
	if (usesFakeTimers) vi.useRealTimers();
	const resource = await rendererRuntime
		.runPromise(adoptTestGameEngineResourceFx(packageId))
		.finally(() => {
			if (usesFakeTimers) vi.useFakeTimers();
		});
	const router = createRouter({
		routeTree,
		isServer: false,
		context: createTestRootContextFn({
			rendererRuntime,
		}),
		history: createMemoryHistory({
			initialEntries: [
				`/desktop/game/${packageId}/action/exit`,
			],
		}),
	});
	return {
		rendererRuntime,
		resource,
		router,
	};
};

const renderRouter = async (router: Awaited<ReturnType<typeof createHarness>>["router"]) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(document);
	roots.push(root);
	await act(async () => {
		root.render(
			createElement(RouterProvider, {
				router,
			}),
		);
		await vi.advanceTimersByTimeAsync(0);
	});
	return document.body;
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.useRealTimers();
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

describe("game exit action route", () => {
	it("shows the pending close state, finalizes once and remains on the completed frame", async () => {
		const gate = deferred();
		const dispose = vi.fn();
		const game = createGame(
			Effect.promise(async () => {
				dispose();
				await gate.promise;
			}),
		);
		const { rendererRuntime, router } = await createHarness(game);
		const subscribeTransitionsFn = vi.spyOn(game, "subscribeTransitionsFn");
		const loading = router.load();
		const container = await renderRouter(router);

		expect(dispose).toHaveBeenCalledOnce();
		expect(container.textContent).toContain("Saving and exiting Serakki…");
		expect(container.querySelector('[data-ui="Board"]')).toBeNull();
		expect(container.querySelector('[data-ui="GameMenu"]')).toBeNull();
		expect(subscribeTransitionsFn).not.toHaveBeenCalled();

		await act(async () => {
			gate.resolve();
			await vi.advanceTimersByTimeAsync(2_500);
			await loading;
		});

		expect(dispose).toHaveBeenCalledOnce();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
		expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/action/exit`);
		expect(container.querySelectorAll("button")).toHaveLength(0);
	});

	it("logs failed finalization but still completes without recovery UI", async () => {
		const failure = new Error("disk full");
		const { rendererRuntime, resource, router } = await createHarness(
			createGame(Effect.fail(failure)),
		);
		const loading = router.load();
		const container = await renderRouter(router);

		await act(async () => {
			await vi.advanceTimersByTimeAsync(2_500);
			await loading;
		});

		expect(container.textContent).not.toContain("Retry");
		expect(container.textContent).not.toContain("Force");
		expect(vi.mocked(console.error).mock.calls.map((call) => call[0])).toEqual([
			"Serakki controlled close finalization failed; closing anyway.",
		]);
		expect(vi.mocked(console.error).mock.calls[0]?.[0]).toBe(
			"Serakki controlled close finalization failed; closing anyway.",
		);
		const loggedCause = vi.mocked(console.error).mock.calls[0]?.[1];
		expect(loggedCause).toBeInstanceOf(CriticalGameLifecycleError);
		expect(loggedCause).toMatchObject({
			operation: "game-leave",
			cause: failure,
		});
		const currentFailure = rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)).pipe(
				Effect.flip,
			),
		);
		expect(currentFailure).toBe(loggedCause);
		expect(() => resource.assertUsableFn()).toThrow(loggedCause);
	});

	it("joins the retained fail-stop finalization for the terminal close attempt", async () => {
		let disposeAttempts = 0;
		const firstFailure = new Error("ordinary leave failed");
		const game = createGame(
			Effect.suspend(() => {
				disposeAttempts += 1;
				return disposeAttempts === 1 ? Effect.fail(firstFailure) : Effect.void;
			}),
		);
		const { rendererRuntime, resource, router } = await createHarness(game);
		router.history.replace(`/desktop/game/${packageId}/action/leave?destination=main-menu`);
		const leaving = router.load();
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2_500);
		await leaving;
		expect(() => resource.assertUsableFn()).toThrow();
		expect(disposeAttempts).toBe(1);
		const firstLifecycleFailure = rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)).pipe(
				Effect.flip,
			),
		);

		const exiting = router.navigate({
			to: "/desktop/game/$packageId/action/exit",
			params: {
				packageId,
			},
			replace: true,
		});
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2_500);
		await exiting;

		expect(disposeAttempts).toBe(1);
		const terminalLifecycleFailure = rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)).pipe(
				Effect.flip,
			),
		);
		expect(terminalLifecycleFailure).toBe(firstLifecycleFailure);
		expect(router.state.location.pathname).toBe(`/desktop/game/${packageId}/action/exit`);
	});
});
