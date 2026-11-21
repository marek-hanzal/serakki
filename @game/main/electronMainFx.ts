// long-file: 407 lines; the Electron main composition root acquiring platform, data root, diagnostics, backend and window ownership in one ordered process Scope.
import { Effect, Exit, FiberSet, FileSystem, Path, Scope } from "effect";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { app, BrowserWindow, dialog, nativeTheme } from "electron";
import { join, resolve } from "node:path";
import { match } from "ts-pattern";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import { installLocalBackendFx } from "~/application-backend/fx/installLocalBackendFx";
import type { LocalBackend } from "~/application-backend/service/LocalBackend";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";
import type { SerakkiUserDataPaths } from "~/application-data/type/SerakkiUserDataPaths";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import { createFilesystemPreferencesFx } from "~/application-settings/fx/createFilesystemPreferencesFx";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/fx/createFilesystemGameDirectoryCatalogFx";
import { writeLatestGameIncidentFx } from "~/game-incident/fx/writeLatestGameIncidentFx";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";
import { admitApplicationInstanceFx } from "./admitApplicationInstanceFx";
import {
	applicationHardResetArgument,
	consumeApplicationHardResetFx,
} from "./consumeApplicationHardResetFx";
import { createMainWindowFx } from "./createMainWindowFx";
import { createSteamPlatformFx } from "./createSteamPlatformFx";
import { createDiagnosticLogFx } from "./diagnostics/createDiagnosticLogFx";
import { readDiagnosticPathRootsFx } from "./diagnostics/readDiagnosticPathRootsFx";
import { registerEnginePerformanceIpcFx } from "./diagnostics/registerEnginePerformanceIpcFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import { registerBackendClientIpcFx } from "./registerBackendClientIpcFx";
import { registerGameEngineIpcFx } from "./registerGameEngineIpcFx";
import { registerMemoryWatchdogFx } from "./registerMemoryWatchdogFx";
import { registerPersistenceQuitFx } from "./registerPersistenceQuitFx";
import { registerSerakkiElectronIpcFx } from "./registerSerakkiElectronIpcFx";
import { createTrustedRendererFx } from "./security/createTrustedRendererFx";
import { startLocalStartServerFx } from "./startLocalStartServerFx";
import { createFilesystemWindowPreferencesFx } from "./window/createFilesystemWindowPreferencesFx";
import { createWindowModeControllerOwnershipFx } from "./window/createWindowModeControllerOwnershipFx";

export const electronMainFx = Effect.fn("electronMainFx")(function* (
	backendScope: Scope.Closeable,
	data: string | undefined,
	onDataPathsFn: (paths: SerakkiUserDataPaths) => void,
) {
	const steamRequested = process.argv.includes("--steam");
	const developerMode = process.argv.includes("--dev");
	const parallelPreview =
		process.argv.includes("--serakki-parallel-preview") &&
		!process.argv.some((argument) => argument.startsWith(`${applicationHardResetArgument}=`));
	yield* Effect.sync(() => {
		app.on("window-all-closed", () => {
			app.quit();
		});
	});
	// Steam identity selects its account-scoped data before admission; local launches can
	// acquire Electron's singleton before Chromium creates its profile singleton.
	if (steamRequested) yield* Effect.promise(() => app.whenReady());

	const steamAppId = SerakkiBuild.mode === "mini" ? 5475010 : 5475020;
	const steamLibrary = match({
		platform: process.platform,
		arch: process.arch,
	})
		.with(
			{
				platform: "darwin",
				arch: "arm64",
			},
			() => "osx/libsteam_api.dylib",
		)
		.with(
			{
				platform: "win32",
				arch: "x64",
			},
			() => "win64/steam_api64.dll",
		)
		.otherwise(() => undefined);
	const platform: createSteamPlatformFx.Output = steamRequested
		? yield* createSteamPlatformFx({
				appId: steamAppId,
				libraryPath:
					steamLibrary === undefined
						? undefined
						: join(
								app.isPackaged
									? join(process.resourcesPath, "steam")
									: resolve(app.getAppPath(), ".out/desktop/steam"),
								steamLibrary,
							),
			}).pipe(Scope.provide(backendScope))
		: {
				identity: {
					readFx: Effect.succeed({
						type: "absent",
					}),
				},
				overlay: {
					readFx: Effect.succeed({
						type: "absent",
					}),
					openFx: () =>
						Effect.fail(
							new PlatformOverlayError({
								message: "No platform overlay is selected.",
							}),
						),
				},
				attachWindowFx: () => Effect.void,
			};
	const userDataPaths = yield* Effect.gen(function* () {
		const identity = yield* platform.identity.readFx;
		return yield* resolveSerakkiUserDataPathsFx({
			data,
			steamRequired: steamRequested,
			steam:
				identity.type === "ready"
					? {
							appId: steamAppId,
							userId: identity.user.id,
							dataHome:
								process.platform === "win32" ? app.getPath("appData") : undefined,
						}
					: undefined,
		});
	}).pipe(Effect.onError((cause) => Scope.close(backendScope, Exit.failCause(cause))));
	if (!(yield* admitApplicationInstanceFx(userDataPaths.root, steamRequested, parallelPreview))) {
		yield* Scope.close(backendScope, Exit.void);
		app.quit();
		return;
	}
	yield* Effect.promise(() => app.whenReady());
	yield* Effect.sync(() => onDataPathsFn(userDataPaths));
	const resetSucceeded = yield* consumeApplicationHardResetFx(userDataPaths).pipe(
		Effect.match({
			onSuccess: () => true,
			onFailure: (cause) => {
				dialog.showErrorBox("Serakki could not reset its data", String(cause));
				return false;
			},
		}),
	);
	if (!resetSucceeded) {
		yield* Scope.close(backendScope, Exit.void);
		app.exit(1);
		return;
	}

	const pathRoots = yield* readDiagnosticPathRootsFx(userDataPaths.root);
	const diagnostics = yield* createDiagnosticLogFx(userDataPaths.diagnostics, pathRoots).pipe(
		Effect.catch((cause) =>
			Effect.sync(() => {
				console.error(
					"Serakki diagnostic log could not be initialized.",
					formatApplicationDiagnosticTextFn({
						value: cause,
						pathRoots,
					}),
				);
				return {
					writeFx: () => Effect.void,
					writeApplicationFx: () => Effect.void,
					readLastGameFx: Effect.succeed(null),
					snapshotFx: Effect.fail(new Error("Serakki diagnostic logs are unavailable.")),
					openDirectoryFx: Effect.void,
					closeFx: Effect.void,
				};
			}),
		),
	);
	const formatCauseTextFn = (cause: unknown) =>
		formatApplicationDiagnosticTextFn({
			value: cause,
			pathRoots,
		});
	const writeApplicationSafelyFx = (record: ApplicationLogRecordSchema.Type) =>
		diagnostics.writeApplicationFx(record).pipe(
			Effect.catch((cause) =>
				Effect.sync(() =>
					console.error(
						formatApplicationDiagnosticTextFn({
							value: cause,
							pathRoots,
						}),
					),
				),
			),
		);
	yield* diagnostics
		.writeApplicationFx({
			level: "info",
			message: "Application started",
			body: "Electron main entered the application lifecycle.",
		})
		.pipe(
			Effect.catch((cause) =>
				Effect.sync(() =>
					console.error(
						formatApplicationDiagnosticTextFn({
							value: cause,
							pathRoots,
						}),
					),
				),
			),
		);
	yield* Effect.sync(() => {
		const reportFatalProcessErrorFn = (
			error: Error,
			origin: NodeJS.UncaughtExceptionOrigin,
		) => {
			try {
				ElectronMainRuntime.runSync(
					diagnostics.writeApplicationFx({
						level: "fatal",
						message: "Main process crashed",
						body: formatApplicationDiagnosticTextFn({
							value: error,
							pathRoots,
							prefix: `Origin: ${origin}`,
						}),
					}),
				);
			} catch (cause) {
				console.error(
					"Serakki could not record the fatal main-process error.",
					formatApplicationDiagnosticTextFn({
						value: cause,
						pathRoots,
					}),
				);
			}
		};
		process.on("uncaughtExceptionMonitor", reportFatalProcessErrorFn);
		app.once("will-quit", () => {
			process.off("uncaughtExceptionMonitor", reportFatalProcessErrorFn);
			void ElectronMainRuntime.runPromise(
				diagnostics
					.writeApplicationFx({
						level: "info",
						message: "Application stopping",
						body: "Electron emitted will-quit.",
					})
					.pipe(Effect.andThen(diagnostics.closeFx)),
			).catch((cause) => {
				console.error(
					"Serakki diagnostic log could not be closed.",
					formatApplicationDiagnosticTextFn({
						value: cause,
						pathRoots,
					}),
				);
			});
		});
	});
	yield* registerPersistenceQuitFx(Scope.close(backendScope, Exit.void), pathRoots);
	yield* registerMemoryWatchdogFx(writeApplicationSafelyFx, diagnostics.writeFx).pipe(
		Scope.provide(backendScope),
	);
	const preferences = yield* createFilesystemPreferencesFx({
		root: userDataPaths.game.root,
	}).pipe(Scope.provide(backendScope));
	yield* platform.identity.readFx.pipe(
		Effect.flatMap((state) =>
			writeApplicationSafelyFx({
				level: state.type === "unavailable" ? "warning" : "info",
				message: `Platform integration ${state.type}`,
				body:
					state.type === "unavailable"
						? state.message
						: "Platform identity does not grant account access.",
			}),
		),
		Effect.catch((cause) =>
			writeApplicationSafelyFx({
				level: "warning",
				message: "Platform identity read failed",
				body: formatCauseTextFn(cause),
			}),
		),
	);
	const windowPreferences = yield* createFilesystemWindowPreferencesFx({
		root: userDataPaths.game.preferences,
	});
	const mainContext = yield* Effect.context<
		FileSystem.FileSystem | Path.Path | ChildProcessSpawner
	>();
	const runBackendPromiseFn = yield* FiberSet.makeRuntimePromise<
		FileSystem.FileSystem | Path.Path
	>().pipe(Scope.provide(backendScope));
	const clients = yield* createBackendClientsFx();
	const localServer = yield* startLocalStartServerFx({
		argv: process.argv,
		root: app.isPackaged
			? join(process.resourcesPath, "start")
			: resolve(app.getAppPath(), ".out/desktop/start"),
		pathRoots,
	});
	yield* Effect.sync(() => app.once("will-quit", localServer.closeFn));
	const games = yield* createFilesystemGameDirectoryCatalogFx({
		mode: SerakkiBuild.mode,
		apiBaseUrl: `${localServer.origin}/api`,
		bundledRoot: app.isPackaged
			? join(process.resourcesPath, "game")
			: resolve(".out/desktop/game"),
		userRoot: userDataPaths.game.games,
	});
	const saves = yield* createFilesystemGameSaveFilesFx({
		root: userDataPaths.game.saves,
	});
	const releaseClientFn = (id: string) => runBackendPromiseFn(games.releaseConsumerFx(id));
	const backend: LocalBackend = {
		clients,
		games,
		saves,
		releaseClientFn,
		runPromiseFn: runBackendPromiseFn,
		preferences,
		diagnosticDelivery: {
			diagnostics,
			writeIncidentFx: (incident) =>
				writeLatestGameIncidentFx({
					incident,
					incidentsRoot: userDataPaths.game.incidents,
					pathRoots,
				}).pipe(Effect.provide(mainContext)),
		},
	};
	const uninstallLocalBackendFn = yield* installLocalBackendFx(backend);
	yield* Effect.sync(() =>
		app.once("will-quit", () => {
			uninstallLocalBackendFn();
			clients.closeFn();
			ElectronMainRuntime.runSync(games.closeFx);
		}),
	);

	const windowModeControllerOwnership = yield* createWindowModeControllerOwnershipFx();
	yield* Effect.sync(() => {
		nativeTheme.themeSource = "dark";
	});

	const trustedRenderer = yield* createTrustedRendererFx({
		rendererUrl: `${localServer.origin}/`,
	});
	const nativeClients = yield* registerBackendClientIpcFx({
		trustedRenderer,
		clients,
		releaseClientFn,
	});
	yield* registerEnginePerformanceIpcFx(userDataPaths.diagnostics, trustedRenderer).pipe(
		Scope.provide(backendScope),
	);
	yield* registerGameEngineIpcFx(trustedRenderer).pipe(Scope.provide(backendScope));
	yield* registerSerakkiElectronIpcFx({
		developerMode,
		platformOverlay: platform.overlay,
		captureClientFn: nativeClients.captureFn,
		trustedRenderer,
		windowModeControllerOwnership,
		windowPreferences,
		diagnostics,
		userDataPaths,
		saves,
	});
	const createWindowFx = windowPreferences.readModeFx.pipe(
		Effect.flatMap((windowMode) =>
			createMainWindowFx({
				trustedRenderer,
				windowMode,
				windowModeControllerOwnership,
				windowPreferences,
			}).pipe(Effect.tap((window) => platform.attachWindowFx(window))),
		),
	);

	yield* createWindowFx;
	yield* writeApplicationSafelyFx({
		level: "info",
		message: "Main window loaded",
		body: "The renderer loaded and the native window was registered.",
	});

	yield* Effect.sync(() => {
		app.on("activate", () => {
			if (BrowserWindow.getAllWindows().length === 0) {
				void ElectronMainRuntime.runPromise(createWindowFx).catch((error) => {
					console.error(
						"Serakki could not create a replacement window.",
						formatApplicationDiagnosticTextFn({
							value: error,
							pathRoots,
						}),
					);
					void ElectronMainRuntime.runPromise(
						writeApplicationSafelyFx({
							level: "error",
							message: "Replacement window creation failed",
							body: formatCauseTextFn(error),
						}),
					);
				});
			}
		});
	});
});
