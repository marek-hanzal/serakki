import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { Effect, Exit, Scope, SubscriptionRef } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, vi } from "vitest";

import { routeTree } from "~studio/routeTree.gen";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import type { Game } from "~/installed-game/type/Game";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { serializeCompiledGameConfigFn } from "~/game-config/fn/serializeCompiledGameConfigFn";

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
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	disposeFx: Effect.void,
	disposeWithoutSaveFx,
	manualSaveFx: Effect.void,
	listSavesFx: Effect.succeed([]),
	prepareRestoreFx: () => Effect.succeed(Effect.void),
	resources: [],
	getResourceUrlFn: () => "blob:test",
	...createGameWorkerClientFixture().client,
	acknowledgeEntryFx: Effect.succeed(false),
	saveKey: {
		packageId,
	},
});

/** Route admission tests use a paused in-process Worker session without a renderer. */
export const createLiveGameFn = async (): Promise<Game> => {
	const game = createGame();
	const scope = Effect.runSync(Scope.make());
	const client = await Effect.runPromise(
		Effect.gen(function* () {
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			const client = yield* createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				open: {
					config: serializeCompiledGameConfigFn(game.config),
					initial: {
						kind: "new",
					},
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					simulation: {
						mode: "automatic",
						speedUpMultiplier: 25,
					},
					persistence: {
						kind: "none",
					},
				},
			});
			yield* Effect.promise(() =>
				client.requestFn({
					op: "session.activate",
					payload: {},
				}),
			);
			return client;
		}).pipe(
			Scope.provide(scope),
			Effect.onError(() => Scope.close(scope, Exit.void)),
		),
	);
	const disposeFx = Effect.promise(() => client.closeFn("discard")).pipe(
		Effect.andThen(Scope.close(scope, Exit.void)),
	);
	return {
		...game,
		...client,
		disposeFx,
		disposeWithoutSaveFx: disposeFx,
	};
};

export const createHarness = (
	initialPath: string,
	studioBoardGameResource?: StudioBoardGameResource,
	settleResourceFx: Effect.Effect<void> = Effect.void,
) => {
	const { rendererRuntime } = createTestRendererRuntime({
		studioBoardGameResource,
		directoryStorage: {
			...UnusedGameDirectoryStorage,
			listFx: Effect.succeed([]),
			readFx: (selectedPackageId) =>
				Effect.succeed([
					{
						packageId: selectedPackageId,
						resourceSessionId: "test-resource-session",
						contentHash: "a".repeat(64),
						title: testGameDirectoryConfig.meta.title,
						version: "1.0",
						serakki: SerakkiAppVersion,
						config: compileGameConfigFn({
							...testGameDirectoryConfig,
							meta: {
								...testGameDirectoryConfig.meta,
								id: selectedPackageId,
							},
						}),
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
	Object.defineProperty(window, "serakkiStudio", {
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
	vi.unstubAllGlobals();
	document.body.replaceChildren();
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
