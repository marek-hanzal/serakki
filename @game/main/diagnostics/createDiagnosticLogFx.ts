import { Effect } from "effect";
import { app } from "electron";
import { DiagnosticLogFiles } from "~/diagnostics/constant/DiagnosticLogFiles";
import type { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import { createDiagnosticLogWriterFx } from "~/diagnostics/fx/createDiagnosticLogWriterFx";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import { createDiagnosticLogFilesFx } from "./createDiagnosticLogFilesFx";

/** Native owns synchronous file writes and rotation; diagnostic encoding stays in its domain. */
export const createDiagnosticLogFx = Effect.fn("createDiagnosticLogFx")(function* (
	directoryPath: string,
	pathRoots: readonly redactDiagnosticPathsFn.Root[] = [],
) {
	const files = yield* createDiagnosticLogFilesFx(directoryPath, [
		DiagnosticLogFiles.application,
		DiagnosticLogFiles.localApplication,
		DiagnosticLogFiles.session,
	]);
	const runtimeIdentity = yield* Effect.sync(
		() =>
			`Serakki v${SerakkiAppVersion} · ${app.isPackaged ? "packaged" : "development"} · ${process.platform} ${process.arch}`,
	);
	const writer = yield* createDiagnosticLogWriterFx({
		runtimeIdentity,
		pathRoots,
		writeFileFn: files.writeFileFn,
	});
	return {
		...writer,
		snapshotFx: files.snapshotFx,
		openDirectoryFx: files.openDirectoryFx,
	} satisfies DiagnosticLog;
});
