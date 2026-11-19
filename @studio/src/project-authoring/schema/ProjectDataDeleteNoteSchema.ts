import { ProjectDataIdSchema } from "~studio/project-authoring/schema/ProjectDataIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NoteSchema } from "~studio/project-note/schema/NoteSchema";

export const ProjectDataDeleteNoteSchema = ProjectDataIdSchema.extend({
	noteId: IdSchema,
	expectedUpdatedAtMs: NoteSchema.shape.updatedAtMs,
});
