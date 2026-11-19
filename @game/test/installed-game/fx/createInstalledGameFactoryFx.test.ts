import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createInstalledGameFactoryFx } from "~/installed-game/fx/createInstalledGameFactoryFx";
import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import {
	GameDirectoryTestUids as U,
	testGameDirectoryConfig,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { installTestImageBitmap } from "~test/game-directory-support/fn/installTestImageBitmap";
import { createHarness } from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

let transportScope: Scope.Closeable;
beforeEach(async () => {
	transportScope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(transportScope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	installTestImageBitmap();
	vi.stubGlobal("window", {
		serakki: {
			diagnostics: {
				writeFn: () => Promise.resolve(),
			},
		},
	});
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(transportScope, Exit.void));
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const createFixture = () => {
	const file: GameDirectoryStorage.InstalledFile = {
		packageId: testGameDirectoryConfig.meta.id,
		resourceSessionId: "test-resource-session",
		contentHash: "a".repeat(64),
		title: "Factory",
		version: "1.0",
		serakki: SerakkiAppVersion,
		source: "user",
		overridesBundled: false,
		config: compileGameConfigFn(testGameDirectoryConfig),
		resources: [],
	};
	const calls: string[] = [];
	let current: Uint8Array | null = null;
	const directoryStorage: GameDirectoryStorage = {
		...UnusedGameDirectoryStorage,
		readFx: (packageId) =>
			Effect.sync(() => {
				calls.push(`load:${packageId}`);
				return [
					file,
				];
			}),
	};
	const saveStorage: GameSaveStorage = {
		readFx: (_key, slot) =>
			Effect.sync(() => {
				calls.push(`read:${slot ?? "current"}`);
				return current;
			}),
		writeFx: (_key, bytes, slot) =>
			Effect.sync(() => {
				calls.push(`write:${slot ?? "current"}`);
				current = bytes;
			}),
		listFx: () =>
			Effect.sync(() => {
				calls.push("list");
				return [];
			}),
		restoreFx: (_key, bytes) =>
			Effect.sync(() => {
				calls.push("restore");
				current = bytes;
			}),
		clearFx: () =>
			Effect.sync(() => {
				calls.push("clear");
				current = null;
			}),
	};
	const decoySaveStorage: GameSaveStorage = {
		readFx: () => Effect.die("Decoy read"),
		writeFx: () => Effect.die("Decoy write"),
		listFx: () => Effect.die("Decoy list"),
		restoreFx: () => Effect.die("Decoy restore"),
		clearFx: () => Effect.die("Decoy clear"),
	};
	return {
		calls,
		directoryStorage,
		saveStorage,
		decoySaveStorage,
		packageId: file.packageId,
		corrupt: () => {
			current = new Uint8Array([
				0,
			]);
		},
	};
};

it("creates fresh isolated sessions and pins host storage, preferences and diagnostics across later callbacks", async () => {
	const fixture = createFixture();
	const records: DiagnosticRecordSchema.Type[] = [];
	const incidents: GameIncidentWriteSchema.Type[] = [];
	const diagnostics: ApplicationDiagnostics = {
		writeApplicationLogFx: () => Effect.die("Unused application log"),
		writeDiagnosticRecordFx: (record) =>
			Effect.sync(() => {
				records.push(record);
			}),
	};
	const incidentStorage: GameIncidentStorage = {
		writeFx: (incident) =>
			Effect.sync(() => {
				incidents.push(incident);
			}),
	};

	let defaultSimpleMode = false;
	const factory = await Effect.runPromise(
		createInstalledGameFactoryFx(Effect.runSync).pipe(
			Effect.provideService(GameDirectoryStorage, fixture.directoryStorage),
			Effect.provideService(GameSaveStorage, fixture.saveStorage),
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(GameOnboardingPreferences, {
				readFx: Effect.succeed(false),
				writeFx: () => Effect.void,
				readWriteRevisionFn: () => 0,
				acknowledgeIfUnchangedFx: () => Effect.void,
			}),
			Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
			Effect.provideService(CheatAvailabilityPreferences, {
				readFx: Effect.succeed(false),
				writeFx: () => Effect.void,
			}),
			Effect.provideService(SimpleModePreferences, {
				readFx: Effect.sync(() => defaultSimpleMode),
				writeFx: () => Effect.void,
			}),
			Effect.provideService(ApplicationDiagnostics, diagnostics),
			Effect.provideService(GameIncidentStorage, incidentStorage),
		),
	);
	const run = <A, E>(effect: Effect.Effect<A, E>) =>
		Effect.runPromise(
			effect.pipe(
				Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage),
				Effect.provideService(GameSaveStorage, fixture.decoySaveStorage),
				Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
				Effect.provideService(CheatAvailabilityPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(SimpleModePreferences, {
					readFx: Effect.die("Decoy preferences"),
					writeFx: () => Effect.die("Decoy preferences"),
				}),
				Effect.provideService(RendererLifecycle, {
					...IdleRendererLifecycle,
					subscribeSimulationPauseFx: () => Effect.die("Decoy lifecycle"),
				}),
				Effect.provideService(ApplicationDiagnostics, {
					...diagnostics,
					writeDiagnosticRecordFx: () => Effect.die("Decoy diagnostics"),
				}),
				Effect.provideService(GameIncidentStorage, {
					writeFx: () => Effect.die("Decoy incident archive"),
				}),
			),
		);
	const first = await run(factory.createFx(fixture.packageId));
	defaultSimpleMode = true;
	const second = await run(factory.createFx(fixture.packageId));
	try {
		expect(second).not.toBe(first);
		await first.requestFn({
			op: "session.activate",
			payload: {},
		});
		await second.requestFn({
			op: "session.activate",
			payload: {},
		});
		await first.requestFn({
			op: "session.preferences",
			payload: {
				simpleMode: false,
				cheats: true,
			},
		});
		await first.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: U.water,
			},
		});
		const firstBoard = await first.requestFn({
			op: "board.read",
			payload: {},
		});
		const secondBoard = await second.requestFn({
			op: "board.read",
			payload: {},
		});
		if (firstBoard.value.kind !== "ready" || secondBoard.value.kind !== "ready")
			throw new Error("Expected active boards.");
		expect(firstBoard.value.board.actors).toHaveLength(2);
		expect(secondBoard.value.board.actors).toHaveLength(1);
		await run(first.manualSaveFx);
		await run(first.listSavesFx);
		const restore = await run(first.prepareRestoreFx("manual"));
		await run(restore);
		expect(fixture.calls).toContain("write:manual");
		expect(fixture.calls).toContain("list");
		expect(fixture.calls).toContain("restore");
		first.failStopFn("host", new Error("Factory-selected failed session"));
		expect(records.filter((record) => record.event === "session-started")).toHaveLength(2);
		await vi.waitFor(() =>
			expect(records.some((record) => record.event === "session-failed")).toBe(true),
		);
		expect(incidents).toHaveLength(1);
		expect(
			GameIncidentSnapshotSchema.parse(JSON.parse(incidents[0]?.gameJson ?? "{}")).config.meta
				.id,
		).toBe(fixture.packageId);
	} finally {
		await run(first.disposeWithoutSaveFx);
		await run(second.disposeWithoutSaveFx);
	}
});

it("resets and recovers failed bootstrap in the same captured save store used by Game creation", async () => {
	const fixture = createFixture();
	const factory = await Effect.runPromise(
		createInstalledGameFactoryFx(Effect.runSync)
			.pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
				Effect.provideService(CheatAvailabilityPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
			)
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
				Effect.provideService(GameDirectoryStorage, fixture.directoryStorage),
				Effect.provideService(GameSaveStorage, fixture.saveStorage),
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(GameOnboardingPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
					readWriteRevisionFn: () => 0,
					acknowledgeIfUnchangedFx: () => Effect.void,
				}),
				Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
				Effect.provideService(CheatAvailabilityPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(SimpleModePreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
			),
	);
	const harness = createHarness(
		(packageId) =>
			acquireGameEngineResourceFx({
				packageId,
				createGameFx: factory.createFx,
				rememberPackageFx: () => Effect.void,
			}),
		fixture.saveStorage.clearFx,
	);
	const initial = harness.startLease(fixture.packageId);
	const lease = await initial.promise;
	const resource = await harness.adopt(lease);
	await resource.game.requestFn({
		op: "session.activate",
		payload: {},
	});
	await resource.game.requestFn({
		op: "save.flush",
		payload: {},
	});
	await harness.reset(resource);
	await initial.close();
	fixture.corrupt();
	const failed = harness.startLease(fixture.packageId);
	await expect(failed.promise).rejects.toMatchObject({
		_tag: "GameSaveBootstrapError",
	});
	await harness.recoverFailedSave(fixture.packageId);
	await failed.close();
	const fresh = harness.startLease(fixture.packageId);
	const recovered = await fresh.promise;
	await harness.adopt(recovered);
	expect(recovered.resource.game).not.toBe(resource.game);
	expect(fixture.calls.filter((call) => call === "clear")).toHaveLength(2);
	await harness.release(recovered.resource);
	await fresh.close();
});
