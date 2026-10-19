import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { writeLatestGameIncidentFx } from "~/game-incident/fx/writeLatestGameIncidentFx";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import type { BackendClient } from "~/application-backend/service/BackendClients";
import { createLocalBackendFx } from "~/application-backend/fx/createLocalBackendFx";
import { createFilesystemGameDirectoryCatalogFx } from "~/game-catalog/filesystem/fx/createFilesystemGameDirectoryCatalogFx";
import { createFilesystemGameSaveFilesFx } from "~/game-persistence/fx/createFilesystemGameSaveFilesFx";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { importEditorResourceFilesFx } from "./editor-project/importEditorResourceFilesFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { registerBackendClientIpcFx } from "./registerBackendClientIpcFx";
import { match } from "ts-pattern";
import { app, BrowserWindow, dialog, nativeTheme } from "electron";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, dirname, join, resolve } from "node:path";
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
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { createFilesystemEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createFilesystemEditorMcpOwnershipFx";
import { installLocalBackendFx } from "~/application-backend/layer/LocalLayer";
import { createEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createEditorMcpRequestBridgeFx";
import { registerEditorProjectIpcFx } from "./editor-project/ipc/registerEditorProjectIpcFx";
import { createFilesystemEditorProjectRepositoryFx } from "~/project-authoring/filesystem/fx/createFilesystemEditorProjectRepositoryFx";
import { createInstallationFx } from "./cli/createInstallationFx";
import { createCompletionFx } from "./cli/createCompletionFx";
import {
	applicationHardResetArgument,
	consumeApplicationHardResetFx,
} from "./consumeApplicationHardResetFx";
import { registerCliIpcFx } from "./cli/registerCliIpcFx";
import { startLocalStartServerFx } from "./startLocalStartServerFx";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";
import { registerPersistenceQuitFx } from "./registerPersistenceQuitFx";

export const electronMainFx = Effect.fn("electronMainFx")(function* () {
	const parallelPreview =
		process.argv.includes("--serakki-parallel-preview") &&
		!process.argv.includes(applicationHardResetArgument);
	if (!parallelPreview) {
		const hasSingleInstanceLock = app.requestSingleInstanceLock();
		if (!hasSingleInstanceLock) {
			app.quit();
			return;
		}

		yield* Effect.sync(() => {
			app.on("second-instance", () => {
				const window = BrowserWindow.getAllWindows()[0];
				if (!window) return;
				if (window.isMinimized()) window.restore();
				window.focus();
			});
		});
	}
	yield* Effect.sync(() => {
		app.on("window-all-closed", () => {
			app.quit();
		});
	});
	yield* Effect.promise(() => app.whenReady());

	const resetSucceeded = yield* consumeApplicationHardResetFx.pipe(
		Effect.match({
			onSuccess: () => true,
			onFailure: (cause) => {
				dialog.showErrorBox("Serakki could not reset its data", String(cause));
				app.exit(1);
				return false;
			},
		}),
	);
	if (!resetSucceeded) return;

	const userDataPaths = yield* resolveSerakkiUserDataPathsFx;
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
					directoryPath: "",
					writeFx: () => Effect.void,
					writeEditorMcpFx: () => Effect.void,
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
	const editorProjectServiceOwnership: EditorProjectServiceOwnership =
		yield* createFilesystemEditorProjectRepositoryFx({
			catalogPath: userDataPaths.editor.catalog,
			projectsRoot: userDataPaths.editor.projects,
		}).pipe(
			Effect.map((repository) => ({
				type: "ready" as const,
				repository,
			})),
			Effect.catch((cause) =>
				writeApplicationSafelyFx({
					level: "error",
					message: "Editor storage initialization failed",
					body: formatCauseTextFn(cause),
				}).pipe(
					Effect.tap(() =>
						Effect.sync(() =>
							console.error(
								"Serakki editor storage could not be initialized.",
								formatApplicationDiagnosticTextFn({
									value: cause,
									pathRoots,
								}),
							),
						),
					),
					Effect.as({
						type: "unavailable" as const,
						message: "The editor storage could not be initialized.",
					}),
				),
			),
		);
	if (editorProjectServiceOwnership.type === "ready") {
		yield* writeApplicationSafelyFx({
			level: "info",
			message: "Editor storage ready",
			body: `Projects: ${userDataPaths.editor.projects}\nCatalog: ${userDataPaths.editor.catalog}`,
		});
	}
	const backendScope = yield* Scope.make();
	const preferences = yield* createFilesystemPreferencesFx({
		root: userDataPaths.game.root,
	}).pipe(Scope.provide(backendScope));
	yield* registerPersistenceQuitFx(
		(editorProjectServiceOwnership.type === "ready"
			? editorProjectServiceOwnership.repository.closeFx
			: Effect.void
		).pipe(Effect.ensuring(Scope.close(backendScope, Exit.void))),
		pathRoots,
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
			: resolve(process.cwd(), ".output"),
		runtimeMetadataPath: userDataPaths.editor.runtime,
		pathRoots,
		cliImport:
			editorProjectServiceOwnership.type === "ready"
				? {
						importFn: (request) =>
							ElectronMainRuntime.runPromise(
								sourceTransfers
									.withPermits(1)(
										importEditorSelectedResourceFilesFx({
											...request,
											repository: editorProjectServiceOwnership.repository,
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
	const mcpRequestBridge = yield* createEditorMcpRequestBridgeFx({
		clients,
		writeDiagnosticRecordFx: diagnostics.writeFx,
	});
	const editorMcpOwnership = yield* createFilesystemEditorMcpOwnershipFx({
		port: localServer.port,
		boardCommandFx: mcpRequestBridge.runFx,
		refreshProjectFx: mcpRequestBridge.refreshProjectFx,
		writeMcpLogFx: diagnostics.writeEditorMcpFx,
		editor: editorProjectServiceOwnership,
		notifyOverviewChangedFn: (overview) =>
			clients.broadcastFn({
				type: "mcp-overview-changed",
				overview,
			}),
		notifyProjectChangedFn,
		root: userDataPaths.editor.root,
	});
	const games = yield* createFilesystemGameDirectoryCatalogFx({
		runtime: SerakkiBuild.mode,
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
		if (contextClient !== client || editorMcpOwnership.readProjectContextFn() !== projectId)
			return;
		editorMcpOwnership.clearProjectContextFn(projectId);
		contextClient = undefined;
	};
	clients.subscribeDisconnectFn((client) => {
		if (contextClient !== client) return;
		editorMcpOwnership.resetProjectContextFn();
		contextClient = undefined;
	});
	const releaseClientFn = (id: string) => runBackendPromiseFn(games.releaseConsumerFx(id));
	const mcpFetchFn = toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
		if (!editorMcpOwnership.handleRequestFn(request, response)) response.writeHead(404).end();
	});
	const backend = yield* createLocalBackendFx({
		clients,
		games,
		saves,
		editorProjects: editorProjectServiceOwnership,
		releaseClientFn,
		runPromiseFn: runBackendPromiseFn,
		preferences,
		diagnosticsBackend: {
			diagnostics,
			writeIncidentFx: (incident) =>
				writeLatestGameIncidentFx({
					incident,
					incidentsRoot: userDataPaths.game.incidents,
					pathRoots,
				}).pipe(Effect.provide(mainContext)),
		},
		projectBackend: {
			ownership: editorProjectServiceOwnership,
			diagnostics,
			sourceTransfers,
			awaitIdleFx: sourceTransfers.withPermits(1)(
				editorProjectServiceOwnership.type === "ready"
					? editorProjectServiceOwnership.repository.awaitIdleFx
					: Effect.void,
			),
			importResourcesFx: (request) =>
				editorProjectServiceOwnership.type !== "ready"
					? Effect.fail(
							new ProjectRepositoryError({
								operation: "upsert-resource",
								message: editorProjectServiceOwnership.message,
							}),
						)
					: importEditorResourceFilesFx({
							repository: editorProjectServiceOwnership.repository,
							request,
						}).pipe(Effect.provide(mainContext)),
			notifyProjectChangedFn,
			publishOptimizationProgressFn: (id, progress, generation) =>
				clients.readFn(id, generation)?.sendFn({
					type: "optimization-progress",
					projectId: progress.projectId,
					expectedRevision: progress.expectedRevision,
					progress: {
						completedResourceCount: progress.completedResourceCount,
						phase: progress.phase,
						totalResourceCount: progress.totalResourceCount,
					},
				}),
		},
		localEditor: {
			mcpFetchFn,
			mcpBackend: {
				ownership: editorMcpOwnership,
				bridge: mcpRequestBridge,
				setContextFn: (client, projectId) => {
					contextClient = client;
					editorMcpOwnership.setProjectContextFn(projectId);
					mcpRequestBridge.setOwnerFn(client, projectId);
				},
				clearContextFn,
			},
		},
	});
	const uninstallLocalBackendFn = yield* installLocalBackendFx(backend);
	yield* Effect.sync(() =>
		app.once("will-quit", () => {
			uninstallLocalBackendFn();
			clients.closeFn();
			mcpRequestBridge.closeFn();
			editorMcpOwnership.closeSyncFn();
			ElectronMainRuntime.runSync(games.closeFx);
		}),
	);

	const windowModeControllerOwnership = yield* createWindowModeControllerOwnershipFx();
	yield* Effect.sync(() => {
		nativeTheme.themeSource = "dark";
	});

	const trustedRenderer = yield* createTrustedRendererFx({
		rendererUrl: `${localServer.origin}/desktop`,
	});
	const packagedCliLauncherPath = join(dirname(process.execPath), "serakki-cli");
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
				"Move Serakki.app from the disk image to Applications before installing serakki-cli.",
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
	yield* registerSerakkiElectronIpcFx({
		captureClientFn: nativeClients.captureFn,
		trustedRenderer,
		windowModeControllerOwnership,
		windowPreferences,
		diagnostics,
		userDataPaths,
		saves,
	});
	yield* registerEditorProjectIpcFx({
		captureClientFn: nativeClients.captureFn,
		diagnostics,
		trustedRenderer,
		ownership: editorProjectServiceOwnership,
		sourceTransfers,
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
			}),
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
