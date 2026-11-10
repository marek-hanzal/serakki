import type { PlatformOverlaySchema } from "~/platform-overlay/schema/PlatformOverlaySchema";
import type { PlatformOverlayDestinationSchema } from "~/platform-overlay/schema/PlatformOverlayDestinationSchema";
import type { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import type { InstallationStatus } from "./cli/InstallationStatus";
import type { CompletionStatus } from "./cli/CompletionStatus";
import type { StudioProjectTransport } from "~/project-authoring/type/StudioProjectTransport";
import type { WindowModeSchema } from "./window/WindowModeSchema";
import type { PlatformIdentitySchema } from "~/platform-identity/schema/PlatformIdentitySchema";

export namespace SerakkiElectronApi {
	export const rustShadowArgument = "--serakki-rust-shadow";
	export const channels = {
		developerModeRead: "serakki:development:read",
		platformRead: "serakki:platform:read",
		overlayRead: "serakki:overlay:read",
		overlayOpen: "serakki:overlay:open",
		backendClientBind: "serakki:backend:client:bind",
		rustShadowConnect: "serakki:rust-shadow:connect",
		enginePerformanceConnect: "serakki:engine-performance:connect",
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
		studioProjectImportJsonDirectory: "serakki:studio:project:import-json-directory",
		studioProjectOpenDirectory: "serakki:studio:project:open-directory",
		diagnosticsOpenDirectory: "serakki:diagnostics:open-directory",
		diagnosticsExport: "serakki:diagnostics:export",
		userDataOpenDirectory: "serakki:user-data:open-directory",
		userDataHardReset: "serakki:user-data:hard-reset",
		windowModeRead: "serakki:window:mode:read",
		windowModeWrite: "serakki:window:mode:write",
		windowModeChanged: "serakki:window:mode:changed",
		windowVisible: "serakki:lifecycle:window-visible",
		simulationPauseRead: "serakki:lifecycle:simulation-pause:read",
		simulationPauseChanged: "serakki:lifecycle:simulation-pause:changed",
		systemPaused: "serakki:lifecycle:system-paused",
		beforeClose: "serakki:lifecycle:before-close",
		closeReady: "serakki:lifecycle:close-ready",
		closeFailed: "serakki:lifecycle:close-failed",
		requestClose: "serakki:lifecycle:request-close",
		forceClose: "serakki:lifecycle:force-close",
	} as const;

	/** Revision prevents an initial read from overwriting a newer pause/resume event. */
	export interface SimulationPauseState {
		readonly revision: number;
		readonly paused: boolean;
	}

	export interface Api {
		readonly development: {
			readonly readFn: () => Promise<boolean>;
		};
		readonly overlay: {
			readonly readFn: () => Promise<PlatformOverlaySchema.Type>;
			readonly openFn: (destination: PlatformOverlayDestinationSchema.Type) => Promise<void>;
		};
		readonly platform: {
			readonly readFn: () => Promise<PlatformIdentitySchema.Type>;
		};
		readonly rustShadowAvailable: boolean;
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
		readonly studio: {
			readonly importJsonDirectoryFn: () => Promise<
				StudioProjectTransport.Result<ProjectDescriptorSchema.Type | null>
			>;
			readonly openProjectDirectoryFn: (
				root: string,
			) => Promise<StudioProjectTransport.Result<void>>;
		};
		readonly directory: {
			readonly selectImportFileFn: () => Promise<string | null>;
		};
		readonly diagnostics: {
			readonly openDirectoryFn: () => Promise<void>;
			readonly exportFn: () => Promise<boolean>;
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
			readonly readSimulationPauseFn: () => Promise<SimulationPauseState>;
			readonly onSimulationPauseFn: (
				listenerFn: (state: SimulationPauseState) => void,
			) => () => void;
			readonly onSystemPauseFn: (listenerFn: () => void) => () => void;
			readonly waitUntilVisibleFn: () => Promise<number>;
			readonly onBeforeCloseFn: (listenerFn: () => Promise<void>) => () => void;
			readonly onBeforeCloseReadyFn: (listenerFn: () => Promise<void>) => () => void;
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
