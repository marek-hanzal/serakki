import { z } from "zod";

export const CursorSlotEnumSchema = z
	.enum([
		"default",
		"grab",
		"action",
		"queue",
		"back",
		"wait",
		"pan",
		"drag",
		"drag-apply-receive",
		"drag-swap",
		"blocked",
		"edge-left",
		"edge-right",
		"edge-up",
		"edge-down",
	])
	.meta({
		id: "game.CursorSlotEnumSchema",
		description:
			"Default pointer, Item hover/action, Board pan, drop preview or edge navigation.",
	});
export type CursorSlotEnumSchema = typeof CursorSlotEnumSchema;
export namespace CursorSlotEnumSchema {
	export type Type = z.infer<CursorSlotEnumSchema>;
}
