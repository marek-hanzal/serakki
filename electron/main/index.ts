import { app } from "electron";
import { electronMainFx } from "./electronMainFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import { writeFatalApplicationLogFx } from "./diagnostics/writeFatalApplicationLogFx";
import { resolveSerakkiUserDataPathsFx } from "~/application-data/fx/resolveSerakkiUserDataPathsFx";
import { readDiagnosticPathRootsFx } from "./diagnostics/readDiagnosticPathRootsFx";
import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";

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
