import { z } from "zod";

export const SerakkiBuildSchema = z
	.object({
		mode: z.enum([
			"game",
			"mini",
		]),
	})
	.strict()
	.meta({
		id: "SerakkiBuildSchema",
		description:
			"Immutable application mode, independent of the bundled game and its metadata.",
	});

export type SerakkiBuildSchema = typeof SerakkiBuildSchema;

export namespace SerakkiBuildSchema {
	export type Type = z.infer<SerakkiBuildSchema>;
}
