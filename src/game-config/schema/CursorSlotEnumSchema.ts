import { z } from "zod";

export const CursorSlotEnumSchema = z
	.enum([
		"default",
		"pan",
		"drag",
		"drag-merge",
		"drag-swap",
		"drag-blocked",
		"edge-left",
		"edge-right",
		"edge-up",
		"edge-down",
	])
	.meta({
		id: "game.CursorSlotEnumSchema",
		description: "Default pointer, Board pan, Item drop preview or active edge navigation.",
	});
export type CursorSlotEnumSchema = typeof CursorSlotEnumSchema;
export namespace CursorSlotEnumSchema {
	export type Type = z.infer<CursorSlotEnumSchema>;
}
