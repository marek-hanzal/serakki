import { z } from "zod";

import { NoteContentSchema } from "~studio/project-note/schema/NoteContentSchema";
import { NoteSchema } from "~studio/project-note/schema/NoteSchema";

/**
 * Portable Note body whose identity is owned by its snapshot record key in `project.json.notes`.
 * Notes are portable but never change authoring revision or enter Build output. Create and edit
 * validate links against the open project under `expectedUpdatedAtMs`; hydration keeps
 * shape-valid unresolved links for Missing presentation.
 */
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
