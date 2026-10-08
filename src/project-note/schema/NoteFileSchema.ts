import { z } from "zod";

import { NoteContentSchema, NoteSchema } from "~/project-note/schema/NoteSchema";

/** Portable note body whose project identity is owned by its containing directory. */
export const NoteFileSchema = z
	.object({
		content: NoteContentSchema,
		itemUids: NoteSchema.shape.itemUids.optional().default([]),
		resourceUids: NoteSchema.shape.resourceUids.optional().default([]),
		createdAtMs: NoteSchema.shape.createdAtMs,
		updatedAtMs: NoteSchema.shape.updatedAtMs,
	})
	.strict()
	.refine(({ createdAtMs, updatedAtMs }) => updatedAtMs >= createdAtMs, {
		message: "updatedAtMs must not precede createdAtMs.",
		path: [
			"updatedAtMs",
		],
	})
	.meta({
		id: "EditorProjectNoteFileSchema",
		description: "One note body stored below its ID-owned notes/<noteId>.json path.",
	});

export type NoteFileSchema = typeof NoteFileSchema;

export namespace NoteFileSchema {
	export type Type = z.infer<NoteFileSchema>;
}
