import { match } from "ts-pattern";
import { app, BrowserWindow, dialog, nativeTheme, protocol } from "electron";
import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, dirname, join, resolve } from "node:path";
import { Effect, Semaphore } from "effect";
import { toFetchHandler } from "srvx/node";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";
import type { ApplicationLogRecordSchema } from "../contract/diagnostics/ApplicationLogRecord";
import { createMainWindowFx } from "./createMainWindowFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import { createEditorResourceProtocolFx } from "./createEditorResourceProtocolFx";
import { handleSerakkiProtocolRequestFx } from "./handleSerakkiProtocolRequestFx";
import { createGameResourceProtocolFx } from "./createGameResourceProtocolFx";
import { registerSerakkiElectronIpcFx } from "./registerSerakkiElectronIpcFx";
import { createFilesystemAppearancePreferencesFx } from "./appearance/createFilesystemAppearancePreferencesFx";
import { createFilesystemCheatPreferencesFx } from "./cheat/createFilesystemCheatPreferencesFx";
import { createFilesystemLauncherPreferencesFx } from "./launcher/createFilesystemLauncherPreferencesFx";
import { createTrustedRendererFx } from "./security/createTrustedRendererFx";
import { createDiagnosticLogFx } from "./diagnostics/createDiagnosticLogFx";
import { createFilesystemWindowPreferencesFx } from "./window/createFilesystemWindowPreferencesFx";
import { createFilesystemSoundPreferencesFx } from "./sound/createFilesystemSoundPreferencesFx";
import { createWindowModeControllerOwnershipFx } from "./window/createWindowModeControllerOwnershipFx";
import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { registerEditorMcpPreferencesIpcFx } from "./editor-mcp/ipc/registerEditorMcpPreferencesIpcFx";
import { createFilesystemEditorMcpOwnershipFx } from "~/authoring-mcp/fx/createFilesystemEditorMcpOwnershipFx";
import { installMcpApiHandlerFx } from "~/authoring-mcp/http/McpApiHandler";
import { createEditorMcpRequestBridgeFx } from "./editor-mcp/fx/createEditorMcpRequestBridgeFx";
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
	const diagnostics = yield* createDiagnosticLogFx(userDataPaths.diagnostics).pipe(
		Effect.catch((cause) =>
			Effect.sync(() => {
				console.error("Serakki diagnostic log could not be initialized.", cause);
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
		});
	const writeApplicationSafelyFx = (record: ApplicationLogRecordSchema.Type) =>
		diagnostics
			.writeApplicationFx(record)
			.pipe(Effect.catch((cause) => Effect.sync(() => console.error(cause))));
	yield* diagnostics
		.writeApplicationFx({
			level: "info",
			message: "Application started",
			body: "Electron main entered the application lifecycle.",
		})
		.pipe(Effect.catch((cause) => Effect.sync(() => console.error(cause))));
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
							prefix: `Origin: ${origin}`,
						}),
					}),
				);
			} catch (cause) {
				console.error("Serakki could not record the fatal main-process error.", cause);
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
				console.error("Serakki diagnostic log could not be closed.", cause);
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
								cause,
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
		yield* Effect.sync(() => {
			app.once("will-quit", () => {
				ElectronMainRuntime.runSync(editorProjectServiceOwnership.repository.closeFx);
			});
		});
	}
	const appearancePreferences = yield* createFilesystemAppearancePreferencesFx({
		root: userDataPaths.game.preferences,
	});
	const cheatPreferences = yield* createFilesystemCheatPreferencesFx({
		root: userDataPaths.game.preferences,
	});
	const launcherPreferences = yield* createFilesystemLauncherPreferencesFx({
		root: userDataPaths.game.preferences,
	});
	const windowPreferences = yield* createFilesystemWindowPreferencesFx({
		root: userDataPaths.game.preferences,
	});
	const soundPreferences = yield* createFilesystemSoundPreferencesFx({
		root: userDataPaths.game.preferences,
	});
	const notifyProjectChangedFn = (projectId: string) => {
		for (const window of BrowserWindow.getAllWindows()) {
			if (window.isDestroyed()) continue;
			window.webContents.send(SerakkiElectronApi.channels.editorProjectChanged, projectId);
		}
	};
	const sourceTransfers = yield* Semaphore.make(1);
	const localServer = yield* startLocalStartServerFx({
		argv: process.argv,
		root: app.isPackaged
			? join(process.resourcesPath, "start")
			: resolve(process.cwd(), ".output"),
		packaged: app.isPackaged,
		runtimeMetadataPath: userDataPaths.editor.runtime,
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
		writeDiagnosticRecordFx: diagnostics.writeFx,
	});
	const editorMcpOwnership = yield* createFilesystemEditorMcpOwnershipFx({
		port: localServer.port,
		boardCommandFx: mcpRequestBridge.runFx,
		refreshProjectFx: mcpRequestBridge.refreshProjectFx,
		writeMcpLogFx: diagnostics.writeEditorMcpFx,
		editor: editorProjectServiceOwnership,
		notifyOverviewChangedFn: (overview) => {
			for (const window of BrowserWindow.getAllWindows()) {
				if (window.isDestroyed()) continue;
				window.webContents.send(
					SerakkiElectronApi.channels.editorMcpOverviewChanged,
					overview,
				);
			}
		},
		notifyProjectChangedFn,
		root: userDataPaths.editor.root,
	});
	// Start routes own the paths; srvx carries the existing Node MCP/OAuth handler across the Fetch boundary.
	const uninstallMcpApiHandlerFn = yield* installMcpApiHandlerFx({
		fetchFn: toFetchHandler((request: IncomingMessage, response: ServerResponse) => {
			if (!editorMcpOwnership.handleRequestFn(request, response))
				response.writeHead(404).end();
		}),
	});
	yield* Effect.sync(() => app.once("will-quit", uninstallMcpApiHandlerFn));
	yield* Effect.sync(() => app.once("will-quit", editorMcpOwnership.closeSyncFn));
	yield* Effect.sync(() => app.once("will-quit", mcpRequestBridge.closeFn));
	const windowModeControllerOwnership = yield* createWindowModeControllerOwnershipFx();
	yield* Effect.sync(() => {
		nativeTheme.themeSource = "dark";
	});

	const rendererRoot = fileURLToPath(new URL("../renderer", import.meta.url));
	const trustedRenderer = yield* createTrustedRendererFx({
		isPackaged: app.isPackaged,
		developmentRendererUrl: process.env.ELECTRON_RENDERER_URL,
		packagedRendererUrl: app.isPackaged ? `${localServer.origin}/` : undefined,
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
	const editorResourceProtocol =
		editorProjectServiceOwnership.type === "ready"
			? yield* createEditorResourceProtocolFx({
					readResourceLocationFx:
						editorProjectServiceOwnership.repository.readResourceLocationFx,
					isTrustedUrlFn: trustedRenderer.isTrustedUrlFn,
				})
			: undefined;
	const gameResourceProtocol = yield* createGameResourceProtocolFx({
		installationsRoot: userDataPaths.game.installations,
		isTrustedUrlFn: trustedRenderer.isTrustedUrlFn,
	});
	yield* Effect.sync(() => {
		protocol.handle("serakki", (request) =>
			ElectronMainRuntime.runPromise(
				handleSerakkiProtocolRequestFx({
					request,
					rendererRoot,
					handleEditorResourceRequestFx: editorResourceProtocol?.handleRequestFx,
					handleGameResourceRequestFx: gameResourceProtocol.handleRequestFx,
				}),
			),
		);
	});
	yield* registerSerakkiElectronIpcFx({
		bundledSerapacksRoot: app.isPackaged
			? join(process.resourcesPath, "game")
			: resolve(".out/desktop/game"),
		trustedRenderer,
		appearancePreferences,
		cheatPreferences,
		launcherPreferences,
		soundPreferences,
		windowModeControllerOwnership,
		windowPreferences,
		diagnostics,
		userDataPaths,
		editorProjectServiceOwnership,
	});
	yield* registerEditorProjectIpcFx({
		diagnostics,
		trustedRenderer,
		ownership: editorProjectServiceOwnership,
		sourceTransfers,
	});
	yield* registerEditorMcpPreferencesIpcFx({
		trustedRenderer,
		ownership: editorMcpOwnership,
		mcpRequestBridge,
	});
	yield* registerCliIpcFx({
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
					console.error("Serakki could not create a replacement window.", error);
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
