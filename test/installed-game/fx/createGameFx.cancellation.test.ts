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
import type { GameSession } from "~/game-session/type/GameSession";
import { TickFx } from "~/game-tick/service/TickFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it.effect(
	"discards the session and stops Tick when interrupted at successful session acquisition",
	() =>
		Effect.gen(function* () {
			const config = createJobTestConfig();
			const file: GameDirectoryStorage.InstalledFile = {
				packageId: config.meta.id,
				filename: "test-game",
				contentHash: "a".repeat(64),
				title: config.meta.title,
				version: "1.0",
				serakki: SerakkiAppVersion,
				projectRevision: 1,
				config,
				resources: [],
				source: "user",
				overridesBundled: false,
				resourceSessionId: "installation:cancelled-bootstrap",
			};
			const releaseResourcesFx = vi.fn(() => Effect.void);
			const storage: GameDirectoryStorage = {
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
				Effect.provideService(GameDirectoryStorage, storage),
				Effect.provideService(SimpleModePreferences, {
					readFx: Effect.succeed(false),
					writeFx: () => Effect.void,
				}),
				Effect.provideService(GameSaveStorage, save),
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
				expect(releaseResourcesFx).toHaveBeenCalledExactlyOnceWith([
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
