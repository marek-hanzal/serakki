import { Cause, Effect, Exit, Fiber, Tracer } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createElectronApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createElectronApplicationDiagnosticsFx";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { createElectronGameIncidentStorageFx } from "~/installed-game/fx/createElectronGameIncidentStorageFx";
import { createGameFx } from "~/installed-game/fx/createGameFx";
import type { GameSession } from "~/game-session/type/GameSession";
import { TickFx } from "~/game-tick/service/TickFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it.effect(
	"discards the session and stops Tick when interrupted at successful session acquisition",
	() =>
		Effect.gen(function* () {
			const config = createJobTestConfig();
			const file: SerapackStorage.LoadedFile = {
				packageId: config.meta.id,
				filename: "test.serapack",
				contentHash: "a".repeat(64),
				title: config.meta.title,
				runtime: "mini",
				version: "1.0",
				serakki: SerakkiAppVersion,
				projectRevision: 1,
				config,
				resources: [],
				provenance: {
					type: "community",
				},
				source: "user",
				overridesBundled: false,
				installationLeaseId: "installation:cancelled-bootstrap",
			};
			const releaseInstallationsFx = vi.fn(() => Effect.void);
			const storage: SerapackStorage = {
				listFx: Effect.succeed([
					file,
				]),
				readFx: () =>
					Effect.succeed([
						file,
					]),
				removeFx: () => Effect.void,
				openUserDirectoryFx: Effect.void,
				releaseInstallationsFx,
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
			let capturedSession: GameSession | undefined;
			let performanceSamples = 0;
			let unsubscribeFn: (() => void) | undefined;
			const tracer = Tracer.make({
				span(options) {
					const span = new Tracer.NativeSpan(options);
					const endFn = span.end.bind(span);
					span.end = (endTime, exit) => {
						endFn(endTime, exit);
						if (
							capturedSession === undefined &&
							options.name === "createGameSessionFx" &&
							Exit.isSuccess(exit)
						) {
							// Tracer erases the value type; this exact public factory span returns GameSession.
							// biome-ignore lint/nursery/noUnsafeTypeAssertion: Observe the successful factory result without replacing its real session construction.
							capturedSession = exit.value as GameSession;
							const tick = capturedSession.readFn(TickFx);
							if (Exit.isSuccess(tick)) {
								unsubscribeFn = tick.value.subscribePerformanceFn(() => {
									performanceSamples += 1;
								});
							}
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
				Effect.provideService(SerapackStorage, storage),
				Effect.provideService(GameSaveStorage, save),
				Effect.provideService(
					ApplicationDiagnostics,
					yield* createElectronApplicationDiagnosticsFx(() => undefined),
				),
				Effect.provideService(
					GameIncidentStorage,
					yield* createElectronGameIncidentStorageFx(() => undefined),
				),
				Effect.forkChild,
			);
			const bootstrapExit = yield* Fiber.await(creating);
			const session = capturedSession;
			if (session === undefined)
				return yield* Effect.die(new Error("Expected completed session acquisition."));
			try {
				const commandExit = yield* Effect.exit(session.runFx(Effect.void));
				yield* TestClock.adjust(2_100);
				expect(unsubscribeFn).toBeTypeOf("function");
				expect(
					Exit.isFailure(bootstrapExit) && Cause.hasInterruptsOnly(bootstrapExit.cause),
				).toBe(true);
				expect(releaseInstallationsFx).toHaveBeenCalledExactlyOnceWith([
					"installation:cancelled-bootstrap",
				]);
				expect(writeFx).not.toHaveBeenCalled();
				expect(performanceSamples).toBe(0);
				expect(commandExit).toMatchObject({
					_tag: "Failure",
					cause: {
						reasons: [
							{
								_tag: "Fail",
								error: {
									_tag: "GameSessionNotRunningError",
									state: "disposed",
								},
							},
						],
					},
				});
			} finally {
				unsubscribeFn?.();
				yield* session.disposeWithoutSaveFx;
			}
		}),
);
