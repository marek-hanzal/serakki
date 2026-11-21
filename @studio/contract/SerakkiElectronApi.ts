import type { ProjectDescriptorSchema } from "~studio/project-authoring/schema/ProjectDescriptorSchema";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import { SerakkiElectronApi as GameElectronApi } from "~electron/contract/SerakkiElectronApi";

/** Studio speaks Game's channel names for the capabilities it shares and adds project authoring. */
export namespace SerakkiElectronApi {
	export const channels = {
		developerModeRead: GameElectronApi.channels.developerModeRead,
		backendClientBind: GameElectronApi.channels.backendClientBind,
		engineConnect: GameElectronApi.channels.engineConnect,
		engineStatus: GameElectronApi.channels.engineStatus,
		engineClose: GameElectronApi.channels.engineClose,
		diagnosticsOpenDirectory: GameElectronApi.channels.diagnosticsOpenDirectory,
		diagnosticsExport: GameElectronApi.channels.diagnosticsExport,
		userDataOpenDirectory: GameElectronApi.channels.userDataOpenDirectory,
		windowModeRead: GameElectronApi.channels.windowModeRead,
		windowModeWrite: GameElectronApi.channels.windowModeWrite,
		windowModeChanged: GameElectronApi.channels.windowModeChanged,
		windowVisible: GameElectronApi.channels.windowVisible,
		simulationPauseRead: GameElectronApi.channels.simulationPauseRead,
		simulationPauseChanged: GameElectronApi.channels.simulationPauseChanged,
		beforeClose: GameElectronApi.channels.beforeClose,
		closeReady: GameElectronApi.channels.closeReady,
		closeFailed: GameElectronApi.channels.closeFailed,
		requestClose: GameElectronApi.channels.requestClose,
		forceClose: GameElectronApi.channels.forceClose,

		clipboardWriteText: "serakki:clipboard:write-text",
		studioProjectImportJsonDirectory: "serakki:studio:project:import-json-directory",
		studioProjectOpenDirectory: "serakki:studio:project:open-directory",
	} as const;

	/** Studio has no Steam overlay, import-file picker, hard reset, system pause or close-ready stage. */
	export interface Api
		extends Pick<
			GameElectronApi.Api,
			"development" | "backend" | "engine" | "diagnostics" | "window"
		> {
		readonly userData: Pick<GameElectronApi.Api["userData"], "openDirectoryFn">;
		readonly lifecycle: Omit<
			GameElectronApi.Api["lifecycle"],
			"onSystemPauseFn" | "onBeforeCloseReadyFn"
		>;
		readonly clipboard: {
			readonly writeTextFn: (text: string) => Promise<void>;
		};
		readonly studio: {
			readonly importJsonDirectoryFn: () => Promise<
				StudioProjectTransport.Result<ProjectDescriptorSchema.Type | null>
			>;
			readonly openProjectDirectoryFn: (
				root: string,
			) => Promise<StudioProjectTransport.Result<void>>;
		};
	}
}

declare global {
	interface Window {
		readonly serakkiStudio: SerakkiElectronApi.Api;
	}
}
