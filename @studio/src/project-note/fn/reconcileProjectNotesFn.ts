import { Result } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { readNextNoteTimestampFn } from "~studio/project-note/fn/readNextNoteTimestampFn";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";

/**
 * Reconcile links against the completed config, including force-delete cascades. Item or
 * resource deletion strips the affected UIDs in the same commit, keeping the Note and advancing
 * its freshness.
 */
export const reconcileProjectNotesFn = ({
	config,
	notes,
	nowMs,
	resourceDeletes,
}: {
	readonly config: GameConfig;
	readonly notes: readonly NoteSchema.Type[];
	readonly nowMs: number;
	readonly resourceDeletes?: ReadonlySet<number>;
}): Result.Result<readonly NoteSchema.Type[], string> => {
	const remainingItemUids = new Set(Array.from(config.itemById.values()).map((item) => item.uid));
	const reconciled = notes.map((note) => {
		const itemUids = note.itemUids.filter((uid) => remainingItemUids.has(uid));
		const reconciledResourceUids =
			resourceDeletes === undefined
				? note.resourceUids
				: note.resourceUids.filter((uid) => !resourceDeletes.has(uid));
		const resourceUids = [
			...new Set(reconciledResourceUids),
		];
		const resourceUidsChanged =
			resourceUids.length !== note.resourceUids.length ||
			resourceUids.some((uid, index) => uid !== note.resourceUids[index]);
		return itemUids.length === note.itemUids.length && !resourceUidsChanged
			? note
			: {
					...note,
					itemUids,
					resourceUids,
				};
	});
	if (reconciled.every((note, index) => note === notes[index])) return Result.succeed(reconciled);
	const timestamp = readNextNoteTimestampFn({
		nowMs,
		latestUpdatedAtMs: notes.reduce((latest, note) => Math.max(latest, note.updatedAtMs), 0),
	});
	if (Result.isFailure(timestamp)) return Result.fail(timestamp.failure);
	return Result.succeed(
		reconciled.map((note, index) =>
			note === notes[index]
				? note
				: {
						...note,
						updatedAtMs: timestamp.success,
					},
		),
	);
};
