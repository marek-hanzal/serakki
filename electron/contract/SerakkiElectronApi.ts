import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import type { InstallationStatus } from "./cli/InstallationStatus";
import type { CompletionStatus } from "./cli/CompletionStatus";
import type { readPreferredLanguagesFn } from "./localization/readPreferredLanguagesFn";
import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { EditorSourceExportSchema } from "~/project-authoring/schema/EditorSourceExportSchema";
import type { WindowModeSchema } from "./window/WindowModeSchema";

export namespace SerakkiElectronApi {
	export const channels = {
		backendClientBind: "serakki:backend:client:bind",
		directorySelectImportFile: "serakki:directory:select-import-file",
		clipboardWriteText: "serakki:clipboard:write-text",
		cliStatus: "serakki:cli:status",
		cliInstall: "serakki:cli:install",
		cliReplace: "serakki:cli:replace",
		cliUninstall: "serakki:cli:uninstall",
		cliCompletionStatus: "serakki:cli:completion:status",
		cliCompletionInstall: "serakki:cli:completion:install",
		cliCompletionReplace: "serakki:cli:completion:replace",
		cliCompletionUninstall: "serakki:cli:completion:uninstall",
		localizationPreferredLanguagesRead: "serakki:localization:preferred-languages:read",
		editorProjectBuildSave: "serakki:editor:project:build:save",
		editorProjectExportJsonDirectory: "serakki:editor:project:export-json-directory",
		editorProjectImportJsonDirectory: "serakki:editor:project:import-json-directory",
		editorProjectOpenDirectory: "serakki:editor:project:open-directory",
		diagnosticsOpenDirectory: "serakki:diagnostics:open-directory",
		diagnosticsExport: "serakki:diagnostics:export",
		userDataOpenDirectory: "serakki:user-data:open-directory",
		userDataHardReset: "serakki:user-data:hard-reset",
		windowModeRead: "serakki:window:mode:read",
		windowModeWrite: "serakki:window:mode:write",
		windowModeChanged: "serakki:window:mode:changed",
		windowVisible: "serakki:lifecycle:window-visible",
		tickTimeRead: "serakki:lifecycle:tick-time:read",
		systemPaused: "serakki:lifecycle:system-paused",
		beforeClose: "serakki:lifecycle:before-close",
		closeReady: "serakki:lifecycle:close-ready",
		closeFailed: "serakki:lifecycle:close-failed",
		requestClose: "serakki:lifecycle:request-close",
		forceClose: "serakki:lifecycle:force-close",
	} as const;

	export interface Api {
		readonly backend: {
			readonly bindClientFn: (clientId: string) => Promise<void>;
		};
		readonly clipboard: {
			readonly writeTextFn: (text: string) => Promise<void>;
		};
		readonly cli: {
			readonly statusFn: () => Promise<InstallationStatus>;
			readonly installFn: () => Promise<InstallationStatus>;
			readonly replaceFn: () => Promise<InstallationStatus>;
			readonly uninstallFn: () => Promise<InstallationStatus>;
			readonly completion: {
				readonly statusFn: () => Promise<CompletionStatus>;
				readonly installFn: () => Promise<CompletionStatus>;
				readonly replaceFn: () => Promise<CompletionStatus>;
				readonly uninstallFn: () => Promise<CompletionStatus>;
			};
		};
		readonly editor: {
			readonly saveProjectBuildFn: (
				request: EditorProjectTransport.ReadBuildRequest,
			) => Promise<EditorProjectTransport.Result<boolean>>;
			readonly exportJsonDirectoryFn: (
				projectId: string,
			) => Promise<EditorProjectTransport.Result<EditorSourceExportSchema.Type | null>>;
			readonly importJsonDirectoryFn: () => Promise<
				EditorProjectTransport.Result<ProjectDescriptorSchema.Type | null>
			>;
			readonly openProjectDirectoryFn: (
				root: string,
			) => Promise<EditorProjectTransport.Result<void>>;
		};
		readonly directory: {
			readonly selectImportFileFn: () => Promise<string | null>;
		};
		readonly diagnostics: {
			readonly openDirectoryFn: () => Promise<void>;
			readonly exportFn: () => Promise<boolean>;
		};
		readonly localization: {
			readonly readPreferredLanguagesFn: readPreferredLanguagesFn;
		};
		readonly userData: {
			readonly hardResetFn: () => Promise<void>;
			readonly openDirectoryFn: () => Promise<void>;
		};
		readonly window: {
			readonly readModeFn: () => Promise<WindowModeSchema.Type>;
			readonly writeModeFn: (mode: WindowModeSchema.Type) => Promise<void>;
			readonly onModeChangedFn: (
				listenerFn: (mode: WindowModeSchema.Type) => void,
			) => () => void;
		};
		readonly lifecycle: {
			/** Unlocked awake milliseconds for simulation only; never a persisted timestamp. */
			readonly readTickTimeFn: () => Promise<number>;
			readonly onSystemPauseFn: (listenerFn: () => void) => () => void;
			readonly waitUntilVisibleFn: () => Promise<number>;
			readonly onBeforeCloseFn: (listenerFn: () => Promise<void>) => () => void;
			readonly onBeforeCloseReadyFn: (listenerFn: () => Promise<void>) => () => void;
			readonly onCloseFailedFn: (listenerFn: (error: unknown) => void) => () => void;
			readonly requestCloseFn: () => Promise<void>;
			readonly forceCloseFn: () => void;
		};
	}
}

declare global {
	interface Window {
		readonly serakki: SerakkiElectronApi.Api;
	}
}
