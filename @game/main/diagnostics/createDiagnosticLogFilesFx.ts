import { Effect } from "effect";
import { shell } from "electron";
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
import { DiagnosticLogMaxArchives } from "~/diagnostics/constant/DiagnosticLogMaxArchives";
import { DiagnosticLogMaxBytes } from "~/diagnostics/constant/DiagnosticLogMaxBytes";
import type { DiagnosticLog } from "~/diagnostics/service/DiagnosticLog";

/**
 * Native synchronous append-and-rotate store over one diagnostics directory. Each app's log
 * declares its file names; the support snapshot carries only the support files.
 */
export const createDiagnosticLogFilesFx = Effect.fn("createDiagnosticLogFilesFx")(function* (
	directoryPath: string,
	names: readonly string[],
) {
	yield* Effect.sync(() =>
		mkdirSync(directoryPath, {
			recursive: true,
		}),
	);
	const files = yield* Effect.try(
		() =>
			new Map<string, string>(
				names.map((name) => {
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
	return {
		writeFileFn: (name: string, contents: string) => {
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
		snapshotFx: Effect.try({
			try: (): readonly DiagnosticLog.File[] => {
				// The process writer rotates synchronously; freeze names and bytes in the same turn.
				const entries = readdirSync(directoryPath, {
					withFileTypes: true,
				});
				const supportNames = entries
					.filter(
						(entry) =>
							entry.isFile() &&
							/^(?:support\.md|support\.jsonl)(?:\.\d+)?$/u.test(entry.name),
					)
					.map((entry) => entry.name)
					.sort();
				return supportNames.map((name) => ({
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
	};
});
