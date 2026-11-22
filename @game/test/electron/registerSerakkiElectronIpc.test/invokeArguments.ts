import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";

export const invokeArguments = new Map<string, ReadonlyArray<unknown>>([
	[
		SerakkiElectronApi.channels.developerModeRead,
		[],
	],
	[
		SerakkiElectronApi.channels.simulationPauseRead,
		[],
	],
	[
		SerakkiElectronApi.channels.windowModeWrite,
		[
			"fullscreen",
		],
	],
	[
		SerakkiElectronApi.channels.directorySelectImportFile,
		[],
	],
	[
		SerakkiElectronApi.channels.diagnosticsOpenDirectory,
		[],
	],
	[
		SerakkiElectronApi.channels.diagnosticsExport,
		[],
	],
	[
		SerakkiElectronApi.channels.userDataHardReset,
		[],
	],
	[
		SerakkiElectronApi.channels.userDataOpenDirectory,
		[],
	],
]);
