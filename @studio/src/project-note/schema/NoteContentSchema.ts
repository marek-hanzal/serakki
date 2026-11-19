import { z } from "zod";
import { NoteContentMaxLength } from "~studio/project-note/constant/NoteContentMaxLength";

export const NoteContentSchema = z.string().trim().min(1).max(NoteContentMaxLength).meta({
	id: "NoteContentSchema",
	description: "One non-empty project note written as Markdown.",
});
