import { Effect } from "effect";
import { app } from "electron";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DiagnosticLogFiles } from "~/diagnostics/constant/DiagnosticLogFiles";
import type { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import { createDiagnosticLogWriterFx } from "~/diagnostics/fx/createDiagnosticLogWriterFx";
import { DiagnosticLastGameSchema } from "~/diagnostics/schema/DiagnosticLastGameSchema";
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
	const lastGamePath = join(directoryPath, DiagnosticLogFiles.lastGame);
	const runtimeIdentity = yield* Effect.sync(
		() =>
			`Serakki v${SerakkiAppVersion} · ${app.isPackaged ? "packaged" : "development"} · ${process.platform} ${process.arch}`,
	);
	const writer = yield* createDiagnosticLogWriterFx({
		runtimeIdentity,
		pathRoots,
		writeFileFn: files.writeFileFn,
		writeLastGameFn: (contents) => writeFileSync(lastGamePath, contents),
	});
	return {
		...writer,
		readLastGameFx: Effect.sync(() => {
			try {
				return DiagnosticLastGameSchema.parse(
					JSON.parse(readFileSync(lastGamePath, "utf8")),
				);
			} catch {
				return null;
			}
		}),
		snapshotFx: files.snapshotFx,
		openDirectoryFx: files.openDirectoryFx,
	} satisfies DiagnosticLog;
});
