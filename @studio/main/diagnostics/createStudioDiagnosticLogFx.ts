import { Clock, Effect } from "effect";
import { app } from "electron";
import { DiagnosticLogFiles } from "~/diagnostics/constant/DiagnosticLogFiles";
import { formatApplicationLogRecordFn } from "~/diagnostics/fn/formatApplicationLogRecordFn";
import type { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import { createDiagnosticLogWriterFx } from "~/diagnostics/fx/createDiagnosticLogWriterFx";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import { createDiagnosticLogFilesFx } from "~electron/main/diagnostics/createDiagnosticLogFilesFx";
import type { StudioDiagnosticLog } from "~studio/diagnostics/service/StudioDiagnosticLog";

/** Local-only MCP evidence; the support snapshot never includes it. */
const mcpFile = "studio-mcp.md";

/** Studio's log over Game's native diagnostic files: no last-game tracking, plus local MCP evidence. */
export const createStudioDiagnosticLogFx = Effect.fn("createStudioDiagnosticLogFx")(function* (
	directoryPath: string,
	pathRoots: readonly redactDiagnosticPathsFn.Root[] = [],
) {
	const files = yield* createDiagnosticLogFilesFx(directoryPath, [
		DiagnosticLogFiles.application,
		DiagnosticLogFiles.localApplication,
		mcpFile,
		DiagnosticLogFiles.session,
	]);
	const clock = yield* Clock.Clock;
	let closed = false;
	const runtimeIdentity = yield* Effect.sync(
		() =>
			`Serakki Studio v${SerakkiAppVersion} · ${app.isPackaged ? "packaged" : "development"} · ${process.platform} ${process.arch}`,
	);
	const writer = yield* createDiagnosticLogWriterFx({
		runtimeIdentity,
		pathRoots,
		writeFileFn: files.writeFileFn,
	});
	return {
		...writer,
		writeMcpFx: (record) =>
			Effect.try(() => {
				if (closed) return;
				files.writeFileFn(
					mcpFile,
					formatApplicationLogRecordFn(
						{
							...record,
							level: record.level === "info" ? "info" : "warning",
							body: record.body.slice(0, 64 * 1024),
						},
						clock.currentTimeMillisUnsafe(),
						runtimeIdentity,
						true,
						pathRoots,
					),
				);
			}),
		closeFx: Effect.sync(() => {
			closed = true;
		}).pipe(Effect.andThen(writer.closeFx)),
		snapshotFx: files.snapshotFx,
		openDirectoryFx: files.openDirectoryFx,
	} satisfies StudioDiagnosticLog;
});
