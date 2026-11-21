// long-file: 509 lines; Electron main composition root: one ordered startup, ownership and shutdown sequence.
import { installProcessDiagnosticsFx } from "~electron/main/diagnostics/installProcessDiagnosticsFx";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import { registerWindowReplacementFx } from "~electron/main/window/registerWindowReplacementFx";
import { Effect, Exit, FiberSet, FileSystem, Path, Scope, Semaphore } from "effect";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { app, BrowserWindow, dialog, nativeTheme } from "electron";
import { join, resolve } from "node:path";
import { match } from "ts-pattern";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import { createBackendClientsFx } from "~/client/fx/createBackendClientsFx";
import { installLocalBackendFx } from "~/server/fx/installLocalBackendFx";
import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { StudioLocalBackendBrand } from "~studio/server/constant/StudioLocalBackendBrand";
import type { BackendClient } from "~/client/type/BackendClient";
import { createFilesystemPreferencesFx } from "~/settings/fx/createFilesystemPreferencesFx";
import { PreferencesSchema } from "~/settings/schema/PreferencesSchema";
import { createStudioMcpOwnershipFx } from "~studio/authoring-mcp/fx/createStudioMcpOwnershipFx";
import { createStudioCommandBridgeFx } from "~studio/studio-command/fx/createStudioCommandBridgeFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import type { StudioProjectServiceOwnership } from "~studio/project-authoring/service/StudioProjectServiceOwnership";
import { createMainWindowFx } from "~electron/main/createMainWindowFx";
import { createDiagnosticLogFx } from "./diagnostics/createDiagnosticLogFx";
import { readDiagnosticPathRootsFx } from "~electron/main/diagnostics/readDiagnosticPathRootsFx";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import { openStudioLaunchFx } from "./openStudioLaunchFx";
import { readApplicationLaunchFx } from "./readApplicationLaunchFx";
import { registerBackendClientIpcFx } from "~electron/main/registerBackendClientIpcFx";
import { registerGameEngineIpcFx } from "~electron/main/registerGameEngineIpcFx";
import { registerSerakkiElectronIpcFx } from "./registerSerakkiElectronIpcFx";
import { createTrustedRendererFx } from "~electron/main/security/createTrustedRendererFx";
import { importStudioResourceFilesFx } from "./studio-project/importStudioResourceFilesFx";
import { registerStudioProjectIpcFx } from "./studio-project/ipc/registerStudioProjectIpcFx";
import { createFilesystemWindowPreferencesFx } from "~electron/main/window/createFilesystemWindowPreferencesFx";
import { createWindowModeControllerOwnershipFx } from "~electron/main/window/createWindowModeControllerOwnershipFx";

import { readStudioLocalBackendFx } from "~studio/server/fx/readStudioLocalBackendFx";
import type { StudioUserDataPaths } from "~studio/data/type/StudioUserDataPaths";
import { importStudioSelectedResourceFilesFx } from "~studio/resource-authoring/fx/importStudioSelectedResourceFilesFx";
import { replaceStudioCliArtworkFx } from "~studio/resource-authoring/fx/replaceStudioCliArtworkFx";
import { admitApplicationInstanceFx } from "~electron/main/admitApplicationInstanceFx";
import { registerMemoryWatchdogFx } from "~electron/main/registerMemoryWatchdogFx";
import { registerPersistenceQuitFx } from "~electron/main/registerPersistenceQuitFx";
import { startLocalStartServerFx } from "./startLocalStartServerFx";

export const electronMainFx = Effect.fn("electronMainFx")(function* (
	backendScope: Scope.Closeable,
	userDataPaths: StudioUserDataPaths,
	onDataPathsFn: (paths: StudioUserDataPaths) => void,
	launchArguments: readApplicationLaunchFx.Output = {},
) {
	const developerMode = process.argv.includes("--dev");
	const parallelPreview = process.argv.includes("--serakki-parallel-preview");
	yield* Effect.sync(() => {
		app.on("window-all-closed", () => {
			app.quit();
		});
	});
	let secondLaunchFn: ((argv: readonly string[], directory: string) => void) | undefined;
	let pendingLaunch:
		| {
				readonly argv: readonly string[];
				readonly directory: string;
		  }
		| undefined;
	if (
		!(yield* admitApplicationInstanceFx({
			data: userDataPaths.root,
			steam: false,
			parallelPreview,
			refusal: {
				title: "Serakki Studio is already running",
				message: "Close the running Studio before opening a different data directory.",
			},
			onSecondInstanceFn: (argv, directory) => {
				if (secondLaunchFn === undefined)
					pendingLaunch = {
						argv,
						directory,
					};
				else secondLaunchFn(argv, directory);
			},
		}))
	) {
		yield* Scope.close(backendScope, Exit.void);
		app.quit();
		return;
	}
	yield* Effect.promise(() => app.whenReady());
	yield* Effect.sync(() => onDataPathsFn(userDataPaths));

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
					writeMcpFx: () => Effect.void,
					writeApplicationFx: () => Effect.void,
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
	const studioProjectServiceOwnership: StudioProjectServiceOwnership =
		yield* createFilesystemStudioProjectRepositoryFx({
			catalogPath: userDataPaths.catalog,
			projectsRoot: userDataPaths.projects,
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
			body: `Projects: ${userDataPaths.projects}\nCatalog: ${userDataPaths.catalog}`,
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
		root: userDataPaths.root,
		schema: PreferencesSchema,
	}).pipe(Scope.provide(backendScope));
	const windowPreferences = yield* createFilesystemWindowPreferencesFx({
		root: userDataPaths.preferences,
	});
	const mainContext = yield* Effect.context<
		FileSystem.FileSystem | Path.Path | ChildProcessSpawner
	>();
	const runBackendPromiseFn = yield* FiberSet.makeRuntimePromise<
		FileSystem.FileSystem | Path.Path
	>().pipe(Scope.provide(backendScope));
	const clients = yield* createBackendClientsFx<StudioEventSchema.Type>();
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
	const commandBridge = yield* createStudioCommandBridgeFx({
		clients,
		writeDiagnosticRecordFx: diagnostics.writeFx,
		activateFn: () => {
			const window = BrowserWindow.getAllWindows()[0];
			if (window === undefined) throw new Error("The Studio window is unavailable.");
			if (window.isMinimized()) window.restore();
			window.show();
			app.focus({
				steal: true,
			});
			window.focus();
			window.webContents.focus();
		},
	});
	const localServer = yield* startLocalStartServerFx({
		argv: process.argv,
		root: app.isPackaged
			? join(process.resourcesPath, "start")
			: resolve(app.getAppPath(), ".out/desktop/start"),
		runtimeMetadataPath: userDataPaths.runtime,
		pathRoots,
		cliImport:
			studioProjectServiceOwnership.type === "ready"
				? {
						boardCommandsFn: (input, signal) =>
							runBackendPromiseFn(
								Effect.gen(function* () {
									const projectId = commandBridge.readProjectIdFn();
									if (projectId === undefined)
										return yield* Effect.fail(
											new Error(
												"Open a project in Studio before playing Board commands.",
											),
										);
									return yield* commandBridge.runFx(projectId, input.commands);
								}),
								{
									signal,
								},
							),
						replaceArtworkFn: (input) =>
							runBackendPromiseFn(
								sourceTransfers
									.withPermits(1)(
										Effect.gen(function* () {
											const backend = yield* readStudioLocalBackendFx;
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

	const studioMcpOwnership = yield* createStudioMcpOwnershipFx({
		boardCommandFx: commandBridge.runFx,
		refreshProjectFx: commandBridge.refreshProjectFx,
		writeMcpLogFx: diagnostics.writeMcpFx,
		studio: studioProjectServiceOwnership,
		notifyProjectChangedFn,
	});
	let contextClient: BackendClient<StudioEventSchema.Type> | undefined;
	const clearContextFn = (client: BackendClient<StudioEventSchema.Type>, projectId: string) => {
		commandBridge.clearOwnerFn(client, projectId);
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
	const releaseClientFn = async (id: string) => {
		const client = clients.readFn(id);
		if (client !== undefined && client === contextClient) {
			studioMcpOwnership.resetProjectContextFn();
			contextClient = undefined;
		}
	};
	const backend: StudioLocalBackend = {
		[StudioLocalBackendBrand]: true,
		clients,
		commandBridge: commandBridge,

		releaseClientFn,
		runPromiseFn: runBackendPromiseFn,
		preferences,
		diagnostics,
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
		mcpBackend: {
			ownership: studioMcpOwnership,
			setContextFn: (client, projectId) => {
				contextClient = client;
				studioMcpOwnership.setProjectContextFn(projectId);
				commandBridge.setOwnerFn(client, projectId);
			},
			clearContextFn,
		},
	};
	const uninstallLocalBackendFn = yield* installLocalBackendFx(backend);
	yield* Effect.sync(() =>
		app.once("will-quit", () => {
			uninstallLocalBackendFn();
			clients.closeFn();
			commandBridge.closeFn();
			studioMcpOwnership.closeSyncFn();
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
				)
			: Effect.fail(new Error("Studio storage is unavailable."));
	const rendererUrl =
		launchArguments.studio === undefined
			? `${localServer.origin}/`
			: yield* resolveStudioUrlFx(launchArguments.studio);
	const trustedRenderer = yield* createTrustedRendererFx({
		rendererUrl,
	});
	const nativeClients = yield* registerBackendClientIpcFx({
		trustedRenderer,
		clients,
		releaseClientFn,
	});
	yield* registerGameEngineIpcFx(trustedRenderer).pipe(Scope.provide(backendScope));
	yield* registerSerakkiElectronIpcFx({
		developerMode,

		captureClientFn: nativeClients.captureFn,
		trustedRenderer,
		windowModeControllerOwnership,
		windowPreferences,
		diagnostics,
		userDataPaths,
	});
	yield* registerStudioProjectIpcFx({
		captureClientFn: nativeClients.captureFn,
		diagnostics,
		trustedRenderer,
		ownership: studioProjectServiceOwnership,
	});
	const createWindowFx = windowPreferences.readModeFx.pipe(
		Effect.flatMap((windowMode) =>
			createMainWindowFx({
				title: "Serakki Studio",
				trustedRenderer,
				windowMode,
				windowModeControllerOwnership,
				windowPreferences,
			}),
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
						pathname !== "/main-menu" &&
						pathname !== "/projects" &&
						!/^\/studio\/[^/]+\/board\/?$/u.test(pathname)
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

	yield* registerWindowReplacementFx({
		createWindowFx,
		pathRoots,
		formatCauseTextFn,
		writeApplicationSafelyFx,
	});
});
