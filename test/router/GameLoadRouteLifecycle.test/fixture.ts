import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { Effect, SubscriptionRef } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, vi } from "vitest";

import { routeTree } from "~/_route";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";
import type { Game } from "~/installed-game/type/Game";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import { makeTestGameTransitionFieldsFx } from "~test/support/makeTestGameTransitionFieldsFx";
import { testGameRead } from "~test/support/testGameRead";
import { testGameRuntime } from "~test/support/testGameRuntime";

export const packageId = "package-route-load";

const roots: Array<ReturnType<typeof createRoot>> = [];
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];
export const createGameFxMock = vi.fn<(packageId: string) => Effect.Effect<Game, unknown>>();
export const clearSaveMock = vi.fn((_key: GameSaveStorage.Key) => Promise.resolve());

export const createGame = ({
	createdPackageId = packageId,
	disposeWithoutSaveFx = Effect.void,
}: {
	readonly createdPackageId?: string;
	readonly disposeWithoutSaveFx?: Game["disposeWithoutSaveFx"];
} = {}): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId: createdPackageId,
		contentHash: "content-route-load",
		title: testGameDirectoryConfig.meta.title,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	disposeFx: Effect.void,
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

export const createHarness = (
	initialPath: string,
	studioBoardGameResource?: StudioBoardGameResource,
	settleResourceFx: Effect.Effect<void> = Effect.void,
) => {
	const { rendererRuntime } = createTestRendererRuntime({
		studioBoardGameResource,
		directoryStorage: {
			listFx: Effect.succeed([]),
			readFx: (selectedPackageId) =>
				Effect.succeed([
					{
						packageId: selectedPackageId,
						filename: "route.directory",
						contentHash: "a".repeat(64),
						title: testGameDirectoryConfig.meta.title,
						version: "1.0",
						serakki: SerakkiAppVersion,
						projectRevision: 1,
						config: {
							...testGameDirectoryConfig,
							meta: {
								...testGameDirectoryConfig.meta,
								id: selectedPackageId,
							},
						},
						resources: [],
						source: "user",
						overridesBundled: false,
					},
				]),
			removeFx: () => Effect.die("This route must not remove an installed package."),
		} satisfies GameDirectoryStorage,
		clearSaveFx: (key) =>
			Effect.tryPromise({
				try: () => clearSaveMock(key),
				catch: (cause) => cause,
			}),
		createResourceFx: (selectedPackageId) =>
			createGameFxMock(selectedPackageId).pipe(
				Effect.flatMap((game) =>
					createGameEngineResourceFx(game).pipe(
						// Model the factory ownership boundary: a constructed resource settles before cancellation.
						Effect.tap(() => settleResourceFx),
						Effect.uninterruptible,
					),
				),
			),
	});
	runtimes.push(rendererRuntime);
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
		rendererRuntime,
		router,
	};
};

export const createStudioBoardGameOwner = (
	releaseCurrentFx: StudioBoardGameResource["releaseCurrentFx"],
) => {
	const state = Effect.runSync(
		SubscriptionRef.make<StudioBoardGameResource.State>({
			type: "idle",
		}),
	);
	const owner = {
		state,
		manualMode: Effect.runSync(SubscriptionRef.make(false)),
		setModeFx: () => Effect.void,
		runCommandsFx: () =>
			Effect.succeed({
				status: "success" as const,
				steps: [],
				text: "",
				screenshots: [],
			}),
		registerSceneCaptureFn: () => () => undefined,
		resetFx: () => Effect.void,
		syncFx: () => Effect.void,
		publishFx: () => Effect.void,
		releaseCurrentFx,
		shutdownFx: Effect.void,
	} satisfies StudioBoardGameResource;
	return owner;
};

export const loadRoute = async (router: ReturnType<typeof createHarness>["router"]) => {
	const loading = router.load();
	await vi.waitFor(() => expect(createGameFxMock).toHaveBeenCalled());
	await vi.advanceTimersByTimeAsync(2_500);
	await loading;
};

export const renderRouter = async (router: ReturnType<typeof createHarness>["router"]) => {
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

export const clickControl = async (
	container: HTMLElement,
	locator:
		| string
		| {
				readonly action: string;
		  },
) => {
	const control = [
		...container.querySelectorAll<HTMLAnchorElement | HTMLButtonElement>("a, button"),
	].find((candidate) =>
		typeof locator === "string"
			? candidate.textContent === locator
			: candidate.dataset.action === locator.action,
	);
	if (control === undefined)
		throw new Error(
			`Missing control: ${typeof locator === "string" ? locator : locator.action}`,
		);
	await act(async () => {
		control.click();
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(2_500);
		await Promise.resolve();
	});
};

export const waitForEffectSettlement = async (assertion: () => void) => {
	const usesFakeTimers = vi.isFakeTimers();
	if (usesFakeTimers) vi.useRealTimers();
	try {
		await vi.waitFor(assertion);
	} finally {
		if (usesFakeTimers) vi.useFakeTimers();
	}
};

export const setUpGameLoadRouteTest = () => {
	vi.useFakeTimers();
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	createGameFxMock.mockReset();
	clearSaveMock.mockReset();
	clearSaveMock.mockResolvedValue(undefined);
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			lifecycle: {
				forceCloseFn: vi.fn(),
			},
			save: {
				clearFn: clearSaveMock,
				listFn: vi.fn(() => Promise.resolve([])),
				readFn: vi.fn(() => Promise.resolve(null)),
				writeFn: vi.fn(() => Promise.resolve()),
			},
		},
	});
};

export const tearDownGameLoadRouteTest = async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.useRealTimers();
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	vi.restoreAllMocks();
	document.body.replaceChildren();
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
