import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Deferred, Effect, Exit, Scope, SubscriptionRef } from "effect";
import { routeTree } from "~/routeTree.gen";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { createGame } from "~test/router/GameLoadRouteLifecycle.test/fixture";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";

export const createCloseRouterFn = async (
	initial: "active" | "provisional" | "empty" = "active",
) => {
	const idleGate = Deferred.makeUnsafe<void>();
	const idleStarted = Deferred.makeUnsafe<void>();
	const creationStarted = Deferred.makeUnsafe<void>();
	const creationGate = Deferred.makeUnsafe<void>();
	const disposalStarted = Deferred.makeUnsafe<void>();
	const disposalGate = Deferred.makeUnsafe<void>();
	let holdDisposal = false;
	const created: string[] = [];
	const saved: string[] = [];
	const discarded: string[] = [];
	const restored: string[] = [];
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
		gameOnboardingPreferences: {
			readWriteRevisionFn: () => 0,
			acknowledgeIfUnchangedFx: () => Effect.void,
			readFx: Effect.succeed(true),
			writeFx: () => Effect.void,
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
						config: compileGameConfigFn({
							...testGameDirectoryConfig,
							meta: {
								...testGameDirectoryConfig.meta,
								id: packageId,
								introduction: "",
							},
						}),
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
					prepareRestoreFx: () =>
						Effect.succeed(
							Effect.sync(() => {
								restored.push(packageId);
							}),
						),
					disposeFx: Effect.sync(() => {
						saved.push(packageId);
					}),
					disposeWithoutSaveFx: Effect.gen(function* () {
						discarded.push(packageId);
						if (holdDisposal) {
							yield* Deferred.succeed(disposalStarted, undefined);
							yield* Deferred.await(disposalGate);
						}
					}),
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
				initial === "active" ? "/desktop/game/A/board" : "/desktop/settings/game",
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
		created,
		saved,
		discarded,
		restored,
		idleGate,
		idleStarted,
		creationGate,
		creationStarted,
		disposalStarted,
		disposalGate,
		holdDisposalFn: () => {
			holdDisposal = true;
		},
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
			Effect.runSync(Deferred.succeed(disposalGate, undefined));
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await rendererRuntime.dispose();
		},
	};
};
