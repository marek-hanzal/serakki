import { contextBridge, ipcRenderer } from "electron";
import { api as gameApi } from "~electron/preload/api";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";

const api: SerakkiElectronApi.Api = {
	development: gameApi.development,
	backend: gameApi.backend,
	engine: gameApi.engine,
	diagnostics: gameApi.diagnostics,
	window: gameApi.window,
	userData: {
		openDirectoryFn: gameApi.userData.openDirectoryFn,
	},
	lifecycle: {
		readSimulationPauseFn: gameApi.lifecycle.readSimulationPauseFn,
		onSimulationPauseFn: gameApi.lifecycle.onSimulationPauseFn,
		waitUntilVisibleFn: gameApi.lifecycle.waitUntilVisibleFn,
		onBeforeCloseFn: gameApi.lifecycle.onBeforeCloseFn,
		requestCloseFn: gameApi.lifecycle.requestCloseFn,
		forceCloseFn: gameApi.lifecycle.forceCloseFn,
	},
	clipboard: {
		writeTextFn: (text) =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.clipboardWriteText, text),
	},
	studio: {
		importJsonDirectoryFn: () =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.studioProjectImportJsonDirectory),
		openProjectDirectoryFn: (root) =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.studioProjectOpenDirectory, root),
	},
};

contextBridge.exposeInMainWorld("serakkiStudio", api);
