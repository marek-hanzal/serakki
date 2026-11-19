import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
// @vitest-environment jsdom

import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Cause, Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "~/routeTree.gen";
import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { Game } from "~/installed-game/type/Game";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";

const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];
const roots: Array<ReturnType<typeof createRoot>> = [];

const createGame = (disposeFx: Game["disposeFx"] = Effect.void): Game => ({
	diagnosticSessionId: crypto.randomUUID(),
	directory: {
		packageId: "package-route",
		contentHash: "content-route",
		title: testGameDirectoryConfig.meta.title,
		version: "1.0",
		serakki: SerakkiAppVersion,
		source: "user",
	},
	config: prepareGameConfigFn(testGameDirectoryConfig),
	disposeFx,
	disposeWithoutSaveFx: Effect.void,
	manualSaveFx: Effect.void,
	listSavesFx: Effect.succeed([]),
	prepareRestoreFx: () => Effect.succeed(Effect.void),
	resources: [],
	getResourceUrlFn: () => "blob:test",
	...createGameWorkerClientFixture().client,
	acknowledgeEntryFx: Effect.succeed(false),
	saveKey: {
		packageId: "package-route",
	},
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
	vi.unstubAllGlobals();
});

describe("game route lifecycle", () => {
	it.each([
		"active",
		"closed",
	] as const)("handles a failed departure pause for a %s session", async (lifecycle) => {
		const base = createGame();
		const failStopFn = vi.fn(base.failStopFn);
		const game: Game = {
			...base,
			getStatusFn: () => ({
				...base.getStatusFn(),
				lifecycle,
			}),
			setPauseReasonFn: () => Promise.reject(new Error("Pause request failed")),
			failStopFn,
		};
		const { router } = await createHarness("/desktop/game/package-route/board", game);
		await router.load();
		await router.navigate({
			to: "/desktop/settings",
		});
		if (lifecycle === "closed") expect(failStopFn).not.toHaveBeenCalled();
		else {
			expect(failStopFn).toHaveBeenCalledOnce();
			const [source, published] = failStopFn.mock.calls[0] ?? [];
			expect(source).toBe("presentation");
			expect(Cause.isCause(published)).toBe(true);
			if (Cause.isCause(published))
				expect(Cause.pretty(published)).toContain("Pause request failed");
		}
	});

	it("preserves the current Game while standalone Settings is open", async () => {
		vi.useFakeTimers();
		const dispose = vi.fn();
		const game = createGame(Effect.sync(dispose));
		const { rendererRuntime, router } = await createHarness("/desktop/settings", game);

		const loading = router.load();
		await vi.advanceTimersByTimeAsync(2_500);
		await loading;

		expect(router.state.location.pathname).toBe("/desktop/settings/game");
		expect(dispose).not.toHaveBeenCalled();
		expect(
			rendererRuntime.runSync(
				GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
			)?.game.directory.packageId,
		).toBe("package-route");

		await router.navigate({
			to: "/desktop/settings/sound",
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

	it("pauses the exact Worker across independent Settings routes after leaving Board", () =>
		Effect.gen(function* () {
			const config = createJobTestConfig();
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			const client = yield* createGameWorkerClientFx({
				sessionId: "route-worker",
				open: {
					config: compileGameConfigFn(config),
					initial: {
						kind: "new",
					},
					preferences: {
						simpleMode: false,
						cheats: true,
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
			const game: Game = {
				...createGame(),
				...client,
				config: prepareGameConfigFn(config),
				disposeFx: Effect.promise(() => client.closeFn("discard")),
				disposeWithoutSaveFx: Effect.promise(() => client.closeFn("discard")),
			};
			yield* Effect.gen(function* () {
				yield* Effect.promise(() =>
					client.requestFn({
						op: "session.activate",
						payload: {},
					}),
				);
				const { router } = yield* Effect.promise(() =>
					createHarness("/desktop/game/package-route/board", game, {
						cheatsAvailable: true,
					}),
				);
				yield* Effect.promise(() => router.load());
				// Adoption uses live timers; only the prepared Worker's host cadence is advanced below.
				vi.useFakeTimers({
					toFake: [
						"setTimeout",
						"clearTimeout",
						"Date",
						"performance",
					],
				});
				yield* Effect.promise(() => client.setPauseReasonFn("board", false));
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(100));
				const readTimeFn = async () => {
					const snapshot = await client.requestFn({
						op: "studio.inspectState",
						payload: {
							focus: {
								kind: "world",
							},
						},
					});
					if (snapshot.value.kind !== "world") throw new Error("Missing world snapshot.");
					return snapshot.value.value.time;
				};
				const advancedTime = yield* Effect.promise(readTimeFn);
				expect(advancedTime).toBeGreaterThan(config.start.time);
				yield* Effect.promise(() =>
					router.navigate({
						to: "/desktop/settings",
					}),
				);
				const pausedTime = yield* Effect.promise(readTimeFn);
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(3_600_000));
				expect(yield* Effect.promise(readTimeFn)).toBe(pausedTime);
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
				yield* Effect.promise(() => vi.advanceTimersByTimeAsync(3_600_000));
				expect(yield* Effect.promise(readTimeFn)).toBe(pausedTime);
				expect(game.getFatalErrorFn()).toBeNull();
			}).pipe(Effect.ensuring(game.disposeWithoutSaveFx.pipe(Effect.orDie)));
		}).pipe(Effect.scoped, Effect.runPromise));

	it("releases the active Game before opening Your games", async () => {
		vi.useFakeTimers();
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				studio: {
					statusFn: () =>
						Promise.resolve({
							type: "ready" as const,
						}),
				},
				studioMcp: {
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
