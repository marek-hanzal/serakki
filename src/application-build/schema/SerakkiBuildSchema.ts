import { z } from "zod";
import { GameRuntimeEnumSchema } from "../../game-config/schema/GameRuntimeEnumSchema.ts";

export const SerakkiBuildSchema = z
	.object({
		mode: GameRuntimeEnumSchema,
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
