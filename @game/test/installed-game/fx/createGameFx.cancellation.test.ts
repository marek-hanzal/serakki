// long-file: 252 lines; createGameFx interruption scenarios: session acquisition on a Job config, and bootstrap before a session or during engine image acquisition on the createGameFx.test fixture.
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { Cause, Deferred, Effect, Exit, Fiber, Tracer } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { describe, vi } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import {
	createActiveGameFx,
	createStorages,
	installWorkerTransportFn,
} from "./createGameFx.test/fixture";

it.effect(
	"discards the session and stops Tick when interrupted at successful session acquisition",
	() =>
		Effect.gen(function* () {
			const transport = yield* createGameWorkerTransportFixtureFx();
			vi.stubGlobal("Worker", transport.Worker);
			const config = createJobTestConfig();
			const file: GameDirectoryStorage.InstalledFile = {
				packageId: config.meta.id,
				contentHash: "a".repeat(64),
				title: config.meta.title,
				version: "1.0",
				serakki: SerakkiAppVersion,
				config: compileGameConfigFn(config),
				resources: [],
				source: "user",
				overridesBundled: false,
				resourceSessionId: "installation:cancelled-bootstrap",
			};
			const releaseResourcesFx = vi.fn(() => Effect.void);
			const storage: GameDirectoryStorage = {
				...UnusedGameDirectoryStorage,
				listFx: Effect.succeed([
					file,
				]),
				readFx: () =>
					Effect.succeed([
						file,
					]),
				removeFx: () => Effect.void,
				releaseResourcesFx,
			};
			const writeFx = vi.fn(() => Effect.void);
			const save: GameSaveStorage = {
				listFx: () => Effect.succeed([]),
				readFx: () => Effect.succeed(null),
				writeFx,
				restoreFx: () => Effect.void,
				clearFx: () => Effect.void,
			};
			let caller: Fiber.Fiber<unknown, unknown> | undefined;
			let clientCreated = false;
			const tracer = Tracer.make({
				span(options) {
					const span = new Tracer.NativeSpan(options);
					const endFn = span.end.bind(span);
					span.end = (endTime, exit) => {
						endFn(endTime, exit);
						if (
							!clientCreated &&
							options.name === "createGameWorkerClientFx" &&
							Exit.isSuccess(exit)
						) {
							clientCreated = true;
							caller?.interruptUnsafe();
						}
					};
					return span;
				},
			});
			const creating = yield* Effect.withFiber((fiber) => {
				caller = fiber;
				return createGameFx({
					packageId: config.meta.id,
					runRendererEffectFn: Effect.runSync,
				});
			}).pipe(
				Effect.provideService(Tracer.Tracer, tracer),
				Effect.provideService(GameDirectoryStorage, storage),
				Effect.provideService(AtomRegistry.AtomRegistry, AtomRegistry.make()),
				Effect.provideService(CheatAvailabilityPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(SimpleModePreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(GameSaveStorage, save),
				Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
				Effect.provideService(GameOnboardingPreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
					readWriteRevisionFn: () => 0,
					acknowledgeIfUnchangedFx: () => Effect.void,
				}),
				Effect.provideService(
					ApplicationDiagnostics,
					yield* createTestApplicationDiagnosticsFx(() => undefined),
				),
				Effect.forkChild,
			);
			const bootstrapExit = yield* Fiber.await(creating);
			try {
				yield* TestClock.adjust(2_100);
				expect(clientCreated).toBe(true);
				expect(
					Exit.isFailure(bootstrapExit) && Cause.hasInterruptsOnly(bootstrapExit.cause),
				).toBe(true);
				expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
					"installation:cancelled-bootstrap",
				]);
				expect(writeFx).not.toHaveBeenCalled();
				expect(transport.workers).toHaveLength(1);
				expect(transport.workers[0]?.terminated).toBe(true);
				expect(
					transport.workers[0]?.toHost.filter(
						(message) => message.kind === "host-request",
					),
				).toEqual([]);
			} finally {
				vi.unstubAllGlobals();
			}
		}),
);

describe("createGameFx bootstrap interruption", () => {
	installWorkerTransportFn();

	it("releases an acquired installation when bootstrap is interrupted before a session exists", async () => {
		const storages = await createStorages();
		let readingSave = false;
		const fiber = Effect.runFork(
			createActiveGameFx({
				packageId: storages.packageId,
				directoryStorage: storages.directoryStorage,
				saveStorage: {
					...storages.saveStorage,
					readFx: () =>
						Effect.sync(() => {
							readingSave = true;
						}).pipe(Effect.andThen(Effect.never)),
				},
			}),
		);
		await vi.waitFor(() => expect(readingSave).toBe(true));
		expect(storages.releaseResourcesFx).not.toHaveBeenCalled();
		await Effect.runPromise(Fiber.interrupt(fiber));
		expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
			"installation:test",
		]);
	});

	it.effect(
		"keeps interrupted engine image acquisition unsaved and starts normally on reopen",
		() =>
			Effect.gen(function* () {
				const storages = yield* Effect.promise(() => createStorages());
				const startEntered = yield* Deferred.make<void>();
				const releaseStart = yield* Deferred.make<void>();
				const writeFx = vi.fn(storages.saveStorage.writeFx);
				const loadFx = createActiveGameFx({
					packageId: storages.packageId,
					directoryStorage: storages.directoryStorage,
					saveStorage: {
						...storages.saveStorage,
						writeFx,
					},
				});
				const transport = yield* createGameWorkerTransportFixtureFx({
					createExecutionFx: createEngineWorkerExecutionFx(
						Deferred.succeed(startEntered, undefined).pipe(
							Effect.andThen(Deferred.await(releaseStart)),
							Effect.andThen(loadTestEngineBindingFx()),
						),
					),
				});
				vi.stubGlobal("Worker", transport.Worker);
				const fiber = yield* Effect.forkChild(loadFx);
				yield* Effect.gen(function* () {
					yield* Deferred.await(startEntered);
					// Cross two production autosave windows while the real engine image acquisition remains suspended.
					yield* TestClock.adjust("10 minutes");
					expect(writeFx).not.toHaveBeenCalled();
					expect(storages.readSaved()).toBeNull();
				});
				yield* Fiber.interrupt(fiber);
				const exit = yield* Fiber.await(fiber);
				expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
				expect(storages.releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
					"installation:test",
				]);
				expect(writeFx).not.toHaveBeenCalled();
				expect(storages.readSaved()).toBeNull();

				const reopenedTransport = yield* createGameWorkerTransportFixtureFx();
				vi.stubGlobal("Worker", reopenedTransport.Worker);
				const reopened = yield* loadFx;
				yield* Effect.gen(function* () {
					const board = yield* requestGameWorkerFx({
						game: reopened,
						request: {
							op: "board.read",
							payload: {},
						},
					});
					expect(board.value).toMatchObject({
						kind: "ready",
						board: {
							actors: [
								expect.any(Object),
							],
						},
					});
					yield* requestGameWorkerFx({
						game: reopened,
						request: {
							op: "save.flush",
							payload: {},
						},
					});
					const bytes = storages.readSaved();
					expect(bytes).not.toBeNull();
					if (bytes === null) throw new Error("Expected initialized autosave bytes.");
					expect((yield* decodeSerakkiSaveFx(bytes)).checkpoint.state.items).toHaveLength(
						1,
					);
				}).pipe(Effect.ensuring(reopened.disposeWithoutSaveFx.pipe(Effect.orDie)));
			}),
	);
});
