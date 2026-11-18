import { z } from "zod";

export const StudioBoardModeSchema = z.enum([
	"manual",
	"default",
	"speed_up",
]);

export type StudioBoardModeSchema = typeof StudioBoardModeSchema;

export namespace StudioBoardModeSchema {
	export type Type = z.infer<StudioBoardModeSchema>;
}
