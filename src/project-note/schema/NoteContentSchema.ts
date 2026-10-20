import { z } from "zod";
import { NoteContentMaxLength } from "~/project-note/constant/NoteContentMaxLength";

export const NoteContentSchema = z.string().trim().min(1).max(NoteContentMaxLength).meta({
	id: "NoteContentSchema",
	description: "One non-empty project note written as Markdown.",
});

export type NoteContentSchema = typeof NoteContentSchema;

export namespace NoteContentSchema {
	export type Type = z.infer<NoteContentSchema>;
}
