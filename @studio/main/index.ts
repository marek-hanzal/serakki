import { app, dialog } from "electron";
import { join } from "node:path";
import { userInfo } from "node:os";
import { mkdirSync } from "node:fs";
import { readStudioLaunchFx } from "./readStudioLaunchFx";
import { electronMainFx } from "./electronMainFx";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";
import { Effect, Exit, Scope } from "effect";
import { writeFatalApplicationLogFx } from "~electron/main/diagnostics/writeFatalApplicationLogFx";
import { createStudioDiagnosticLogFx } from "./diagnostics/createStudioDiagnosticLogFx";
import type { StudioUserDataPaths } from "~studio/data/type/StudioUserDataPaths";
import { createStudioUserDataPathsFn } from "~studio/data/fn/createStudioUserDataPathsFn";
import { readDiagnosticPathRootsFx } from "~electron/main/diagnostics/readDiagnosticPathRootsFx";
import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";

const launchArguments = Effect.runSync(readStudioLaunchFx(process.argv.slice(1), process.cwd()));
const selectedDataPaths = createStudioUserDataPathsFn(
	launchArguments.data ?? join(userInfo().homedir, ".serakki-studio"),
);
{
	const chromiumRoot = join(selectedDataPaths.root, "chromium");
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

let userDataPaths: StudioUserDataPaths | undefined;
void ElectronMainRuntime.runPromise(
	Effect.gen(function* () {
		const scope = yield* Scope.make();
		yield* electronMainFx(
			scope,
			selectedDataPaths,
			(paths) => {
				userDataPaths = paths;
			},
			{
				...launchArguments,
				controlPort,
			},
		).pipe(Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))));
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
				openLogFx: createStudioDiagnosticLogFx(userDataPaths.diagnostics, pathRoots),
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
