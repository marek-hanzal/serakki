import { app, shell } from "electron";
import { Effect } from "effect";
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
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";
import { DiagnosticLogMaxBytes } from "~/application-diagnostics/constant/DiagnosticLogMaxBytes";
import { DiagnosticLogMaxArchives } from "~/application-diagnostics/constant/DiagnosticLogMaxArchives";
import { DiagnosticLastGameSchema } from "~/application-diagnostics/schema/DiagnosticLastGameSchema";
import { createDiagnosticLogWriterFx } from "~/application-diagnostics/fx/createDiagnosticLogWriterFx";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { redactDiagnosticPathsFn } from "~/application-diagnostics/fn/redactDiagnosticPathsFn";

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
	const lastGamePath = join(directoryPath, DiagnosticLogFiles.lastGame);
	const runtimeIdentity = yield* Effect.sync(
		() =>
			`Serakki v${SerakkiAppVersion} · ${app.isPackaged ? "packaged" : "development"} · ${process.platform} ${process.arch}`,
	);
	const files = yield* Effect.try(
		() =>
			new Map<string, string>(
				[
					DiagnosticLogFiles.application,
					DiagnosticLogFiles.localApplication,
					DiagnosticLogFiles.studioMcp,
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
	const writer = yield* createDiagnosticLogWriterFx({
		runtimeIdentity,
		pathRoots,
		writeFileFn: (name, contents) => {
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
		},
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
	} satisfies DiagnosticLog;
});
