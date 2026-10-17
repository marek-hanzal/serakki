import { FileSystem, Path } from "effect";
import { Effect } from "effect";

import type { ProjectPaths } from "../ProjectPaths";
import { parseNoteFileFx } from "~/project-note/fx/parseNoteFileFx";

const readJsonFilesFx = Effect.fn("readNoteJsonFilesFx")(function* (directory: string) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	if (!(yield* fileSystem.exists(directory))) return [];
	const files = (yield* fileSystem.readDirectory(directory))
		.filter((file) => file.endsWith(".json"))
		.sort();
	return yield* Effect.forEach(files, (file) => {
		const target = path.join(directory, file);
		return Effect.gen(function* () {
			return yield* fileSystem.readFileString(target).pipe(
				Effect.flatMap((source) =>
					Effect.try({
						try: () => ({
							file: target,
							value: JSON.parse(source),
						}),
						catch: (cause) =>
							new Error(`Editor Note ${target} is invalid.`, {
								cause,
							}),
					}),
				),
			);
		});
	});
});

/** Loads the portable Notes captured by open/Refresh. */
export const readProjectNotesFx = Effect.fn("readProjectNotesFx")(function* ({
	paths,
	projectId,
}: {
	readonly paths: ProjectPaths;
	readonly projectId: string;
}) {
	const path = yield* Path.Path;
	const noteFiles = yield* readJsonFilesFx(paths.notes);
	const notes = yield* Effect.forEach(noteFiles, ({ file, value }) =>
		Effect.gen(function* () {
			const note = yield* parseNoteFileFx({
				projectId,
				file,
				stem: path.basename(file).slice(0, -".json".length),
				value,
			});
			const expected = yield* paths.noteFileFx(note.noteId);
			if (path.resolve(file) !== expected)
				return yield* Effect.fail(
					new Error(`Editor note ${note.noteId} has an invalid filename.`),
				);
			return note;
		}),
	);
	return notes.sort(
		(left, right) =>
			right.updatedAtMs - left.updatedAtMs || right.noteId.localeCompare(left.noteId),
	);
});
