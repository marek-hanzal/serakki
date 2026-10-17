import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { Cause, Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { it as effectIt } from "@effect/vitest";
import { TestClock } from "effect/testing";

import { routeTree } from "~/_route";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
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
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";

const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];
const roots: Array<ReturnType<typeof createRoot>> = [];

const createGame = (
	disposeFx: Game["disposeFx"] = Effect.void,
	subscribeEventsFn: Game["subscribeEventsFn"] = () => () => undefined,
): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId: "package-route",
		contentHash: "content-route",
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
		packageId: "package-route",
	},
	subscribeFn: () => () => undefined,
	subscribeEventsFn,
});

const createHarness = async (
	initialPath: string,
	game: Game,
	{
		cheatsAvailable = false,
	}: {
		readonly cheatsAvailable?: boolean;
	} = {},
) => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => createGameEngineResourceFx(game),
	});
	runtimes.push(rendererRuntime);
	rendererRuntime.runSync(applyCheatAvailabilityFx(cheatsAvailable));
	const usesFakeTimers = vi.isFakeTimers();
	if (usesFakeTimers) vi.useRealTimers();
	const resource = await rendererRuntime
		.runPromise(adoptTestGameEngineResourceFx(game.directory.packageId))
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
				initialPath,
			],
		}),
	});
	return {
		rendererRuntime,
		resource,
		router,
	};
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.useRealTimers();
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	Reflect.deleteProperty(window, "serakki");
});

describe("game route lifecycle", () => {
	it.each([
		false,
		true,
	])("preserves composite departure failures (composite=%s)", async (composite) => {
		const disposed = new GameSessionNotRunningError({
			message: "Disposed",
			state: "disposed",
		});
		const rejection = Cause.fail(disposed);
		const defect = new Error("Clock failed");
		const cause = composite ? Cause.combine(rejection, Cause.die(defect)) : rejection;
		const base = createGame();
		const failStopFn = vi.fn(base.failStopFn);
		const game: Game = {
			...base,
			runFx: () => Effect.failCause(cause),
			failStopFn,
		};
		const { router } = await createHarness("/desktop/game/package-route/board", game);
		await router.load();
		await router.navigate({
			to: "/desktop/settings",
		});
		if (composite) {
			expect(failStopFn).toHaveBeenCalledTimes(1);
			// The operation may attach Effect tracing; both original reasons must survive in order.
			const [source, published] = failStopFn.mock.calls[0] ?? [];
			expect(source).toBe("ui");
			expect(Cause.isCause(published)).toBe(true);
			if (Cause.isCause(published)) {
				expect(published.reasons).toHaveLength(2);
				const [failure, died] = published.reasons;
				expect(failure && Cause.isFailReason(failure) ? failure.error : undefined).toBe(
					disposed,
				);
				expect(died && Cause.isDieReason(died) ? died.defect : undefined).toBe(defect);
			}
		} else expect(failStopFn).not.toHaveBeenCalled();
	});

	it("exposes the exact owned Game only through route context", async () => {
		const game = createGame();
		const { resource, router } = await createHarness("/desktop/game/package-route/board", game);

		await router.load();
		const gameMatch = router.state.matches.find(
			(match) => match.routeId === "/desktop/game/$packageId",
		);

		expect(gameMatch?.loaderData).toBeUndefined();
		expect(gameMatch?.context.gameEngine).toBe(resource.game);
		expect(gameMatch?.context.gameEngineResource).toBe(resource);
	});

	it("does not mount playable Game consumers around an action descendant", async () => {
		vi.useFakeTimers();
		let resolveDispose!: () => void;
		const disposeStarted = vi.fn();
		const disposeGate = new Promise<void>((resolve) => {
			resolveDispose = resolve;
		});
		const subscribeEventsFn = vi.fn(() => () => undefined);
		const game = createGame(
			Effect.promise(async () => {
				disposeStarted();
				await disposeGate;
			}),
			subscribeEventsFn,
		);
		const { router } = await createHarness("/desktop/game/package-route/action/exit", game);
		const loading = router.load();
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
			await vi.advanceTimersByTimeAsync(0);
		});
		await vi.waitFor(() => expect(disposeStarted).toHaveBeenCalledOnce());

		expect(subscribeEventsFn).not.toHaveBeenCalled();

		resolveDispose();
		await vi.advanceTimersByTimeAsync(2_500);
		await loading;
		expect(subscribeEventsFn).not.toHaveBeenCalled();
	});

	it("gates the save-scoped Cheats route only through application availability", async () => {
		const game = createGame();
		const unavailable = await createHarness("/desktop/game/package-route/cheats", game);
		await unavailable.router.load();
		expect(unavailable.router.state.location.pathname).toBe(
			"/desktop/game/package-route/board",
		);

		const available = await createHarness("/desktop/game/package-route/cheats", game, {
			cheatsAvailable: true,
		});
		await available.router.load();
		expect(available.router.state.location.pathname).toBe("/desktop/game/package-route/cheats");
	});

	it("preserves the current Game while standalone Settings is open", async () => {
		vi.useFakeTimers();
		const dispose = vi.fn();
		const game = createGame(Effect.sync(dispose));
		const { rendererRuntime, router } = await createHarness("/desktop/settings", game);

		const loading = router.load();
		await vi.advanceTimersByTimeAsync(2_500);
		await loading;

		expect(router.state.location.pathname).toBe("/desktop/settings/common");
		expect(dispose).not.toHaveBeenCalled();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory.packageId,
		).toBe("package-route");

		await router.navigate({
			to: "/desktop/settings/game",
		});
		await router.navigate({
			to: "/desktop/settings/dev",
		});

		expect(dispose).not.toHaveBeenCalled();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory.packageId,
		).toBe("package-route");
	});

	effectIt.effect(
		"pauses the exact session across Settings tabs and Cheats after leaving Board",
		() =>
			Effect.gen(function* () {
				const config = prepareGameConfigFn(createJobTestConfig());
				const session = yield* createGameSessionFx({
					config,
				});
				const game: Game = {
					...createGame(),
					...session,
					config,
				};
				yield* Effect.gen(function* () {
					yield* game.runFx(
						Effect.gen(function* () {
							yield* prepareJobLineFx();
							yield* startLineFx({
								ownerItemId: "runtime:forge",
								lineUid: "line:forge:run",
							});
						}),
					);
					const { router } = yield* Effect.promise(() =>
						createHarness("/desktop/game/package-route/board", game, {
							cheatsAvailable: true,
						}),
					);
					yield* Effect.promise(() => router.load());
					yield* TestClock.adjust(100);
					expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
					yield* Effect.promise(() =>
						router.navigate({
							to: "/desktop/settings",
						}),
					);
					yield* TestClock.adjust(3_600_000);
					expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
					yield* Effect.promise(() =>
						router.navigate({
							to: "/desktop/settings/game",
						}),
					);
					yield* Effect.promise(() =>
						router.navigate({
							to: "/desktop/settings/sound",
						}),
					);
					yield* Effect.promise(() =>
						router.navigate({
							to: "/desktop/game/$packageId/cheats",
							params: {
								packageId: "package-route",
							},
						}),
					);
					yield* TestClock.adjust(3_600_000);
					expect(game.getSnapshotFn().jobs[0]?.remainingMs).toBe(900);
					expect(game.getFatalErrorFn()).toBeNull();
				}).pipe(Effect.ensuring(game.disposeWithoutSaveFx.pipe(Effect.orDie)));
			}),
	);

	it("releases the active Game before opening Your games", async () => {
		vi.useFakeTimers();
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				editor: {
					statusFn: () =>
						Promise.resolve({
							type: "ready" as const,
						}),
				},
				editorMcp: {
					activateFn: () =>
						Promise.resolve({
							type: "ready" as const,
							port: 32_310,
						}),
				},
			},
		});
		const dispose = vi.fn();
		const game = createGame(Effect.sync(dispose));
		const { rendererRuntime, router } = await createHarness(
			"/desktop/game/package-route/board",
			game,
		);
		await router.load();

		const navigation = router.navigate({
			to: "/desktop/games",
		});
		await vi.advanceTimersByTimeAsync(2_500);
		await navigation;

		expect(dispose).toHaveBeenCalledOnce();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
		expect(router.state.location.pathname).toBe("/desktop/games");
	});

	it("keeps one parent Game while moving from board into its action sibling", async () => {
		vi.useFakeTimers();
		const dispose = vi.fn();
		const game = createGame(Effect.sync(dispose));
		const { rendererRuntime, resource, router } = await createHarness(
			"/desktop/game/package-route/board",
			game,
		);
		const engine = resource.game;
		await router.load();

		const navigation = router.navigate({
			to: "/desktop/game/$packageId/action/leave",
			params: {
				packageId: "package-route",
			},
			search: {
				destination: "main-menu",
			},
		});
		await vi.advanceTimersByTimeAsync(2_500);
		await navigation;

		expect(dispose).toHaveBeenCalledOnce();
		expect(resource.game).toBe(engine);
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			),
		).toBeNull();
		expect(router.state.location.pathname).toBe("/desktop/main-menu");
	});

	it("keeps the matched launcher destination after releasing a Game from a trailing-slash URL", async () => {
		vi.useFakeTimers();
		const dispose = vi.fn();
		const { router } = await createHarness("/desktop/about/", createGame(Effect.sync(dispose)));

		const loading = router.load();
		await vi.advanceTimersByTimeAsync(2_500);
		await loading;

		expect(dispose).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toBe("/desktop/about");
	});
});
