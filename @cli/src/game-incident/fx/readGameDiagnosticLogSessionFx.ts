import { Effect, FileSystem, Option } from "effect";
import { join } from "node:path";
import { parseGameDiagnosticLogLineFn } from "~cli/game-incident/fn/parseGameDiagnosticLogLineFn";
import { readGameDiagnosticSessionFn } from "~cli/game-incident/fn/readGameDiagnosticSessionFn";
import { type GameDiagnosticLogRecord } from "~cli/game-incident/type/GameDiagnosticLogRecord";
import { type GameDiagnosticSourceIssue } from "~/game-incident/type/GameDiagnosticSourceIssue";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";
import { DiagnosticLogMaxArchives } from "~/application-diagnostics/constant/DiagnosticLogMaxArchives";
const readDiagnosticLogPathsFx = Effect.fn("readDiagnosticLogPathsFx")(function* (input: string) {
	const fileSystem = yield* FileSystem.FileSystem;
	const info = yield* fileSystem
		.stat(input)
		.pipe(Effect.mapError(() => new Error("Could not inspect the diagnostic input.")));
	if (info.type === "File")
		return [
			input,
		];
	if (info.type !== "Directory") {
		return yield* Effect.fail(new Error("Diagnostic input is not a file or directory."));
	}
	const filenames = new Set(
		yield* fileSystem
			.readDirectory(input)
			.pipe(
				Effect.mapError(() => new Error("Could not list the diagnostic input directory.")),
			),
	);
	// Copying or republishing an archive changes its mtime; rotation numbers own chronology.
	const paths = Array.from(
		{
			length: DiagnosticLogMaxArchives + 1,
		},
		(_, index) => {
			const archive = DiagnosticLogMaxArchives - index;
			return archive === 0
				? DiagnosticLogFiles.session
				: `${DiagnosticLogFiles.session}.${archive}`;
		},
	)
		.filter((filename) => filenames.has(filename))
		.map((filename) => join(input, filename));
	if (paths.length === 0) {
		return yield* Effect.fail(
			new Error("No diagnostic JSONL files were found in the diagnostic input."),
		);
	}
	return paths;
});

const isSameDiagnosticFileFn = (before: FileSystem.File.Info, after: FileSystem.File.Info) =>
	before.type === after.type &&
	before.dev === after.dev &&
	Option.getOrUndefined(before.ino) === Option.getOrUndefined(after.ino) &&
	before.size === after.size &&
	Option.getOrUndefined(before.mtime)?.getTime() ===
		Option.getOrUndefined(after.mtime)?.getTime();

/** Reads one stable observed set of rotating JSONL into a failed diagnostic session. */
export const readGameDiagnosticLogSessionFx = Effect.fn("readGameDiagnosticLogSessionFx")(
	function* ({
		input,
		requestedSessionId,
	}: {
		readonly input: string;
		readonly requestedSessionId: string | undefined;
	}) {
		const fileSystem = yield* FileSystem.FileSystem;
		const paths = yield* readDiagnosticLogPathsFx(input);
		const readFileInfoFx = (path: string, fileIndex: number) =>
			fileSystem.stat(path).pipe(
				Effect.mapError(
					(cause) =>
						new Error(`Could not inspect diagnostic input file ${fileIndex + 1}.`, {
							cause,
						}),
				),
			);
		const before = yield* Effect.forEach(paths, readFileInfoFx);
		const contents = yield* Effect.forEach(paths, (path, fileIndex) =>
			fileSystem
				.readFileString(path)
				.pipe(
					Effect.mapError(
						() => new Error(`Could not read diagnostic input file ${fileIndex + 1}.`),
					),
				),
		);
		// CLI and the live writer are separate processes; reused names cannot admit a mixed history.
		const changedInputFx = Effect.fail(
			new Error(
				"Diagnostic logs changed while being read. Run the command again or use an exported snapshot.",
			),
		);
		const afterPaths = yield* readDiagnosticLogPathsFx(input);
		if (
			paths.length !== afterPaths.length ||
			paths.some((path, index) => path !== afterPaths[index])
		)
			return yield* changedInputFx;
		const after = yield* Effect.forEach(paths, readFileInfoFx);
		if (
			before.some((info, index) => {
				const next = after[index];
				return next === undefined || !isSameDiagnosticFileFn(info, next);
			})
		)
			return yield* changedInputFx;

		const records: GameDiagnosticLogRecord[] = [];
		const issues: GameDiagnosticSourceIssue[] = [];
		for (const [fileIndex, content] of contents.entries()) {
			for (const [lineIndex, source] of content.split(/\r?\n/).entries()) {
				if (source.trim().length === 0) continue;
				const result = parseGameDiagnosticLogLineFn({
					file: fileIndex + 1,
					line: lineIndex + 1,
					source,
				});
				if (result.ok) records.push(result.record);
				else issues.push(result.issue);
			}
		}
		const session = readGameDiagnosticSessionFn({
			fileCount: paths.length,
			issues,
			records,
			requestedSessionId,
		});
		if (session instanceof Error) return yield* Effect.fail(session);
		return session;
	},
);
