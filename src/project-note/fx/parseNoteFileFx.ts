import { Effect } from "effect";
import { decodeGameProjectFileStemFn } from "~/game-config-source/fn/decodeGameProjectFileStemFn";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { NoteFileSchema } from "~/project-note/schema/NoteFileSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";

/** The containing project and canonical filename own identity; portable bodies cannot override it. */
export const parseNoteFileFx = Effect.fn("parseNoteFileFx")(function* ({
	projectId,
	file,
	stem,
	value,
}: {
	readonly projectId: string;
	readonly file: string;
	readonly stem: string;
	readonly value: unknown;
}) {
	const noteId = decodeGameProjectFileStemFn(stem);
	if (noteId === undefined)
		return yield* Effect.fail(new Error(`Editor note ${file} has an invalid filename.`));
	const body = yield* Effect.try({
		try: () => NoteFileSchema.parse(value),
		catch: (cause) =>
			new Error(`Editor note ${file} is invalid.`, {
				cause,
			}),
	});
	// Desktop admission reports a bad body before a decodable but noncanonical filename.
	if (encodeGameProjectFileStemFn(noteId) !== stem)
		return yield* Effect.fail(new Error(`Editor note ${noteId} has an invalid filename.`));
	return yield* Effect.try({
		try: () =>
			NoteSchema.parse({
				...body,
				noteId,
				projectId,
			}),
		catch: (cause) =>
			new Error(`Editor note ${noteId} is invalid.`, {
				cause,
			}),
	});
});
