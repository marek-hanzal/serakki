import { z } from "zod";

export const SerakkiModeEnumSchema = z
	.enum([
		"game",
		"campaign",
	])
	.meta({
		id: "SerakkiModeEnumSchema",
		description: "The application distribution mode. It does not select gameplay identity.",
	});

export type SerakkiModeEnumSchema = typeof SerakkiModeEnumSchema;

export namespace SerakkiModeEnumSchema {
	export type Type = z.infer<SerakkiModeEnumSchema>;
}
