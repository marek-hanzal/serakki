import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createHarness } from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

let transportScope: Scope.Closeable;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.unstubAllGlobals();
});

it("rejects an Inventory cycle in a selected save without discarding the live Game or replacing Current", async () => {
	const config = createJobTestConfig();
	const allocator = Effect.runSync(makeRuntimeIdAllocatorFx());
	const homeId = Effect.runSync(allocator.issue),
		cycleId = Effect.runSync(allocator.issue),
		revision = Effect.runSync(allocator.issue),
		inventory = Effect.runSync(allocator.issue);
	const malformed = encodeSerakkiSaveFn({
		version: "1.0",
		checkpoint: {
			sequence: 0,
			identityCursor: Effect.runSync(allocator.readCursor),
			random: [
				1,
				2,
				3,
				4,
			],
			state: StateSchema.parse({
				cheats: {
					everEnabled: false,
					speedUpGameplay: false,
				},
				time: 720,
				currentSpace: homeId,
				spaces: [
					{
						id: homeId,
						ownerId: 0,
						creatingDef: U.home,
						activeDef: U.home,
					},
					{
						id: inventory,
						ownerId: cycleId,
						creatingDef: U.initial,
						activeDef: U.initial,
					},
				],
				jobs: [],
				items: [
					{
						id: cycleId,
						revision,
						itemUid: U.forge,
						location: {
							space: inventory,
							position: {
								x: 0,
								y: 0,
							},
						},
					},
				],
			}),
		},
	});
	const file: GameDirectoryStorage.InstalledFile = {
		packageId: config.meta.id,
		resourceSessionId: "test-resource-session",
		contentHash: "a".repeat(64),
		title: config.meta.title,
		version: "1.0",
		serakki: SerakkiAppVersion,
		config: compileGameConfigFn(config),
		resources: [],
		source: "user",
		overridesBundled: false,
	};
	const directoryStorage: GameDirectoryStorage = {
		...UnusedGameDirectoryStorage,
		listFx: Effect.succeed([
			file,
		]),
		readFx: () =>
			Effect.succeed([
				file,
			]),
		removeFx: () => Effect.void,
	};
	let current: Uint8Array | null = null;
	const restoreFx = vi.fn((_key: GameSaveStorage.Key, bytes: Uint8Array) =>
		Effect.sync(() => {
			current = bytes.slice();
		}),
	);
	const saveStorage: GameSaveStorage = {
		listFx: () => Effect.succeed([]),
		readFx: (_key, slot) => Effect.sync(() => (slot === "manual" ? malformed : current)),
		writeFx: (_key, bytes) =>
			Effect.sync(() => {
				current = bytes.slice();
			}),
		restoreFx,
		clearFx: () => Effect.void,
	};
	const harness = createHarness((packageId) =>
		createGameFx({
			packageId,
			runRendererEffectFn: Effect.runSync,
		})
			.pipe(
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
				Effect.provideService(
					GameIncidentStorage,
					Effect.runSync(
						createTestGameIncidentStorageFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.incident,
						),
					),
				),
			)
			.pipe(
				Effect.provideService(GameDirectoryStorage, directoryStorage),
				Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
				Effect.provideService(CheatAvailabilityPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(SimpleModePreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(GameSaveStorage, saveStorage),
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(GameOnboardingPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
					readWriteRevisionFn: () => 0,
					acknowledgeIfUnchangedFx: () => Effect.void,
				}),
				Effect.tap((game) =>
					requestGameWorkerFx({
						game,
						request: {
							op: "session.activate",
							payload: {},
						},
					}),
				),
			)
			.pipe(Effect.flatMap(createGameEngineResourceFx)),
	);
	const owner = harness.startLease(config.meta.id);
	const lease = await owner.promise;
	await harness.adopt(lease);
	const resource = lease.resource;
	try {
		await resource.game.requestFn({
			op: "save.flush",
			payload: {},
		});
		const saved = current;
		expect(saved).not.toBeNull();
		const snapshot = await resource.game.requestFn({
			op: "board.read",
			payload: {},
		});
		await expect(
			harness.runtime.runPromise(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.restoreFx({
							resource,
							slot: "manual",
						}),
					),
				),
			),
		).rejects.toMatchObject({
			code: "admission-rejected",
		});
		expect(await harness.current()).toBe(resource);
		expect(
			await resource.game.requestFn({
				op: "board.read",
				payload: {},
			}),
		).toEqual(snapshot);
		expect(resource.game.getFatalErrorFn()).toBeNull();
		expect(restoreFx).not.toHaveBeenCalled();
		expect(current).toEqual(saved);
		await resource.game.requestFn({
			op: "session.preferences",
			payload: {
				simpleMode: false,
				cheats: true,
			},
		});
		await resource.game.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: U.forge,
			},
		});
		const board = await resource.game.requestFn({
			op: "board.read",
			payload: {},
		});
		expect(board.value).toMatchObject({
			kind: "ready",
			board: {
				actors: [
					expect.objectContaining({
						itemUid: U.forge,
					}),
				],
			},
		});
	} finally {
		await harness.release(resource);
		await owner.close();
	}
});
