import { ProjectDataIdSchema } from "~/project-authoring/schema/ProjectDataIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";

export const ProjectDataDeleteNoteSchema = ProjectDataIdSchema.extend({
	noteId: IdSchema,
	expectedUpdatedAtMs: NoteSchema.shape.updatedAtMs,
});
export type ProjectDataDeleteNoteSchema = typeof ProjectDataDeleteNoteSchema;
export namespace ProjectDataDeleteNoteSchema {
	export type Type = z.infer<ProjectDataDeleteNoteSchema>;
}
