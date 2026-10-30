import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { Clock, Effect, Exit } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createInstalledGameFactoryFx } from "~/installed-game/fx/createInstalledGameFactoryFx";
import { acquireGameEngineResourceFx } from "~/installed-game/fx/acquireGameEngineResourceFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { installTestPngDecoder } from "~test/game-directory-support/fn/createTestPngBytes";
import { createHarness } from "~test/installed-game/service/GameEngineResourceFx.test/fixture";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import { spawnItemFx } from "~test/support/spawnItemFx";

beforeEach(() => {
	installTestPngDecoder();
	vi.stubGlobal("window", {
		serakki: {
			diagnostics: {
				writeFn: () => Promise.resolve(),
			},
		},
	});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

const createFixture = () => {
	const file: GameDirectoryStorage.InstalledFile = {
		packageId: testGameDirectoryConfig.meta.id,
		filename: "test-game",
		contentHash: "a".repeat(64),
		title: "Factory",
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		source: "user",
		overridesBundled: false,
		config: testGameDirectoryConfig,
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

it("creates fresh isolated sessions and pins storage, runtime services and diagnostics across later callbacks", async () => {
	const fixture = createFixture();
	const clock = Effect.runSync(Clock.Clock);
	const decoyClock: Clock.Clock = {
		currentTimeMillis: clock.currentTimeMillis,
		currentTimeMillisUnsafe: () => clock.currentTimeMillisUnsafe(),
		currentTimeNanos: clock.currentTimeNanos,
		currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
		monotonicTimeNanos: clock.monotonicTimeNanos,
		monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
		sleep: (duration) => clock.sleep(duration),
	};
	let sequence = 0;
	const identityFx = Effect.sync(() => `factory:${++sequence}`);
	const tickClockFx = Effect.succeed(0);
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
			Effect.provideService(SimpleModePreferences, {
				readFx: Effect.sync(() => defaultSimpleMode),
				writeFx: () => Effect.void,
			}),
			Effect.provideService(Clock.Clock, clock),
			Effect.provideService(RuntimeIdentityFx, identityFx),
			Effect.provideService(TickClockFx, tickClockFx),
			Effect.provideService(ApplicationDiagnostics, diagnostics),
			Effect.provideService(GameIncidentStorage, incidentStorage),
		),
	);
	const run = <A, E>(effect: Effect.Effect<A, E>) =>
		Effect.runPromise(
			effect.pipe(
				Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage),
				Effect.provideService(GameSaveStorage, fixture.decoySaveStorage),
				Effect.provideService(RuntimeIdentityFx, Effect.die("Decoy identity")),
				Effect.provideService(TickClockFx, Effect.die("Decoy Tick clock")),
				Effect.provideService(Clock.Clock, decoyClock),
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
		expect(first.getSnapshotFn().simpleMode).toBe(false);
		expect(second.getSnapshotFn().simpleMode).toBe(true);
		const childTickClock = first.readFn(TickClockFx);
		if (Exit.isFailure(childTickClock)) throw new Error("Expected live child Tick clock");
		expect(childTickClock.value).toBe(tickClockFx);
		const childClock = first.readFn(Clock.Clock);
		if (Exit.isFailure(childClock)) throw new Error("Expected live child Clock");
		expect(childClock.value).toBe(clock);
		const childIdentity = first.readFn(RuntimeIdentityFx);
		if (Exit.isFailure(childIdentity)) throw new Error("Expected live child identity");
		expect(childIdentity.value).toBe(identityFx);
		await run(
			first.runFx(
				spawnItemFx({
					id: "factory:added",
					itemUid: "water",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "initial",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				}),
			),
		);
		expect(
			first.getSnapshotFn().items.find((item) => item.id === "factory:added")?.revision,
		).toMatch(/^revision:factory:/);
		expect(first.getSnapshotFn().items).toHaveLength(2);
		expect(second.getSnapshotFn().items).toHaveLength(1);
		await run(first.manualSaveFx);
		await run(first.listSavesFx);
		const restore = await run(first.prepareRestoreFx("manual"));
		await run(restore);
		expect(fixture.calls).toContain("write:manual");
		expect(fixture.calls).toContain("list");
		expect(fixture.calls).toContain("restore");
		first.failStopFn("tick", new Error("Factory-selected failed session"));
		expect(records.filter((record) => record.event === "session-started")).toHaveLength(2);
		expect(records.some((record) => record.event === "session-failed")).toBe(true);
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
	await Effect.runPromise(resource.game.flushSaveFx);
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
