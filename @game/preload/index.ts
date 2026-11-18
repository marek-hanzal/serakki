import { contextBridge, ipcRenderer } from "electron";
import { SerakkiElectronApi } from "../contract/SerakkiElectronApi";

const beforeCloseListeners = new Set<() => Promise<void>>();
const beforeCloseReadyListeners = new Set<() => Promise<void>>();
const systemPauseListeners = new Set<() => void>();
const simulationPauseListeners = new Set<
	(state: SerakkiElectronApi.SimulationPauseState) => void
>();
const windowModeListeners = new Set<
	Parameters<SerakkiElectronApi.Api["window"]["onModeChangedFn"]>[0]
>();
let closing = false;
let requestedClose:
	| {
			readonly promise: Promise<void>;
			readonly resolveFn: () => void;
			readonly rejectFn: (error: unknown) => void;
	  }
	| undefined;
let visibleAtMs: number | undefined;
let resolveVisibleFn!: (visibleAtMs: number) => void;
const visiblePromise = new Promise<number>((resolveFn) => {
	resolveVisibleFn = resolveFn;
});

ipcRenderer.on(SerakkiElectronApi.channels.windowVisible, () => {
	if (visibleAtMs !== undefined) return;
	visibleAtMs = performance.now();
	resolveVisibleFn(visibleAtMs);
});

ipcRenderer.on(SerakkiElectronApi.channels.simulationPauseChanged, (_event, state) => {
	for (const listenerFn of Array.from(simulationPauseListeners)) listenerFn(state);
});

ipcRenderer.on(SerakkiElectronApi.channels.systemPaused, () => {
	for (const listenerFn of Array.from(systemPauseListeners)) listenerFn();
});

ipcRenderer.on(SerakkiElectronApi.channels.windowModeChanged, (_event, mode) => {
	for (const listenerFn of Array.from(windowModeListeners)) listenerFn(mode);
});

ipcRenderer.on(SerakkiElectronApi.channels.engineStatus, (_event, status: unknown) => {
	window.postMessage(
		{
			channel: SerakkiElectronApi.channels.engineStatus,
			status,
		},
		window.location.origin,
	);
});

ipcRenderer.on(SerakkiElectronApi.channels.beforeClose, async () => {
	if (closing) return;
	closing = true;
	try {
		await Promise.all(Array.from(beforeCloseListeners, (listenerFn) => listenerFn()));
		await Promise.all(Array.from(beforeCloseReadyListeners, (listenerFn) => listenerFn()));
		requestedClose?.resolveFn();
		requestedClose = undefined;
		ipcRenderer.send(SerakkiElectronApi.channels.closeReady);
	} catch (error) {
		closing = false;
		ipcRenderer.send(SerakkiElectronApi.channels.closeFailed, String(error));
		requestedClose?.rejectFn(error);
		requestedClose = undefined;
	}
});

window.addEventListener("message", (event: MessageEvent<unknown>) => {
	if (event.source !== window || event.origin !== window.location.origin) return;
	const performanceConnect =
		event.data === SerakkiElectronApi.channels.enginePerformanceConnect &&
		event.ports.length === 1;
	if (performanceConnect)
		ipcRenderer.postMessage(event.data, null, [
			...event.ports,
		]);
	if (
		typeof event.data === "object" &&
		event.data !== null &&
		"channel" in event.data &&
		event.data.channel === SerakkiElectronApi.channels.engineConnect &&
		"connectionId" in event.data &&
		typeof event.data.connectionId === "string" &&
		event.ports.length === 1
	)
		ipcRenderer.postMessage(
			SerakkiElectronApi.channels.engineConnect,
			{
				connectionId: event.data.connectionId,
			},
			[
				...event.ports,
			],
		);
});

const api: SerakkiElectronApi.Api = {
	development: {
		readFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.developerModeRead),
	},
	overlay: {
		readFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.overlayRead),
		openFn: (destination) =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.overlayOpen, destination),
	},
	platform: {
		readFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.platformRead),
	},
	backend: {
		bindClientFn: (clientId) =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.backendClientBind, clientId),
	},
	engine: {
		closeFn: (connectionId) =>
			ipcRenderer.send(SerakkiElectronApi.channels.engineClose, connectionId),
	},
	clipboard: {
		writeTextFn: (text) =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.clipboardWriteText, text),
	},
	cli: {
		statusFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.cliStatus),
		installFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.cliInstall),
		replaceFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.cliReplace),
		uninstallFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.cliUninstall),
		completion: {
			statusFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.cliCompletionStatus),
			installFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.cliCompletionInstall),
			replaceFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.cliCompletionReplace),
			uninstallFn: () =>
				ipcRenderer.invoke(SerakkiElectronApi.channels.cliCompletionUninstall),
		},
	},
	studio: {
		importJsonDirectoryFn: () =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.studioProjectImportJsonDirectory),
		openProjectDirectoryFn: (root) =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.studioProjectOpenDirectory, root),
	},
	directory: {
		selectImportFileFn: () =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.directorySelectImportFile),
	},
	diagnostics: {
		openDirectoryFn: () =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.diagnosticsOpenDirectory),
		exportFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.diagnosticsExport),
	},
	userData: {
		hardResetFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.userDataHardReset),
		openDirectoryFn: () =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.userDataOpenDirectory),
	},
	window: {
		readModeFn: () => ipcRenderer.invoke(SerakkiElectronApi.channels.windowModeRead),
		writeModeFn: (mode) =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.windowModeWrite, mode),
		onModeChangedFn: (listenerFn) => {
			windowModeListeners.add(listenerFn);
			return () => windowModeListeners.delete(listenerFn);
		},
	},
	lifecycle: {
		readSimulationPauseFn: () =>
			ipcRenderer.invoke(SerakkiElectronApi.channels.simulationPauseRead),
		onSimulationPauseFn: (listenerFn) => {
			simulationPauseListeners.add(listenerFn);
			return () => simulationPauseListeners.delete(listenerFn);
		},
		onSystemPauseFn: (listenerFn) => {
			systemPauseListeners.add(listenerFn);
			return () => systemPauseListeners.delete(listenerFn);
		},
		waitUntilVisibleFn: () => visiblePromise,
		onBeforeCloseFn: (listenerFn) => {
			beforeCloseListeners.add(listenerFn);
			return () => beforeCloseListeners.delete(listenerFn);
		},
		onBeforeCloseReadyFn: (listenerFn) => {
			beforeCloseReadyListeners.add(listenerFn);
			return () => beforeCloseReadyListeners.delete(listenerFn);
		},
		requestCloseFn: () => {
			if (requestedClose !== undefined) return requestedClose.promise;
			let resolveRequestFn: () => void = () => undefined;
			let rejectRequestFn: (error: unknown) => void = () => undefined;
			const promise = new Promise<void>((resolveFn, rejectFn) => {
				resolveRequestFn = resolveFn;
				rejectRequestFn = rejectFn;
			});
			requestedClose = {
				promise,
				resolveFn: resolveRequestFn,
				rejectFn: rejectRequestFn,
			};
			ipcRenderer.send(SerakkiElectronApi.channels.requestClose);
			return promise;
		},
		forceCloseFn: () => ipcRenderer.send(SerakkiElectronApi.channels.forceClose),
	},
};

contextBridge.exposeInMainWorld("serakki", api);
