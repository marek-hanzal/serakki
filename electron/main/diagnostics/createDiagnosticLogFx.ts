import { getRotatingFileSink } from "@logtape/file";
import { app, shell } from "electron";
import { Effect } from "effect";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import {
	DiagnosticLogFiles,
	DiagnosticLogMaxBytes,
	DiagnosticLogMaxArchives,
} from "~shared/DiagnosticLogMetadata";
import { DiagnosticLastGameSchema } from "~/application-diagnostics/schema/DiagnosticLastGameSchema";
import { createDiagnosticLogWriterFx } from "~/application-diagnostics/fx/createDiagnosticLogWriterFx";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";

/** Native owns OS paths and rotating file I/O; both hosts use the same record writer. */
export const createDiagnosticLogFx = Effect.fn("createDiagnosticLogFx")(function* (
	directoryPath: string,
	pathRoots: readonly redactDiagnosticPathsFn.Root[] = [],
) {
	yield* Effect.sync(() =>
		mkdirSync(directoryPath, {
			recursive: true,
		}),
	);
	const lastGamePath = join(directoryPath, DiagnosticLogFiles.lastGame);
	const runtimeIdentity = yield* Effect.sync(
		() =>
			`Serakki v${SerakkiAppVersion} · ${app.isPackaged ? "packaged" : "development"} · ${process.platform} ${process.arch}`,
	);
	const writer = yield* createDiagnosticLogWriterFx({
		runtimeIdentity,
		pathRoots,
		createSinkFn: (name, formatter) =>
			getRotatingFileSink(join(directoryPath, name), {
				bufferSize: 0,
				formatter,
				maxFiles: DiagnosticLogMaxArchives,
				maxSize: DiagnosticLogMaxBytes,
			}),
		writeLastGameFn: (contents) => writeFileSync(lastGamePath, contents),
	});
	return {
		directoryPath,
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
		snapshotFx: Effect.tryPromise({
			try: async () => {
				const entries = await readdir(directoryPath, {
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
				return Promise.all(
					names.map(async (name) => ({
						name,
						bytes: Uint8Array.from(await readFile(join(directoryPath, name))),
					})),
				);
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
	} satisfies DiagnosticLog;
});
