import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NoteTimestampSchema } from "~/project-note/schema/NoteTimestampSchema";

export const NoteContentMaxLength = 20_000;

export const NoteContentSchema = z.string().trim().min(1).max(NoteContentMaxLength).meta({
	id: "NoteContentSchema",
	description: "One non-empty project note written as Markdown.",
});
export type NoteContentSchema = typeof NoteContentSchema;
export namespace NoteContentSchema {
	export type Type = z.infer<NoteContentSchema>;
}

export const NoteSchema = z
	.object({
		noteId: IdSchema,
		projectId: IdSchema,
		content: NoteContentSchema,
		itemUids: IdSchema.array().refine((uids) => new Set(uids).size === uids.length, {
			message: "Each linked item UID must be unique.",
		}),
		resourceUids: IdSchema.array().refine((ids) => new Set(ids).size === ids.length, {
			message: "Each linked resource ID must be unique.",
		}),
		createdAtMs: NoteTimestampSchema,
		updatedAtMs: NoteTimestampSchema,
	})
	.strict();

export type NoteSchema = typeof NoteSchema;

export namespace NoteSchema {
	export type Type = z.infer<NoteSchema>;
}
