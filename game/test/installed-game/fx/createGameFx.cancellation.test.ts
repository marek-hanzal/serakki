import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { Cause, Effect, Exit, Fiber, Tracer } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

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
				Effect.provideService(
					GameIncidentStorage,
					yield* createTestGameIncidentStorageFx(() => undefined),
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
