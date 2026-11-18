import { readApplicationLaunchFx } from "./readApplicationLaunchFx";
import { openStudioLaunchFx } from "./openStudioLaunchFx";
import { registerEnginePerformanceIpcFx } from "./diagnostics/registerEnginePerformanceIpcFx";
import { registerGameEngineIpcFx } from "./registerGameEngineIpcFx";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { writeLatestGameIncidentFx } from "~/game-incident/fx/writeLatestGameIncidentFx";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import type { BackendClient } from "~/application-backend/type/BackendClient";
import type { LocalBackend } from "~/application-backend/service/LocalBackend";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/fx/createFilesystemGameDirectoryCatalogFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";
import { importStudioResourceFilesFx } from "./studio-project/importStudioResourceFilesFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { registerBackendClientIpcFx } from "./registerBackendClientIpcFx";
import { match } from "ts-pattern";
import { app, BrowserWindow, dialog, nativeTheme } from "electron";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, join, resolve } from "node:path";
import { Effect, Semaphore, FiberSet, Scope, Exit, FileSystem, Path } from "effect";
import { toFetchHandler } from "srvx/node";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";
import { createMainWindowFx } from "./createMainWindowFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import { registerSerakkiElectronIpcFx } from "./registerSerakkiElectronIpcFx";
import { createFilesystemPreferencesFx } from "~/application-settings/fx/createFilesystemPreferencesFx";
import { createTrustedRendererFx } from "./security/createTrustedRendererFx";
import { createDiagnosticLogFx } from "./diagnostics/createDiagnosticLogFx";
import { readDiagnosticPathRootsFx } from "./diagnostics/readDiagnosticPathRootsFx";
import { createFilesystemWindowPreferencesFx } from "./window/createFilesystemWindowPreferencesFx";
import { createWindowModeControllerOwnershipFx } from "./window/createWindowModeControllerOwnershipFx";
import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";
import type { StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import { createScopedStudioMcpOwnershipFx } from "~/authoring-mcp/fx/createScopedStudioMcpOwnershipFx";
import { installLocalBackendFx } from "~/application-backend/fx/installLocalBackendFx";
import { createStudioMcpRequestBridgeFx } from "~/authoring-mcp/fx/createStudioMcpRequestBridgeFx";
import { registerStudioProjectIpcFx } from "./studio-project/ipc/registerStudioProjectIpcFx";
import { createFilesystemStudioProjectRepositoryFx } from "~/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { createInstallationFx } from "./cli/createInstallationFx";
import { createCompletionFx } from "./cli/createCompletionFx";
import {
	applicationHardResetArgument,
	consumeApplicationHardResetFx,
} from "./consumeApplicationHardResetFx";
import { registerCliIpcFx } from "./cli/registerCliIpcFx";
import { startLocalStartServerFx } from "./startLocalStartServerFx";
import { importStudioSelectedResourceFilesFx } from "~/resource-authoring/fx/importStudioSelectedResourceFilesFx";
import { replaceStudioCliArtworkFx } from "~/resource-authoring/fx/replaceStudioCliArtworkFx";
import { readLocalBackendFx } from "~/application-backend/fx/readLocalBackendFx";
import { registerPersistenceQuitFx } from "./registerPersistenceQuitFx";
import { registerMemoryWatchdogFx } from "./registerMemoryWatchdogFx";
import { createSteamPlatformFx } from "./createSteamPlatformFx";
import { PlatformOverlayError } from "~/platform-overlay/error/PlatformOverlayError";
import type { SerakkiUserDataPaths } from "~/application-data/type/SerakkiUserDataPaths";
import { admitApplicationInstanceFx } from "./admitApplicationInstanceFx";

export const electronMainFx = Effect.fn("electronMainFx")(function* (
	backendScope: Scope.Closeable,
	onDataPathsFn: (paths: SerakkiUserDataPaths) => void,
	launchArguments: readApplicationLaunchFx.Output = {},
) {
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
	if (process.argv.includes("--steam")) yield* Effect.promise(() => app.whenReady());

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
		.with(
			{
				platform: "linux",
				arch: "x64",
			},
			() => "linux64/libsteam_api.so",
		)
		.otherwise(() => undefined);
	const platform: createSteamPlatformFx.Output = process.argv.includes("--steam")
		? yield* createSteamPlatformFx({
				appId: steamAppId,
				libraryPath:
					steamLibrary === undefined
						? undefined
						: join(
								app.isPackaged
									? join(process.resourcesPath, "steam")
									: resolve(
											app.getAppPath(),
											"../.steam/sdk/redistributable_bin",
										),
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
	let secondLaunchFn: ((argv: readonly string[], directory: string) => void) | undefined;
	let pendingLaunch:
		| {
				readonly argv: readonly string[];
				readonly directory: string;
		  }
		| undefined;
	if (
		!(yield* admitApplicationInstanceFx(
			userDataPaths.root,
			process.argv.includes("--steam"),
			parallelPreview,
			(argv, directory) => {
				if (secondLaunchFn === undefined)
					pendingLaunch = {
						argv,
						directory,
					};
				else secondLaunchFn(argv, directory);
			},
		))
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
					writeStudioMcpFx: () => Effect.void,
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
	const studioProjectServiceOwnership: StudioProjectServiceOwnership =
		yield* createFilesystemStudioProjectRepositoryFx({
			catalogPath: userDataPaths.studio.catalog,
			projectsRoot: userDataPaths.studio.projects,
		}).pipe(
			Effect.map((repository) => ({
				type: "ready" as const,
				repository,
			})),
			Effect.catch((cause) =>
				writeApplicationSafelyFx({
					level: "error",
					message: "Studio storage initialization failed",
					body: formatCauseTextFn(cause),
				}).pipe(
					Effect.tap(() =>
						Effect.sync(() =>
							console.error(
								"Serakki Studio storage could not be initialized.",
								formatApplicationDiagnosticTextFn({
									value: cause,
									pathRoots,
								}),
							),
						),
					),
					Effect.as({
						type: "unavailable" as const,
						message: "The Studio storage could not be initialized.",
					}),
				),
			),
		);
	if (studioProjectServiceOwnership.type === "ready") {
		yield* writeApplicationSafelyFx({
			level: "info",
			message: "Studio storage ready",
			body: `Projects: ${userDataPaths.studio.projects}\nCatalog: ${userDataPaths.studio.catalog}`,
		});
	}
	yield* registerPersistenceQuitFx(
		(studioProjectServiceOwnership.type === "ready"
			? studioProjectServiceOwnership.repository.closeFx
			: Effect.void
		).pipe(Effect.ensuring(Scope.close(backendScope, Exit.void))),
		pathRoots,
	);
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
	const notifyProjectChangedFn = (
		projectId: string,
		excludeClientId?: string,
		excludeGeneration?: string,
	) => {
		const excluded =
			excludeClientId === undefined
				? undefined
				: clients.readFn(excludeClientId, excludeGeneration);
		clients.broadcastFn(
			{
				type: "project-changed",
				projectId,
			},
			excluded,
		);
	};
	const sourceTransfers = yield* Semaphore.make(1);
	const localServer = yield* startLocalStartServerFx({
		argv: process.argv,
		root: app.isPackaged
			? join(process.resourcesPath, "start")
			: resolve(app.getAppPath(), ".out/desktop/start"),
		runtimeMetadataPath: userDataPaths.studio.runtime,
		pathRoots,
		cliImport:
			studioProjectServiceOwnership.type === "ready"
				? {
						replaceArtworkFn: (input) =>
							runBackendPromiseFn(
								sourceTransfers
									.withPermits(1)(
										Effect.gen(function* () {
											const backend = yield* readLocalBackendFx;
											return yield* replaceStudioCliArtworkFx({
												input,
												repository:
													studioProjectServiceOwnership.repository,
												readProjectIdFn: () =>
													backend?.mcpBackend.ownership.readProjectContextFn(),
											});
										}).pipe(
											Effect.tap(() =>
												Effect.sync(() =>
													notifyProjectChangedFn(input.projectId),
												),
											),
										),
									)
									.pipe(Effect.result),
							),
						importFn: (request) =>
							ElectronMainRuntime.runPromise(
								sourceTransfers
									.withPermits(1)(
										importStudioSelectedResourceFilesFx({
											...request,
											repository: studioProjectServiceOwnership.repository,
										}),
									)
									.pipe(
										Effect.tap(() =>
											Effect.sync(() =>
												notifyProjectChangedFn(request.projectId),
											),
										),
										Effect.map(({ resources }) => ({
											resources: resources.map(({ uid, title }) => ({
												uid,
												title,
											})),
										})),
									),
							),
					}
				: undefined,
	});
	yield* Effect.sync(() => app.once("will-quit", localServer.closeFn));
	const mcpRequestBridge = yield* createStudioMcpRequestBridgeFx({
		clients,
		writeDiagnosticRecordFx: diagnostics.writeFx,
	});
	const studioMcpOwnership = yield* createScopedStudioMcpOwnershipFx({
		port: localServer.port,
		boardCommandFx: mcpRequestBridge.runFx,
		refreshProjectFx: mcpRequestBridge.refreshProjectFx,
		writeMcpLogFx: diagnostics.writeStudioMcpFx,
		studio: studioProjectServiceOwnership,
		notifyOverviewChangedFn: (overview) =>
			clients.broadcastFn({
				type: "mcp-overview-changed",
				overview,
			}),
		notifyProjectChangedFn,
	});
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
	let contextClient: BackendClient | undefined;
	const clearContextFn = (client: BackendClient, projectId: string) => {
		mcpRequestBridge.clearOwnerFn(client, projectId);
		if (contextClient !== client || studioMcpOwnership.readProjectContextFn() !== projectId)
			return;
		studioMcpOwnership.clearProjectContextFn(projectId);
		contextClient = undefined;
	};
	clients.subscribeDisconnectFn((client) => {
		if (contextClient !== client) return;
		studioMcpOwnership.resetProjectContextFn();
		contextClient = undefined;
	});
	const releaseClientFn = (id: string) => runBackendPromiseFn(games.releaseConsumerFx(id));
	const mcpFetchFn = toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
		if (!studioMcpOwnership.handleRequestFn(request, response)) response.writeHead(404).end();
	});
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
		projectBackend: {
			ownership: studioProjectServiceOwnership,
			diagnostics,
			sourceTransfers,
			awaitIdleFx: (projectId) =>
				sourceTransfers.withPermits(1)(
					match(studioProjectServiceOwnership)
						.with(
							{
								type: "ready",
							},
							({ repository }) =>
								projectId === undefined
									? repository.awaitIdleFx
									: repository.awaitProjectIdleFx(projectId),
						)
						.otherwise(() => Effect.void),
				),
			importResourcesFx: (request) =>
				studioProjectServiceOwnership.type !== "ready"
					? Effect.fail(
							new ProjectRepositoryError({
								operation: "upsert-resource",
								message: studioProjectServiceOwnership.message,
							}),
						)
					: importStudioResourceFilesFx({
							repository: studioProjectServiceOwnership.repository,
							request,
						}).pipe(Effect.provide(mainContext)),
			notifyProjectChangedFn,
		},
		mcpFetchFn,
		mcpBackend: {
			ownership: studioMcpOwnership,
			bridge: mcpRequestBridge,
			setContextFn: (client, projectId) => {
				contextClient = client;
				studioMcpOwnership.setProjectContextFn(projectId);
				mcpRequestBridge.setOwnerFn(client, projectId);
			},
			clearContextFn,
		},
	};
	const uninstallLocalBackendFn = yield* installLocalBackendFx(backend);
	yield* Effect.sync(() =>
		app.once("will-quit", () => {
			uninstallLocalBackendFn();
			clients.closeFn();
			mcpRequestBridge.closeFn();
			studioMcpOwnership.closeSyncFn();
			ElectronMainRuntime.runSync(games.closeFx);
		}),
	);

	const windowModeControllerOwnership = yield* createWindowModeControllerOwnershipFx();
	yield* Effect.sync(() => {
		nativeTheme.themeSource = "dark";
	});

	const resolveStudioUrlFx = (studio: readApplicationLaunchFx.Studio) =>
		studioProjectServiceOwnership.type === "ready"
			? openStudioLaunchFx(
					studioProjectServiceOwnership.repository,
					localServer.origin,
					studio,
				).pipe(
					Effect.tap(() =>
						studio.mcp
							? studioMcpOwnership.startLocalFx.pipe(
									Effect.flatMap(({ overview }) =>
										overview.local.type === "ready"
											? Effect.void
											: Effect.fail(new Error("Local MCP could not start.")),
									),
								)
							: Effect.void,
					),
				)
			: Effect.fail(new Error("Studio storage is unavailable."));
	const rendererUrl =
		launchArguments.studio === undefined
			? `${localServer.origin}/desktop`
			: yield* resolveStudioUrlFx(launchArguments.studio);
	const trustedRenderer = yield* createTrustedRendererFx({
		rendererUrl,
	});
	const packagedCliLauncherPath = join(process.resourcesPath, "serakki-cli");
	const transientMacAppPath =
		process.execPath.startsWith("/Volumes/") || process.execPath.includes("/AppTranslocation/");
	const cliUnavailableMessage = match({
		packaged: app.isPackaged,
		platform: process.platform,
		transientMacAppPath,
	})
		.with(
			{
				packaged: false,
			},
			() => "serakki-cli can be installed from a packaged Serakki build.",
		)
		.with(
			{
				platform: "darwin",
				transientMacAppPath: true,
			},
			() =>
				"Move the application from the disk image to Applications before installing serakki-cli.",
		)
		.with(
			{
				platform: "darwin",
			},
			() => undefined,
		)
		.otherwise(
			({ platform }) => `serakki-cli installation is not available on ${platform} yet.`,
		);
	const homePath = app.getPath("home");
	const cliInstallation = yield* createInstallationFx({
		commandPath: join(homePath, ".local", "bin", "serakki-cli"),
		launcherPath: packagedCliLauncherPath,
		unavailableMessage: cliUnavailableMessage,
	});
	const shellName = basename(process.env.SHELL ?? "");
	const cliCompletion = yield* createCompletionFx({
		completion: match(shellName)
			.with("zsh", (shell) => ({
				shell,
				path: join(homePath, ".zsh", "completions", "_serakki-cli"),
			}))
			.with("bash", (shell) => ({
				shell,
				path: join(
					homePath,
					".local",
					"share",
					"bash-completion",
					"completions",
					"serakki-cli",
				),
			}))
			.with("fish", (shell) => ({
				shell,
				path: join(homePath, ".config", "fish", "completions", "serakki-cli.fish"),
			}))
			.otherwise(() => undefined),
		launcherPath: packagedCliLauncherPath,
		unavailableMessage: cliUnavailableMessage,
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
		platformIdentity: platform.identity,
		platformOverlay: platform.overlay,
		captureClientFn: nativeClients.captureFn,
		trustedRenderer,
		windowModeControllerOwnership,
		windowPreferences,
		diagnostics,
		userDataPaths,
		saves,
	});
	yield* registerStudioProjectIpcFx({
		captureClientFn: nativeClients.captureFn,
		diagnostics,
		trustedRenderer,
		ownership: studioProjectServiceOwnership,
	});
	yield* registerCliIpcFx({
		captureClientFn: nativeClients.captureFn,
		completion: cliCompletion,
		installation: cliInstallation,
		trustedRenderer,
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
	const launchGate = yield* Semaphore.make(1);
	secondLaunchFn = (argv, directory) => {
		void ElectronMainRuntime.runPromise(
			launchGate.withPermits(1)(
				Effect.gen(function* () {
					const next = yield* readApplicationLaunchFx(argv, directory);
					yield* writeApplicationSafelyFx({
						level: "info",
						message: "Studio launch requested",
						body: `Launch: ${next.studio?.launch ?? "none"}`,
					});
					if (next.studio === undefined) return;
					const window = BrowserWindow.getAllWindows()[0];
					if (window === undefined) return;
					const pathname = new URL(window.webContents.getURL()).pathname;
					if (
						pathname !== "/desktop/main-menu" &&
						!/^\/desktop\/studio\/[^/]+\/board\/?$/u.test(pathname)
					)
						return yield* Effect.fail(
							new Error(
								"Return to the Studio Board before launching a scene. Unsaved editor forms are preserved.",
							),
						);
					if (
						next.controlPort !== undefined &&
						next.controlPort !== launchArguments.controlPort
					)
						return yield* Effect.fail(
							new Error(
								"The running application uses another control port. Restart it with the requested --control port.",
							),
						);
					const url = yield* resolveStudioUrlFx(next.studio);
					yield* Effect.promise(() => window.loadURL(url));
					yield* writeApplicationSafelyFx({
						level: "info",
						message: "Studio launch opened",
						body: `Launch: ${next.studio.launch}`,
					});
				}),
			),
		).catch((cause: unknown) => {
			console.error(
				"Serakki Studio launch failed",
				formatApplicationDiagnosticTextFn({
					value: cause,
					pathRoots,
				}),
			);
			dialog.showErrorBox(
				"Serakki could not open the Studio scene",
				cause instanceof Error ? cause.message : String(cause),
			);
		});
	};
	if (pendingLaunch !== undefined) {
		secondLaunchFn(pendingLaunch.argv, pendingLaunch.directory);
		pendingLaunch = undefined;
	}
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
