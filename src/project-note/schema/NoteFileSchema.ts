import { z } from "zod";

import { NoteContentSchema } from "~/project-note/schema/NoteContentSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";

/** Portable Note body whose identity is owned by its snapshot record key. */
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
		id: "StudioProjectNoteFileSchema",
		description: "One Note body stored under its ID in project.json.notes.",
	});

export type NoteFileSchema = typeof NoteFileSchema;

export namespace NoteFileSchema {
	export type Type = z.infer<NoteFileSchema>;
}
