import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NoteTimestampSchema } from "~studio/project-note/schema/NoteTimestampSchema";
import { NoteContentSchema } from "~studio/project-note/schema/NoteContentSchema";

export const NoteSchema = z
	.object({
		noteId: IdSchema,
		projectId: OpaqueIdSchema,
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
