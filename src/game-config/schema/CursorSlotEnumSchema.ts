import { z } from "zod";

export const CursorSlotEnumSchema = z
	.enum([
		"default",
		"pan",
		"drag",
	])
	.meta({
		id: "game.CursorSlotEnumSchema",
		description: "Default pointer, active right-button Board pan or Item drag.",
	});
export type CursorSlotEnumSchema = typeof CursorSlotEnumSchema;
export namespace CursorSlotEnumSchema {
	export type Type = z.infer<CursorSlotEnumSchema>;
}
