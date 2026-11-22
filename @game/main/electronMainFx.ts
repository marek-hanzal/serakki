// long-file: 320 lines; the Electron main composition root acquiring platform, data root, diagnostics, backend and window ownership in one ordered process Scope.
import { installProcessDiagnosticsFx } from "./diagnostics/installProcessDiagnosticsFx";
import { registerWindowReplacementFx } from "./window/registerWindowReplacementFx";
import { SerakkiWindowTitle } from "~/edition/constant/SerakkiWindowTitle";
import { Effect, Exit, FiberSet, FileSystem, Path, Scope } from "effect";
import { app, dialog, nativeTheme } from "electron";
import { join, resolve } from "node:path";
import { match } from "ts-pattern";
import { createBackendClientsFx } from "~/client/fx/createBackendClientsFx";
import { installLocalBackendFx } from "~/server/fx/installLocalBackendFx";
import { readGameLocalBackendFx } from "~/server/fx/readGameLocalBackendFx";
import type { GameLocalBackend } from "~/server/service/GameLocalBackend";
import { GameLocalBackendBrand } from "~/server/constant/GameLocalBackendBrand";
import { SerakkiBuild } from "~/edition/constant/SerakkiBuild";
import { resolveSerakkiUserDataPathsFx } from "~/data/fx/resolveSerakkiUserDataPathsFx";
import type { SerakkiUserDataPaths } from "~/data/type/SerakkiUserDataPaths";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import { createFilesystemPreferencesFx } from "~/settings/fx/createFilesystemPreferencesFx";
import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/fx/createFilesystemGameDirectoryCatalogFx";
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
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import { registerBackendClientIpcFx } from "./registerBackendClientIpcFx";
import { registerGameEngineIpcFx } from "./registerGameEngineIpcFx";
import { registerMemoryWatchdogFx } from "./registerMemoryWatchdogFx";
import { registerPersistenceQuitFx } from "./registerPersistenceQuitFx";
import { registerDesktopApplicationIpcFx } from "./registerDesktopApplicationIpcFx";
import { registerSerakkiElectronIpcFx } from "./registerSerakkiElectronIpcFx";
import { createTrustedRendererFx } from "./security/createTrustedRendererFx";
import { startLocalStartServerFx } from "./startLocalStartServerFx";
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
	if (
		!(yield* admitApplicationInstanceFx({
			data: userDataPaths.root,
			steam: steamRequested,
			parallelPreview,
			refusal: {
				title: "Serakki is already running",
				message:
					"Close the running Serakki application before opening a different data directory or switching between Steam and local play.",
			},
		}))
	) {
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
	const { formatCauseTextFn, writeApplicationSafelyFx } = yield* installProcessDiagnosticsFx({
		diagnostics,
		pathRoots,
	});
	yield* registerPersistenceQuitFx(Scope.close(backendScope, Exit.void), pathRoots);
	yield* registerMemoryWatchdogFx(writeApplicationSafelyFx, diagnostics.writeFx).pipe(
		Scope.provide(backendScope),
	);
	const preferences = yield* createFilesystemPreferencesFx({
		root: userDataPaths.game.root,
		schema: PlayerPreferencesSchema,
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
	const runBackendPromiseFn = yield* FiberSet.makeRuntimePromise<
		FileSystem.FileSystem | Path.Path
	>().pipe(Scope.provide(backendScope));
	const clients = yield* createBackendClientsFx();
	const localServer = yield* startLocalStartServerFx({
		argv: process.argv,
		defaultPort: 32311,
		root: app.isPackaged
			? join(process.resourcesPath, "start")
			: resolve(app.getAppPath(), ".out/desktop/start"),
		readLocalBackendFx: readGameLocalBackendFx,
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
	const backend: GameLocalBackend = {
		[GameLocalBackendBrand]: true,
		clients,
		games,
		saves,
		releaseClientFn,
		runPromiseFn: runBackendPromiseFn,
		preferences,
		diagnosticDelivery: {
			diagnostics,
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
	yield* registerGameEngineIpcFx(trustedRenderer).pipe(Scope.provide(backendScope));
	yield* registerDesktopApplicationIpcFx({
		developerMode,
		captureClientFn: nativeClients.captureFn,
		trustedRenderer,
		windowModeControllerOwnership,
		diagnostics,
		lastGame: {
			readFx: diagnostics.readLastGameFx,
			saves,
		},
		userDataRoot: userDataPaths.root,
	});
	yield* registerSerakkiElectronIpcFx({
		platformOverlay: platform.overlay,
		captureClientFn: nativeClients.captureFn,
		trustedRenderer,
		userDataPaths,
	});
	const createWindowFx = preferences.readFx.pipe(
		Effect.flatMap(({ windowMode }) =>
			createMainWindowFx({
				title: SerakkiWindowTitle,
				trustedRenderer,
				windowMode,
				windowModeControllerOwnership,
				preferences,
			}).pipe(Effect.tap((window) => platform.attachWindowFx(window))),
		),
	);

	yield* createWindowFx;
	yield* writeApplicationSafelyFx({
		level: "info",
		message: "Main window loaded",
		body: "The renderer loaded and the native window was registered.",
	});

	yield* registerWindowReplacementFx({
		createWindowFx,
		pathRoots,
		formatCauseTextFn,
		writeApplicationSafelyFx,
	});
});
