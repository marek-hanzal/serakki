import { z } from "zod";

export const EditorBoardModeSchema = z.enum([
	"manual",
	"default",
	"speed_up",
]);

export type EditorBoardModeSchema = typeof EditorBoardModeSchema;

export namespace EditorBoardModeSchema {
	export type Type = z.infer<EditorBoardModeSchema>;
}
