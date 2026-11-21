import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";
import { FixedPreferences } from "~test/support/FixedPreferences";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Deferred, Effect, Exit, Scope, SubscriptionRef } from "effect";
import { routeTree } from "~/routeTree.gen";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import { bootstrapRendererControlledCloseFx } from "~/renderer/fx/bootstrapRendererControlledCloseFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createTestRootContextFn } from "~test/routing/fn/createTestRootContextFn";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createGame } from "~test/router/GameLoadRouteLifecycle.test/fixture";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";

export const createCloseRouterFn = async (
	initial: "active" | "provisional" | "empty" = "active",
	{
		saveError,
	}: {
		/** Fails every final save, as a full disk would. */
		readonly saveError?: Error;
	} = {},
) => {
	const idleGate = Deferred.makeUnsafe<void>();
	const idleStarted = Deferred.makeUnsafe<void>();
	const creationStarted = Deferred.makeUnsafe<void>();
	const creationGate = Deferred.makeUnsafe<void>();
	const discardStarted = Deferred.makeUnsafe<void>();
	const discardGate = Deferred.makeUnsafe<void>();
	const created: string[] = [];
	const saved: string[] = [];
	const discarded: string[] = [];
	const { rendererRuntime } = createTestRendererRuntime({
		directoryCatalog: {
			awaitIdleFx: Deferred.succeed(idleStarted, undefined).pipe(
				Effect.andThen(Deferred.await(idleGate)),
			),
			state: Effect.runSync(
				SubscriptionRef.make<GameDirectoryCatalog.State>({
					type: "ready",
					games: [],
				}),
			),
			refreshFx: Effect.void,
			importFileFx: () => Effect.die("Unexpected import"),
			removeFx: () => Effect.die("Unexpected removal"),
		},
		preferences: {
			...FixedPreferences,
			readFx: Effect.succeed({
				...TestPlayerPreferences,
				tutorialSeen: true,
			}),
		},
		directoryStorage: {
			...UnusedGameDirectoryStorage,
			listFx: Effect.succeed([]),
			removeFx: () => Effect.die("Unexpected removal"),
			readFx: (packageId) =>
				Effect.succeed([
					{
						packageId,
						resourceSessionId: "test-resource-session",
						contentHash: "a".repeat(64),
						title: "Package",
						version: "1.0",
						serakki: SerakkiAppVersion,
						config: {
							...testGameDirectoryConfig,
							meta: {
								...testGameDirectoryConfig.meta,
								id: packageId,
								introduction: "",
							},
						},
						resources: [],
						source: "user",
						overridesBundled: false,
					},
				]),
		},
		createResourceFx: (packageId) =>
			Effect.gen(function* () {
				created.push(packageId);
				if (initial === "provisional" && packageId === "A") {
					yield* Deferred.succeed(creationStarted, undefined);
					yield* Deferred.await(creationGate);
				}
				return yield* createGameEngineResourceFx({
					...createGame({
						createdPackageId: packageId,
					}),
					saveKey: {
						packageId,
					},
					disposeFx:
						saveError === undefined
							? Effect.sync(() => {
									saved.push(packageId);
								})
							: Effect.fail(saveError),
					disposeWithoutSaveFx: Effect.sync(() => {
						discarded.push(packageId);
					}).pipe(
						Effect.andThen(Deferred.succeed(discardStarted, undefined)),
						Effect.andThen(Deferred.await(discardGate)),
					),
				});
			}),
	});
	const owner = rendererRuntime.runSync(GameEngineResourceFx);
	const router = createRouter({
		routeTree,
		isServer: false,
		context: createTestRootContextFn({
			rendererRuntime,
		}),
		history: createMemoryHistory({
			initialEntries: [
				initial === "active" ? "/game/A/board" : "/settings/game",
			],
		}),
	});
	if (initial === "active") await rendererRuntime.runPromise(adoptTestGameEngineResourceFx("A"));
	await router.load();
	const scope = Scope.makeUnsafe();
	let requestFn: (() => Promise<void>) | undefined;
	let readyFn: (() => Promise<void>) | undefined;
	rendererRuntime.runSync(
		bootstrapRendererControlledCloseFx({
			rendererRuntime,
			router,
			lifecycle: {
				onBeforeCloseFn: (fn) => {
					requestFn = fn;
					return () => undefined;
				},
				onBeforeCloseReadyFn: (fn) => {
					readyFn = fn;
					return () => undefined;
				},
			},
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	return {
		rendererRuntime,
		router,
		owner,
		readStateFn: () => rendererRuntime.runSync(owner.currentFx),
		created,
		saved,
		discarded,
		idleGate,
		idleStarted,
		creationGate,
		creationStarted,
		discardStarted,
		discardGate,
		requestFn: () => {
			if (!requestFn) throw new Error("Missing close callback");
			return requestFn();
		},
		readyFn: () => {
			if (!readyFn) throw new Error("Missing ready callback");
			return readyFn();
		},
		cleanupFn: async () => {
			Effect.runSync(Deferred.succeed(idleGate, undefined));
			Effect.runSync(Deferred.succeed(creationGate, undefined));
			Effect.runSync(Deferred.succeed(discardGate, undefined));
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await rendererRuntime.dispose();
		},
	};
};
