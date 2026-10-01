import type { GameConfig } from "~/game-config/type/GameConfig";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";

/** Reconcile links against the completed config, including force-delete cascades. */
export const reconcileProjectNotesFn = ({
	config,
	notes,
	nowMs,
	resourceDelete,
}: {
	readonly config: GameConfig;
	readonly notes: readonly NoteSchema.Type[];
	readonly nowMs: number;
	readonly resourceDelete?: string;
}): readonly NoteSchema.Type[] => {
	const remainingItemUids = new Set(Array.from(config.itemById.values()).map((item) => item.uid));
	const noteUpdatedAtMs = notes.reduce(
		(latest, note) => Math.max(latest, note.updatedAtMs + 1),
		nowMs,
	);
	return notes.map((note) => {
		const itemUids = note.itemUids.filter((uid) => remainingItemUids.has(uid));
		const reconciledResourceUids =
			resourceDelete === undefined
				? note.resourceUids
				: note.resourceUids.filter((uid) => uid !== resourceDelete);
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
					updatedAtMs: noteUpdatedAtMs,
				};
	});
};
