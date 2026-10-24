import { app } from "electron";
import { electronMainFx } from "./electronMainFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import { writeFatalApplicationLogFx } from "./diagnostics/writeFatalApplicationLogFx";
import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";
import { readDiagnosticPathRootsFx } from "./diagnostics/readDiagnosticPathRootsFx";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";

// Windows/Linux need the hook in the process creating the graphics device.
// macOS has its own transparent Metal child and keeps Chromium's ordinary GPU process.
if (process.argv.includes("--steam") && process.platform !== "darwin") {
	app.commandLine.appendSwitch("disable-gpu-early-init");
	app.commandLine.appendSwitch("in-process-gpu");
	if (process.platform === "win32") app.commandLine.appendSwitch("disable-direct-composition");
}

if (!app.isPackaged && process.env.SERAKKI_DEV_CONTROL === "1") {
	app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
	app.commandLine.appendSwitch("remote-debugging-port", "9222");
}

void ElectronMainRuntime.runPromise(electronMainFx()).catch(async (error) => {
	try {
		const userDataPaths = await ElectronMainRuntime.runPromise(resolveSerakkiUserDataPathsFx);
		const pathRoots = await ElectronMainRuntime.runPromise(
			readDiagnosticPathRootsFx(userDataPaths.root),
		);
		console.error(
			"Serakki Electron main failed.",
			formatApplicationDiagnosticTextFn({
				value: error,
				pathRoots,
			}),
		);
		await ElectronMainRuntime.runPromise(
			writeFatalApplicationLogFx({
				directoryPath: userDataPaths.diagnostics,
				error,
				pathRoots,
			}),
		);
	} catch {
		console.error("Serakki could not record the fatal application error.");
	}
	app.quit();
});
