import { Clock, Effect } from "effect";
import { app, shell } from "electron";
import {
	appendFileSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { isMatching } from "ts-pattern";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";
import { DiagnosticLogMaxArchives } from "~/application-diagnostics/constant/DiagnosticLogMaxArchives";
import { DiagnosticLogMaxBytes } from "~/application-diagnostics/constant/DiagnosticLogMaxBytes";
import { formatApplicationLogRecordFn } from "~/application-diagnostics/fn/formatApplicationLogRecordFn";
import type { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";
import { createDiagnosticLogWriterFx } from "~/application-diagnostics/fx/createDiagnosticLogWriterFx";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { StudioDiagnosticLog } from "~studio/application-diagnostics/service/StudioDiagnosticLog";

/** Native owns synchronous file writes and rotation; diagnostic encoding stays in its domain. */
export const createDiagnosticLogFx = Effect.fn("createDiagnosticLogFx")(function* (
	directoryPath: string,
	pathRoots: readonly redactDiagnosticPathsFn.Root[] = [],
) {
	yield* Effect.sync(() =>
		mkdirSync(directoryPath, {
			recursive: true,
		}),
	);
	const clock = yield* Clock.Clock;
	let closed = false;
	const mcpFile = "studio-mcp.md";
	const runtimeIdentity = yield* Effect.sync(
		() =>
			`Serakki Studio v${SerakkiAppVersion} · ${app.isPackaged ? "packaged" : "development"} · ${process.platform} ${process.arch}`,
	);
	const files = yield* Effect.try(
		() =>
			new Map<string, string>(
				[
					DiagnosticLogFiles.application,
					DiagnosticLogFiles.localApplication,
					mcpFile,
					DiagnosticLogFiles.session,
				].map((name) => {
					const path = join(directoryPath, name);
					writeFileSync(path, "", {
						flag: "a",
					});
					return [
						name,
						path,
					] as const;
				}),
			),
	);
	const writeFileFn = (name: string, contents: string) => {
		const path = files.get(name);
		if (path === undefined) throw new Error("Unknown diagnostic log file.");
		const bytes = Buffer.from(contents);
		const size =
			statSync(path, {
				throwIfNoEntry: false,
			})?.size ?? 0;
		if (size > 0 && size + bytes.length > DiagnosticLogMaxBytes) {
			for (let index = DiagnosticLogMaxArchives - 1; index > 0; index -= 1) {
				try {
					renameSync(`${path}.${index}`, `${path}.${index + 1}`);
				} catch (cause) {
					if (
						!isMatching(
							{
								code: "ENOENT",
							},
							cause,
						)
					)
						throw cause;
				}
			}
			renameSync(path, `${path}.1`);
		}
		// Each append owns and closes its descriptor; flushing keeps snapshots immediately durable.
		appendFileSync(path, bytes, {
			flush: true,
		});
	};
	const writer = yield* createDiagnosticLogWriterFx({
		runtimeIdentity,
		pathRoots,
		writeFileFn,
	});
	return {
		...writer,
		writeMcpFx: (record) =>
			Effect.try(() => {
				if (closed) return;
				writeFileFn(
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
		snapshotFx: Effect.try({
			try: () => {
				// The process writer rotates synchronously; freeze names and bytes in the same turn.
				const entries = readdirSync(directoryPath, {
					withFileTypes: true,
				});
				const names = entries
					.filter(
						(entry) =>
							entry.isFile() &&
							/^(?:support\.md|support\.jsonl)(?:\.\d+)?$/u.test(entry.name),
					)
					.map((entry) => entry.name)
					.sort();
				return names.map((name) => ({
					name,
					bytes: Uint8Array.from(readFileSync(join(directoryPath, name))),
				}));
			},
			catch: (cause) => cause,
		}),
		openDirectoryFx: Effect.tryPromise({
			try: async () => {
				const error = await shell.openPath(directoryPath);
				if (error !== "") throw new Error(error);
			},
			catch: (cause) => cause,
		}),
	} satisfies StudioDiagnosticLog;
});
