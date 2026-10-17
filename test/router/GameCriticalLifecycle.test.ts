import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "~/_route";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import type { Game } from "~/installed-game/type/Game";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";
import { testGameRead } from "~test/support/testGameRead";
import { testGameRuntime } from "~test/support/testGameRuntime";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const packageId = "package-critical";
const roots: Array<ReturnType<typeof createRoot>> = [];
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

const createGame = ({
	disposeFx = Effect.void,
	disposeWithoutSaveFx = Effect.void,
}: {
	readonly disposeFx?: Game["disposeFx"];
	readonly disposeWithoutSaveFx?: Game["disposeWithoutSaveFx"];
} = {}): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId,
		contentHash: "content-critical",
		title: testGameDirectoryConfig.meta.title,
		runtime: "mini" as const,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	disposeFx,
	disposeWithoutSaveFx,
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

const installElectronApi = (clear: () => Promise<void> = () => Promise.resolve()) => {
	const forceClose = vi.fn();
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			save: {
				clearFn: clear,
				readFn: () => Promise.resolve(null),
				writeFn: () => Promise.resolve(),
			},
			lifecycle: {
				forceCloseFn: forceClose,
			},
		},
	});
	return forceClose;
};

const createHarness = async ({
	initialPath,
	game,
}: {
	readonly initialPath: string;
	readonly game?: Game;
}) => {
	const { rendererRuntime } = createTestRendererRuntime({
		clearSaveFx: (key) =>
			Effect.tryPromise({
				try: () => readTestRendererApiFn().save.clearFn(key),
				catch: (cause) => cause,
			}),
		createResourceFx: () =>
			game === undefined ? Effect.never : createGameEngineResourceFx(game),
	});
	runtimes.push(rendererRuntime);
	const usesFakeTimers = vi.isFakeTimers();
	if (usesFakeTimers) vi.useRealTimers();
	const resource = await (game === undefined
		? Promise.resolve(null)
		: rendererRuntime.runPromise(adoptTestGameEngineResourceFx(packageId))
	).finally(() => {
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
				initialPath,
			],
		}),
	});
	return {
		resource,
		router,
	};
};

type TestRouter = Awaited<ReturnType<typeof createHarness>>["router"];

const loadWithMinimum = async (router: TestRouter) => {
	const loading = router.load();
	await vi.advanceTimersByTimeAsync(0);
	await vi.advanceTimersByTimeAsync(2_500);
	await loading;
};

const renderRouter = async (router: TestRouter) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () => {
		root.render(
			createElement(RouterProvider, {
				router,
			}),
		);
	});
	return container;
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	installElectronApi();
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

describe("critical Game route lifecycle", () => {
	it("ends the renderer after failed leave and never republishes the frozen Game", async () => {
		const failure = new Error("disk full");
		const { resource, router } = await createHarness({
			initialPath: `/desktop/game/${packageId}/action/leave?destination=main-menu`,
			game: createGame({
				disposeFx: Effect.fail(failure),
			}),
		});

		await loadWithMinimum(router);
		expect(resource).not.toBeNull();
		expect(() => resource?.assertUsableFn()).toThrow(CriticalGameLifecycleError);
		const container = await renderRouter(router);
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
		expect(container.textContent).not.toContain("Retry");

		await act(async () => {
			await router.navigate({
				to: "/desktop/game/$packageId/board",
				params: {
					packageId,
				},
			});
		});
		expect(
			router.state.matches.some((match) => match.error instanceof CriticalGameLifecycleError),
		).toBe(true);
		expect(container.querySelector('[data-ui="RootFatalErrorPage"]')).not.toBeNull();
		expect(container.querySelector('[data-ui="Board"]')).toBeNull();
	});

	it("ends the renderer when destructive reset disposal fails", async () => {
		const { resource, router } = await createHarness({
			initialPath: `/desktop/game/${packageId}/action/reset`,
			game: createGame({
				disposeWithoutSaveFx: Effect.fail(new Error("discard failed")),
			}),
		});

		await loadWithMinimum(router);
		expect(() => resource?.assertUsableFn()).toThrow(CriticalGameLifecycleError);
		expect(
			(await renderRouter(router)).querySelector('[data-ui="RootFatalErrorPage"]'),
		).not.toBeNull();
	});

	it("ends the renderer when reset clears the spent Game but cannot clear its exact save", async () => {
		installElectronApi(() => Promise.reject(new Error("clear failed")));
		const discard = vi.fn();
		const { resource, router } = await createHarness({
			initialPath: `/desktop/game/${packageId}/action/reset`,
			game: createGame({
				disposeWithoutSaveFx: Effect.sync(discard),
			}),
		});

		await loadWithMinimum(router);
		expect(discard).toHaveBeenCalledOnce();
		expect(() => resource?.assertUsableFn()).toThrow(CriticalGameLifecycleError);
		expect(
			(await renderRouter(router)).querySelector('[data-ui="RootFatalErrorPage"]'),
		).not.toBeNull();
	});
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
