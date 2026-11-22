import { app, dialog } from "electron";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import { readApplicationLaunchFx } from "./readApplicationLaunchFx";
import { electronMainFx } from "./electronMainFx";
import { ElectronMainRuntime } from "./ElectronMainRuntime";
import { Effect, Exit, Scope } from "effect";
import { writeFatalApplicationLogFx } from "./diagnostics/writeFatalApplicationLogFx";
import { createDiagnosticLogFx } from "./diagnostics/createDiagnosticLogFx";
import type { SerakkiUserDataPaths } from "~/data/type/SerakkiUserDataPaths";
import { readDiagnosticPathRootsFx } from "./diagnostics/readDiagnosticPathRootsFx";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";

// Windows needs the hook in the process creating the graphics device.
// macOS has its own transparent Metal child and keeps Chromium's ordinary GPU process.
if (process.argv.includes("--steam") && process.platform === "win32") {
	app.commandLine.appendSwitch("disable-gpu-early-init");
	app.commandLine.appendSwitch("in-process-gpu");
	app.commandLine.appendSwitch("disable-direct-composition");
}

const launchArguments = Effect.runSync(
	readApplicationLaunchFx(process.argv.slice(1), process.cwd()),
);
if (launchArguments.data !== undefined) {
	const chromiumRoot = join(launchArguments.data, "chromium");
	mkdirSync(chromiumRoot, {
		recursive: true,
	});
	app.setPath("userData", chromiumRoot);
}
const controlPort =
	launchArguments.controlPort ??
	(!app.isPackaged && process.env.SERAKKI_DEV_CONTROL === "1" ? 9222 : undefined);
if (controlPort !== undefined) {
	app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
	app.commandLine.appendSwitch("remote-debugging-port", String(controlPort));
}

let userDataPaths: SerakkiUserDataPaths | undefined;
void ElectronMainRuntime.runPromise(
	Effect.gen(function* () {
		const scope = yield* Scope.make();
		yield* electronMainFx(scope, launchArguments.data, (paths) => {
			userDataPaths = paths;
		}).pipe(Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))));
	}),
).catch(async (error) => {
	try {
		if (userDataPaths === undefined) throw error;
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
				openLogFx: createDiagnosticLogFx(userDataPaths.diagnostics, pathRoots),
				error,
				pathRoots,
			}),
		);
	} catch {
		console.error("Serakki could not record the fatal application error.");
	}
	dialog.showErrorBox(
		"Serakki could not start",
		error instanceof Error ? error.message : "Application startup failed.",
	);
	app.quit();
});
