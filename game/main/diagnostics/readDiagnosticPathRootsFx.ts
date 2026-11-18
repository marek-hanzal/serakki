import { app } from "electron";
import { resolve } from "node:path";
import { Effect } from "effect";
import type { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";

/** The installation contains both Electron executables and resources; data uses the canonical selected root. */
export const readDiagnosticPathRootsFx = (dataRoot: string) =>
	Effect.sync((): readonly redactDiagnosticPathsFn.Root[] => [
		{
			path: app.isPackaged
				? resolve(process.resourcesPath, process.platform === "darwin" ? "../.." : "..")
				: app.getAppPath(),
			placeholder: "<app-root>",
		},
		{
			path: dataRoot,
			placeholder: "<data-root>",
		},
	]);
